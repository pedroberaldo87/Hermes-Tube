"""Mounts the extension routes on the plugin's own server.

Contract: ``contract/ext-protocol.md`` §4, §5 and §9. Binds each route of ``ROUTES`` (= the
``x-transport: ext`` routes of ``contract/api.yaml``, except ``/health``, which belongs to
``_server.py``) to the matching pure handler of ``ExtHandlers``:

- ``Handler = (device, body, query) -> Envelope``; ``device`` = authenticated device (``None`` on
  routes without Bearer); ``body`` = JSON body (``None`` on GET, ``{}`` on POST without a body);
  ``query`` = query parameters + path parameters (the path wins);
- routes with ``deviceToken``: a request with any ``X-HTBox-*`` header goes to the sealed channel
  v2 (``ext/channel.py``, ``contract/ext-protocol.md`` §4.1): the gate checks device, session,
  tag and counter from the head, the body is opened under the request's counter and every reply
  after the gate is sealed with the HTTP status of its code. Otherwise an ``Authorization`` Bearer
  header is accepted only from a loopback TCP peer (``Request.peer``) and checked by
  ``ExtHandlers.authenticate`` (``ext/auth.py``; ``bearer_authenticator(devices)`` is the adapter
  over the ``DeviceAuth`` protocol). Every refusal of the channel, and Bearer from any other peer,
  is the same ``401 channel: refused``; a token with a pinned origin and a different ``Origin``
  present → ``403 origin_mismatch``;
- ``POST /pair/complete`` and ``POST /pair/invite`` without ``Origin`` → ``403 origin_required``;
  with ``Origin``, it reaches
  the handler in ``query[ORIGIN_QUERY_KEY]`` (to pin the origin at pairing) — reserved key: any
  value sent by the client is discarded on every route; the port the server listens on goes in
  ``query[PORT_QUERY_KEY]`` there too (the pairing proof is bound to it; same reservation);
- ``TubeError`` raised by the handler → error envelope with the status from ``ERROR_HTTP_STATUS``
  (``PairingFailed`` uses its ``reason`` as ``code``); any other exception → ``500 internal`` with
  a short message (no exception text);
- invalid JSON body or one that is not an object → ``422 invalid``; unknown route → ``404
  not_found`` (``_server.py``);
- R3SYS (plan B11, U05-F1): each route has a body limit (``Route.max_body``) and a gate that
  ``_server.py`` runs on the request head **before the body is read**: ``origin_required``, the
  channel gate and the Bearer check (``authenticate``) answer there, so a request without a valid
  tag or token never makes the server read its body. The device (or the channel's ``Grant``) found
  there reaches the endpoint (``Request.device``) and is not looked up twice.
"""

from __future__ import annotations

import ipaddress
import json
import logging
from collections.abc import Callable, Mapping
from dataclasses import dataclass
from typing import Any

from tube_pkg._id import PLUGIN_ID
from tube_pkg.core import secure_channel as sc
from tube_pkg.core.types import (
    ERROR_HTTP_STATUS,
    Device,
    DeviceAuth,
    PairingFailed,
    TubeError,
    Unauthorized,
    to_jsonable,
)
from tube_pkg.ext import channel as channel_mod
from tube_pkg.ext import pages
from tube_pkg.ext._server import (
    DEFAULT_BODY_BYTES,
    MAX_BODY_BYTES,
    PAIR_BODY_BYTES,
    Head,
    Request,
    Response,
    transport_error,
)

logger = logging.getLogger(__name__)

# {"ok": True, "data": <JSON>} | {"ok": False, "error": {"code", "message", "reason"?, "details"?}}
Envelope = dict[str, Any]

# (device, body, query) -> Envelope. Pure function: no process state, no os.environ, no
# get_hermes_home(). May raise TubeError: the mount turns it into envelope + HTTP status.
Handler = Callable[[Device | None, Mapping[str, Any] | None, Mapping[str, str]], Envelope]

# (Authorization, Origin) -> Device; raises Unauthorized / an origin error
Authenticator = Callable[[str | None, str | None], Device]

ORIGIN_QUERY_KEY = "_origin"
"""Reserved ``query`` key carrying the request's ``Origin`` on ``POST /pair/complete``."""
PORT_QUERY_KEY = "_port"
AUTHORITY_QUERY_KEY = "_authority"
"""Reserved ``query`` key carrying the port the server listens on, on ``POST /pair/complete``."""
PEER_QUERY_KEY = "_peer"
"""Reserved ``query`` key carrying the TCP source address on the pairing routes."""
_RESERVED = frozenset({ORIGIN_QUERY_KEY, PORT_QUERY_KEY, AUTHORITY_QUERY_KEY, PEER_QUERY_KEY})


def is_loopback(peer: object) -> bool:
    """Is the TCP source address loopback? Empty or unreadable is not."""
    if not isinstance(peer, str) or not peer:
        return False
    try:
        address = ipaddress.ip_address(peer.split("%", 1)[0])
    except ValueError:
        return False
    mapped = getattr(address, "ipv4_mapped", None)
    return bool((mapped or address).is_loopback)


WWW_AUTHENTICATE: tuple[str, str] = ("WWW-Authenticate", f'Bearer realm="{PLUGIN_ID}"')


@dataclass(frozen=True)
class ExtHandlers:
    """One field per ``x-handler`` of api.yaml (x-transport: ext routes, except /health)."""

    authenticate: Authenticator
    pair_complete: Handler
    # the invitation in the extension package (``ext/pair.py``; ext-protocol.md §3)
    pair_invite: Handler
    unpair: Handler
    # removing the extension tells Hermes (``ext/pair.py``; ext-protocol.md §3)
    uninstall_key: Handler
    uninstalled: Handler
    get_state: Handler
    sync_subscriptions: Handler
    sync_watch: Handler
    get_feed: Handler
    post_videos_state: Handler
    post_read: Handler
    get_queue: Handler
    post_queue_result: Handler
    get_search_jobs: Handler
    post_search_result: Handler
    # browser library, actions and preferences (``ext/library.py``; ext-protocol.md §6)
    get_library: Handler
    get_channel: Handler
    patch_channel: Handler
    follow_channel: Handler
    create_folder: Handler
    patch_folder: Handler
    reorder_folders: Handler
    undo_change: Handler
    get_prefs: Handler
    patch_prefs: Handler
    get_playlists: Handler
    add_playlist_items: Handler
    # the extension updates itself from the build shipped in this plugin (``ext/package.py``)
    get_package: Handler


@dataclass(frozen=True)
class Route:
    method: str
    path: str
    handler: str
    """Field name in ``ExtHandlers`` (= ``x-handler``)."""
    auth: bool
    """Requires ``deviceToken`` (non-empty ``security`` in api.yaml)."""
    origin_required: bool = False
    page: bool = False
    """The browser opens this address itself: a request that accepts ``text/html`` gets the page
    built from the handler's envelope (``ext/pages.py``) instead of the envelope."""
    max_body: int | None = DEFAULT_BODY_BYTES
    """Body limit (R3SYS, plan B11); ``None`` = the server's ceiling, ``MAX_BODY_BYTES``, kept for
    the two batch routes only."""
    body: bool = False
    """The route declares a ``requestBody`` in api.yaml: a sealed request without one is refused
    (the tag covers the length, so a body cut in transit never passes as an empty one)."""


ROUTES: tuple[Route, ...] = (
    Route(
        "POST",
        "/pair/complete",
        "pair_complete",
        auth=False,
        origin_required=True,
        max_body=PAIR_BODY_BYTES,
        body=True,
    ),
    Route(
        "POST",
        "/pair/invite",
        "pair_invite",
        auth=False,
        origin_required=True,
        max_body=PAIR_BODY_BYTES,
        body=True,
    ),
    Route("POST", "/ext/unpair", "unpair", auth=True),
    Route("POST", "/ext/uninstall-key", "uninstall_key", auth=True),
    Route("GET", "/ext/uninstalled", "uninstalled", auth=False, page=True),
    Route("GET", "/ext/state", "get_state", auth=True),
    Route(
        "POST",
        "/ext/sync/subscriptions",
        "sync_subscriptions",
        auth=True,
        max_body=None,
        body=True,
    ),
    Route("POST", "/ext/sync/watch", "sync_watch", auth=True, body=True),
    Route("GET", "/ext/feed", "get_feed", auth=True),
    Route("POST", "/ext/videos/state", "post_videos_state", auth=True, body=True),
    Route("POST", "/ext/read", "post_read", auth=True, body=True),
    Route("GET", "/ext/queue", "get_queue", auth=True),
    Route("POST", "/ext/queue/{id}/result", "post_queue_result", auth=True, body=True),
    Route("GET", "/ext/search-jobs", "get_search_jobs", auth=True),
    Route(
        "POST",
        "/ext/search-jobs/{id}/result",
        "post_search_result",
        auth=True,
        max_body=None,
        body=True,
    ),
    Route("GET", "/ext/library", "get_library", auth=True),
    # the literal path first: a template never shadows it, whatever the method order
    Route("POST", "/ext/channels/follow", "follow_channel", auth=True, body=True),
    Route("GET", "/ext/channels/{id}", "get_channel", auth=True),
    Route("PATCH", "/ext/channels/{id}", "patch_channel", auth=True, body=True),
    Route("POST", "/ext/folders/reorder", "reorder_folders", auth=True, body=True),
    Route("POST", "/ext/folders", "create_folder", auth=True, body=True),
    Route("PATCH", "/ext/folders/{id}", "patch_folder", auth=True, body=True),
    Route("POST", "/ext/changes/{id}/undo", "undo_change", auth=True),
    Route("GET", "/ext/prefs", "get_prefs", auth=True),
    Route("PATCH", "/ext/prefs", "patch_prefs", auth=True, body=True),
    Route("GET", "/ext/playlists", "get_playlists", auth=True),
    Route("POST", "/ext/playlists/{id}/items", "add_playlist_items", auth=True, body=True),
    Route("GET", "/ext/package", "get_package", auth=True),
)


class TransportError(TubeError):
    """Transport error with a ``code`` from ``x-error-codes`` (e.g. ``origin_mismatch``)."""

    def __init__(self, code: str, message: str = "") -> None:
        super().__init__(message or code)
        self.code = code


# ==================== authentication


def bearer_token(authorization: str | None) -> str | None:
    """Bearer token from ``Authorization``; ``None`` if absent, another scheme or empty."""
    if not authorization:
        return None
    scheme, _, rest = authorization.strip().partition(" ")
    if scheme.lower() != "bearer":
        return None
    token = rest.strip()
    return token or None


def check_origin(device: Any, origin: str | None) -> None:
    """Origin pinned at pairing and a different ``Origin`` present → ``origin_mismatch``.

    Without ``Origin`` (service worker GET) there is nothing to compare: the token is the
    boundary."""
    pinned = getattr(device, "origin", None)
    if origin is not None and pinned and origin != pinned:
        raise TransportError("origin_mismatch", "token paired by another extension")


def bearer_authenticator(devices: DeviceAuth) -> Authenticator:
    """``Authenticator`` over the ``DeviceAuth`` protocol (``verify`` updates ``last_seen``)."""

    def authenticate(authorization: str | None, origin: str | None) -> Device:
        token = bearer_token(authorization)
        if token is None:
            raise Unauthorized("Bearer device token required")
        device = devices.verify(token)
        check_origin(device, origin)
        return device

    return authenticate


# ==================== envelopes


def error_response(exc: TubeError) -> tuple[int, Envelope, list[tuple[str, str]]]:
    """``TubeError`` → ``(status, envelope, headers)`` per ``x-error-codes``."""
    is_pairing = isinstance(exc, PairingFailed)
    code = exc.reason if is_pairing else str(getattr(exc, "code", "internal"))
    message = getattr(exc, "message", "") or code
    if code not in ERROR_HTTP_STATUS:
        logger.error("%s: error code outside the contract: %r", PLUGIN_ID, code)
        code, message = "internal", "internal error"
        error: dict[str, Any] = {"code": code, "message": message}
    else:
        error = {"code": code, "message": message}
        reason = getattr(exc, "reason", None)
        if reason and not is_pairing:
            error["reason"] = str(reason)
        details = dict(getattr(exc, "details", None) or {})
        if is_pairing:
            details.pop("reason", None)
        if details:
            error["details"] = to_jsonable(details)
    headers = [WWW_AUTHENTICATE] if code == "unauthorized" else []
    return ERROR_HTTP_STATUS[code], {"ok": False, "error": error}, headers


def _from_error(exc: TubeError) -> Response:
    status, env, headers = error_response(exc)
    return Response(status, env, list(headers))


def _internal() -> Response:
    return transport_error("internal", "internal error")


def envelope_response(env: Any) -> Response:
    """Envelope returned by the handler → HTTP response (status from ``error.code``)."""
    if not isinstance(env, Mapping) or not isinstance(env.get("ok"), bool):
        logger.error("%s: handler returned something that is not an envelope", PLUGIN_ID)
        return _internal()
    payload = to_jsonable(env)
    if payload["ok"]:
        if "data" not in payload:
            logger.error("%s: ok envelope without data", PLUGIN_ID)
            return _internal()
        return Response(200, payload)
    error = payload.get("error")
    code = error.get("code") if isinstance(error, Mapping) else None
    if code not in ERROR_HTTP_STATUS:
        logger.error("%s: error envelope outside the contract: %r", PLUGIN_ID, code)
        return _internal()
    headers = [WWW_AUTHENTICATE] if code == "unauthorized" else []
    return Response(ERROR_HTTP_STATUS[code], payload, headers)


def _parse_body(raw: bytes) -> dict[str, Any] | Response:
    if not raw:
        return {}
    try:
        data = json.loads(raw.decode("utf-8"))
    except (UnicodeDecodeError, ValueError):
        return transport_error("invalid", "the body is not valid JSON")
    if not isinstance(data, dict):
        return transport_error("invalid", "the body must be a JSON object")
    return data


# ==================== mounting


def _wants_page(request: Request) -> bool:
    return pages.wants_html(request.headers.get("Accept"))


def _page(env: Any) -> Response:
    return pages.uninstalled_page(env)


def channel_refused() -> Response:
    """The one answer to every channel failure, in clear: nothing tells the failures apart."""
    return _from_error(Unauthorized(channel_mod.REFUSED))


def sealed(grant: channel_mod.Grant, resp: Response) -> Response:
    """A reply after the gate, sealed under ``s2c`` with the request's counter; same status."""
    payload = resp.payload if resp.payload is not None else {"ok": True, "data": None}
    raw = json.dumps(to_jsonable(payload), separators=(",", ":"), ensure_ascii=False).encode()
    headers = [h for h in resp.headers if h[0].lower() != channel_mod.SEALED_HEADER.lower()]
    headers.append((channel_mod.SEALED_HEADER, channel_mod.SEALED_VALUE))
    return Response(
        resp.status,
        headers=headers,
        body=grant.seal(raw),
        content_type="application/octet-stream",
    )


def _check_head(
    route: Route,
    authenticate: Authenticator,
    headers: Mapping[str, str],
    origin: str | None,
    peer: str = "",
) -> Response | Device | None:
    """``origin_required`` and the Bearer check, from the head alone: a ``Response`` refuses, a
    ``Device`` is the authenticated device (``None`` on a route without a token). The Bearer
    token is accepted only from a loopback TCP peer: off this computer, only the channel."""
    if route.origin_required and origin is None:
        return transport_error("origin_required", "request without Origin")
    if not route.auth:
        return None
    if not is_loopback(peer):
        return channel_refused()
    authorization = headers.get("Authorization")
    if bearer_token(authorization) is None:
        return _from_error(Unauthorized("Bearer device token required"))
    try:
        device = authenticate(authorization, origin)
        if device is None:
            raise Unauthorized("invalid token")
        check_origin(device, origin)
    except TubeError as exc:
        return _from_error(exc)
    except Exception:  # noqa: BLE001
        logger.exception("%s: device authentication failed", PLUGIN_ID)
        return _internal()
    return device


def _channel_gate(
    route: Route, devices: Any, headers: Mapping[str, str], origin: str | None, head: Head
) -> Response | channel_mod.Grant:
    """The sealed channel's gate: refuse, or a ``Grant`` with the counter already marked."""
    if route.body and head.length == 0:
        return channel_refused()
    try:
        grant = channel_mod.check_head(
            devices, head.channel, head.method, head.target, headers, head.length
        )
    except Unauthorized:
        return channel_refused()
    try:
        check_origin(grant.device, origin)
    except TubeError as exc:
        return sealed(grant, _from_error(exc))
    limit = min(route.max_body or MAX_BODY_BYTES, MAX_BODY_BYTES)
    if head.length > limit:
        # sealed like any reply after the gate; the server closes the connection unread
        err = transport_error("invalid", f"body larger than {limit} bytes", max_bytes=limit)
        return sealed(grant, err)
    return grant


def _gate(
    route: Route, authenticate: Authenticator, devices: Any = None
) -> Callable[..., Response | Device | channel_mod.Grant | None]:
    def gate(
        headers: Mapping[str, str], origin: str | None, head: Head | None = None
    ) -> Response | Device | channel_mod.Grant | None:
        if route.origin_required and origin is None:
            return transport_error("origin_required", "request without Origin")
        if route.auth and channel_mod.has_channel_headers(headers):
            if devices is None or head is None:
                return channel_refused()
            return _channel_gate(route, devices, headers, origin, head)
        peer = head.peer if head is not None else ""
        return _check_head(route, authenticate, headers, origin, peer)

    return gate


def _open_grant(grant: channel_mod.Grant, body: bytes) -> bytes | None:
    try:
        return grant.open_body(body)
    except sc.ChannelError:
        return None


def _endpoint(
    route: Route, fn: Handler, authenticate: Authenticator, channel: Any = None
) -> Callable[..., Response]:
    run = _run_endpoint(route, fn, authenticate)

    def endpoint(request: Request) -> Response:
        found = getattr(request, "device", None)
        if isinstance(found, channel_mod.Grant):
            plaintext = _open_grant(found, request.body)
            if plaintext is None:
                return channel_refused()
            return sealed(found, run(request, found.device, plaintext))
        if route.auth and channel_mod.has_channel_headers(request.headers):
            return channel_refused()  # a sealed request that no gate let through
        return run(request, found, request.body)

    endpoint.__name__ = f"ext_{route.handler}"
    return endpoint


def _run_endpoint(
    route: Route, fn: Handler, authenticate: Authenticator
) -> Callable[[Request, Device | None, bytes], Response]:
    def run(request: Request, device: Device | None, body_bytes: bytes) -> Response:
        origin = request.origin
        peer = getattr(request, "peer", "") or ""
        if device is None or not route.auth:  # no gate ran (a direct call): check here
            checked = _check_head(route, authenticate, request.headers, origin, peer)
            if isinstance(checked, Response):
                return checked
            device = checked
        body: dict[str, Any] | None = None
        if request.method != "GET":
            parsed = _parse_body(body_bytes)
            if isinstance(parsed, Response):
                return parsed
            body = parsed
        query = {k: v for k, v in request.query.items() if k not in _RESERVED}
        query.update(request.path_params)
        if route.origin_required and origin is not None:
            query[ORIGIN_QUERY_KEY] = origin
            port = getattr(request, "port", None)
            if isinstance(port, int):
                query[PORT_QUERY_KEY] = str(port)
            host = request.headers.get("Host")
            if isinstance(host, str) and host:
                query[AUTHORITY_QUERY_KEY] = host.lower()
            query[PEER_QUERY_KEY] = peer
        page = route.page and _wants_page(request)
        try:
            env = fn(device, body, query)
        except TubeError as exc:
            if page:
                return _page({"ok": False})
            return _from_error(exc)
        except Exception:  # noqa: BLE001
            logger.exception("%s: handler %s failed", PLUGIN_ID, route.handler)
            return _page({"ok": False}) if page else _internal()
        if page:
            return _page(env)
        return envelope_response(env)

    return run


def mount(server: Any, *, handlers: ExtHandlers, channel: Any = None) -> None:
    """Binds the §5 routes to the plugin's server (``server.add_route(method, path, fn)``).

    *channel* is the ``DeviceAuth`` behind the sealed channel (``channel_material``, ``touch``);
    ``None`` leaves only the loopback Bearer path. Transport security from §4 (Host, Origin,
    CORS, plugin disabled, body limit, unknown route) is applied by ``_server.py`` before a
    request gets here."""
    for route in ROUTES:
        fn = getattr(handlers, route.handler)
        server.add_route(
            route.method,
            route.path,
            _endpoint(route, fn, handlers.authenticate),
            gate=_gate(route, handlers.authenticate, channel),
            max_body=route.max_body,
        )


__all__ = [
    "ORIGIN_QUERY_KEY",
    "PORT_QUERY_KEY",
    "ROUTES",
    "Authenticator",
    "Envelope",
    "ExtHandlers",
    "Handler",
    "Route",
    "TransportError",
    "bearer_authenticator",
    "bearer_token",
    "check_origin",
    "envelope_response",
    "error_response",
    "mount",
]
