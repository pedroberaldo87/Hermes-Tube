"""The extension's own HTTP server — stdlib, started on demand.

Bind: ``127.0.0.1`` by default. When the person chose the local network (``meta.ext_bind`` =
``any``, ``POST /network``) and the sealed channel can run (``cryptography`` present), it listens on
``0.0.0.0`` and admits only a TCP peer from loopback or from one of this computer's own subnets
(private IPv4 addresses on interfaces that are up and not point to point; IPv6 and link-local are
not served). Anyone else is closed without a reply. Without ``cryptography`` it never leaves
loopback and the ``/health`` announces no channel.

Based on a server measured in an earlier prototype, hardened for production. Contract:
``contract/ext-protocol.md`` §1, §2, §4 and §9.

Single owner across the processes of one profile (gateway, plugin host, scripts):

1. this process already has a live server for this ``data_dir`` → use it;
2. ``meta.ext_port`` answers ``GET /health`` with the stored ``ext_instance`` → another process is
   the owner, use its port;
3. non-blocking exclusive lock on ``<data_dir>/ext-server.lock`` (mode 0600; ``flock`` on POSIX,
   ``msvcrt.locking`` on Windows — ``_filelock.py``): whoever gets it becomes the owner, starts
   the server and writes ``ext_port``/``ext_instance``/``ext_owner_pid``/``ext_owner_role`` to
   ``meta``; the lock stays open while the server lives and the system releases it if the process
   dies;
4. lock taken → wait up to ``WAIT_OWNER_S`` for health **and try the lock again** (the owner may
   have died during the wait).

Port: ``PORT_BASE`` and the next ``PORT_SPAN - 1``. Before binding, a test connection to
``127.0.0.1:P``: if anyone accepts (including an app on ``*:P``), skip it — on macOS
``SO_REUSEADDR`` (on, to reuse the previous owner's TIME_WAIT) would let us bind ``127.0.0.1:P``
over ``*:P`` and steal the other app's local traffic. On Windows ``SO_REUSEADDR`` would let a
second socket take a port that is in use, so it is never set there; the socket is bound with
``SO_EXCLUSIVEADDRUSE`` instead, and a probe that times out counts as free (Windows answers a
connection to a closed loopback port only after about two seconds of retries, while a real listener
accepts at once).

Transport security (before any route, and before the body is read): ``Host`` must be loopback
or, on the wide bind, one of the served addresses, with the right port (anti DNS rebinding; never
the machine's name; the served addresses are read again every ``HOSTS_TTL_S``) → ``403
host_forbidden``; a request relayed by another
program (it carries one of ``RELAY_HEADERS``) → the same ``403 host_forbidden`` whatever its
``Origin`` or token, without CORS headers, connection closed; an ``Origin`` that is present and
not ``chrome-extension://`` → ``403 origin_forbidden`` without CORS headers, connection closed; a
missing ``Origin`` is accepted (service worker GETs; ``POST /pair/complete`` requires it, and
every other route requires the sealed channel or, from loopback, the device token); ``OPTIONS``
preflight (the channel's ``X-HTBox-*`` headers allowed, ``X-HTBox-Sealed`` exposed); a lifecycle
guard → ``503 plugin_disabled`` and the server shuts down. Each mounted route gets the TCP peer in
``Request.peer``.

Resources (R3SYS, plan B11, U05-F1). The route and, where the route needs it, the sealed channel's
tag or the Bearer token (loopback peers only) are checked from the request head **before any byte
of the body is read**: an unknown route is a 404, a missing or wrong tag or token a 401, a
``Content-Length`` over the route's own limit a 422, each with the connection closed instead of
reading the body. Limits per route (``_mount.ROUTES``):
``PAIR_BODY_BYTES`` for pairing, ``DEFAULT_BODY_BYTES`` for most, ``MAX_BODY_BYTES`` only for the
subscription list and a search page. At most ``MAX_CONNECTIONS`` connections are handled at once;
one more gets ``503 ext_endpoint_down`` and is closed, without a thread.

Lifecycle guard (never core's ``config.yaml``): disabling or removing the plugin makes Hermes
unload it and run its ``ctx.on_unload`` callback, which calls ``retire(data_dir)``: the marker
file ``UNLOADED_MARKER`` is left in ``data_dir`` and this process's server stops. A server owned
by another process of the same profile (the plugin host) sees the marker within
``GUARD_INTERVAL_S`` and stops too; while the marker is there no server starts. ``register(ctx)``
removes it (``mark_loaded``). The same guard stops a server whose bind is no longer the stored
choice (``wanted_host``); the next ``ensure_server`` of the profile starts it on the new bind. The
owner publishes where it listens in ``meta.ext_host``; the choice itself (``meta.ext_bind``) is not
owner state and outlives every stop.

Profile: the caller passes ``db`` and ``data_dir`` **already resolved** (in the gateway
``os.environ["HERMES_HOME"]`` is the launch profile and a new thread does not inherit the
contextvar). This module never looks the profile up on its own. The ``/ext/*`` routes come from
``_mount.py``.
"""

from __future__ import annotations

import contextlib
import dataclasses
import errno
import http.client
import importlib
import json
import logging
import os
import re
import socket
import sys
import threading
import time
import uuid
from collections.abc import Callable, Mapping
from dataclasses import dataclass, field
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Any
from urllib.parse import parse_qsl, unquote, urlsplit

from tube_pkg._id import PLUGIN_ID
from tube_pkg.core import background, netaddresses, secure_channel
from tube_pkg.core.types import ERROR_HTTP_STATUS, META_EXT_PORT, Db, Settings
from tube_pkg.ext import _filelock
from tube_pkg.ext import channel as channel_mod
from tube_pkg.ext import proof as proof_mod

logger = logging.getLogger(__name__)

PORT_BASE = 47615
"""Preferred port (high, below the macOS ephemeral range, 49152+)."""
PORT_SPAN = 10
"""Range 47615–47624 (``EXT_PORTS`` in ``shared/ids.ts``)."""
HOST = "127.0.0.1"
"""The default bind: IPv4 loopback."""
LISTEN_ANY = "0.0.0.0"
"""The wide bind, used only when the person chose the local network (``META_EXT_BIND`` = ``any``)
and the sealed channel can run (``channel_ready``). Peers and ``Host`` are then limited to
loopback and this computer's own subnets (``ExtServer.admits``, ``_host_allowlist``)."""
META_EXT_BIND = "ext_bind"
"""``meta`` key of the person's choice (``any`` = the local network; anything else = loopback). A
preference, not owner state: it is outside ``META_KEYS``, so a stop, an unload or an update keep
it."""
META_EXT_HOST = "ext_host"
"""``meta`` key where the owner publishes the address it listens on (``GET /network``)."""

LOCK_NAME = "ext-server.lock"
META_INSTANCE = "ext_instance"
META_OWNER_PID = "ext_owner_pid"
META_OWNER_ROLE = "ext_owner_role"
META_KEYS = (META_EXT_PORT, META_INSTANCE, META_OWNER_PID, META_OWNER_ROLE, META_EXT_HOST)
"""Owner state: written when a server starts and cleared when that same instance stops."""
_META_READ = (*META_KEYS, META_EXT_BIND)

MAX_BODY_BYTES = 16 * 1024 * 1024
"""Body ceiling, only for the two batch routes: 5000 channels in one request and a search
``ytInitialData`` fit with room. Every other route has a smaller limit of its own."""
DEFAULT_BODY_BYTES = 1024 * 1024
"""Body limit of a route that names none (watch events, ids, folders, prefs: a few KiB)."""
PAIR_BODY_BYTES = 16 * 1024
"""Body limit of the pairing routes (no token yet: a code or a ticket, a name, a key)."""
MAX_CONNECTIONS = 32
"""Connections handled at once (one thread each); the extension needs a handful."""
DRAIN_CAP_BYTES = 4 * 1024 * 1024
"""A body over the limit is read and discarded up to this (avoids an RST before the reply)."""
GUARD_INTERVAL_S = 5.0
"""How often the lifecycle marker is checked (plugin unloaded → 503 and shut down)."""
UNLOADED_MARKER = "plugin-unloaded"
"""File in ``data_dir``, present while the plugin is unloaded in this profile (``retire``)."""
POLL_INTERVAL_S = 0.25
"""``serve_forever`` loop: ``shutdown`` latency and guard cadence without requests."""
WAIT_OWNER_S = 1.5
HEALTH_TIMEOUT_S = 0.5
REQUEST_TIMEOUT_S = 15
HOSTS_TTL_S = 30
"""How long the wide bind trusts its last reading of this machine's subnets (``Host`` allowlist
and peer admission): an address that changes (DHCP, another Wi-Fi) is picked up within it."""

META_PAIRING_SEEN = "ext_pairing_seen_at"
"""``meta`` key: UTC seconds of the extension's last pairing hello (``_pairing_hello``)."""
HELLO_PARAM = ("seen", "pairing")
"""``GET /health?seen=pairing``: the extension's pairing screen (first-load tab, popup) is open."""

EXT_ORIGIN_PREFIX = "chrome-extension://"
ALLOW_METHODS = "GET, POST, PATCH, OPTIONS"
ALLOW_HEADERS = (
    "Authorization, Content-Type, X-HTBox-Device, X-HTBox-Session, X-HTBox-Counter, X-HTBox-Auth"
)
"""Request headers the extension may send: the Bearer token on loopback, and the sealed channel's
own headers (``ext/channel.py``), which a fetch to another computer has to clear in preflight."""
EXPOSE_HEADERS = "X-HTBox-Sealed"
"""Response header the extension must read to open a sealed reply (CORS hides it otherwise)."""
MAX_AGE_S = "600"
RELAY_HEADERS = ("forwarded", "via", "x-real-ip", "x-forwarded-")
"""Headers that a program relaying a request adds (lowercase; an entry ending in ``-`` is a name
prefix). Neither the browser nor the extension sends any of them, so a request that carries one was
relayed by another program and is refused as ``host_forbidden``."""

PairingOpen = Callable[[], bool]


# ==================== request and response


@dataclass(frozen=True)
class Request:
    """Request already cleared by transport security, handed to the mounted route."""

    method: str
    path: str
    query: Mapping[str, str]
    """Query parameters (the last value wins)."""
    path_params: Mapping[str, str]
    """Path parameters (``/ext/queue/{id}/result`` → ``{"id": …}``), already decoded."""
    headers: Mapping[str, str]
    origin: str | None
    body: bytes
    """Raw body (``b""`` without a body); the limit was already applied."""
    port: int | None = None
    """Port this server listens on (the pairing proof is bound to it)."""
    device: Any = None
    """The device the route's gate already authenticated from the head (``None``: no gate, or a
    route without a token); a ``channel.Grant`` for a sealed request."""
    peer: str = ""
    """The TCP source address (``client_address[0]``); empty = unknown, never loopback."""


@dataclass
class Response:
    status: int
    payload: Any = None
    """Plain JSON (envelope); ``None`` = no body."""
    headers: list[tuple[str, str]] = field(default_factory=list)
    body: bytes | None = None
    """A body that is not JSON (a page the browser opens: ``ext/pages.py``); wins over
    ``payload``, sent with ``content_type``."""
    content_type: str | None = None


@dataclass(frozen=True)
class Head:
    """What the gate sees of a request besides its headers, before the body is read."""

    method: str
    target: str
    """The request target as it arrived (``self.path``, path and query, not decoded)."""
    length: int
    """``Content-Length`` (0 without one)."""
    peer: str
    """The TCP source address."""
    channel: Any = None
    """The ``channel.ChannelState`` of this server instance (``None``: no channel)."""


RouteFn = Callable[[Request], Response]
Gate = Callable[[Mapping[str, str], "str | None", Head], Any]
"""``(headers, origin, head) -> Response | device | None``, run on the request head before the body
is read: a ``Response`` refuses the request; anything else reaches the route as
``Request.device``."""


def transport_error(code: str, message: str = "", **details: Any) -> Response:
    """Transport error envelope with the status from ``ERROR_HTTP_STATUS``."""
    error: dict[str, Any] = {"code": code, "message": message or code}
    if details:
        error["details"] = details
    return Response(ERROR_HTTP_STATUS.get(code, 500), {"ok": False, "error": error})


# ==================== plugin lifecycle (``ctx.on_unload`` / ``register``)


def _marker(data_dir: str | os.PathLike[str]) -> Path:
    return Path(data_dir) / UNLOADED_MARKER


def is_unloaded(data_dir: str | os.PathLike[str]) -> bool:
    """Was the plugin unloaded (disabled, removed) in this profile since its last ``register``?"""
    return _marker(data_dir).exists()


def mark_unloaded(data_dir: str | os.PathLike[str]) -> None:
    """Leave the marker (only the plugin's own folder is touched). Never raises."""
    path = _marker(data_dir)
    if not path.parent.is_dir():
        return  # no folder: no server of this profile anywhere
    try:
        fd = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
        with os.fdopen(fd, "w", encoding="utf-8") as fh:
            fh.write(f"{os.getpid()}\n")
    except OSError:
        logger.warning("%s: could not write %s", PLUGIN_ID, path, exc_info=True)


def mark_loaded(data_dir: str | os.PathLike[str]) -> None:
    """``register(ctx)``: the plugin is loaded again; its server may start. Never raises."""
    try:
        _marker(data_dir).unlink(missing_ok=True)
    except OSError:
        logger.warning("%s: could not remove %s", PLUGIN_ID, _marker(data_dir), exc_info=True)


def retire(data_dir: str | os.PathLike[str]) -> bool:
    """``on_unload`` of one profile: leave the marker, then stop this process's server.
    ``True`` if a server stopped here."""
    mark_unloaded(data_dir)
    return stop_local(data_dir)


DEFAULT_ROLE = "process"
"""R3SYS (plan C6, U05-F8): the owner role stored in ``meta`` when the caller names none. It is a
diagnostic label only, and it is the caller's word: every real caller passes one
(``wiring.ensure_ext_server(role="host" | "gateway")``). Nothing sniffs the process for it (no
core env marker, no ``sys.modules``): Hermes v0.23.1 publishes no signal for "this process is the
plugin host" (``HERMES_PLUGIN_HOST_PROCESS`` is internal to ``hermes_cli.plugin_isolation``, which
``plugin_api.json`` does not list)."""


# ==================== meta (SQLite)


def _meta_get(db: Db) -> dict[str, str]:
    marks = ", ".join("?" for _ in _META_READ)
    rows = db.query(f"SELECT key, value FROM meta WHERE key IN ({marks})", _META_READ)
    return {r["key"]: r["value"] for r in rows if r["value"] is not None}


def _meta_set(db: Db, values: Mapping[str, Any]) -> None:
    with db.transaction():
        for key, value in values.items():
            db.execute(
                "INSERT INTO meta (key, value) VALUES (?, ?) "
                "ON CONFLICT(key) DO UPDATE SET value = excluded.value",
                (key, str(value)),
            )


def _meta_clear_if_instance(db: Db, instance: str) -> None:
    with db.transaction():
        row = db.query_one("SELECT value FROM meta WHERE key = ?", (META_INSTANCE,))
        if row is not None and row["value"] == instance:
            marks = ", ".join("?" for _ in META_KEYS)
            db.execute(f"DELETE FROM meta WHERE key IN ({marks})", tuple(META_KEYS))


def _int(value: Any) -> int | None:
    try:
        return int(value)
    except (TypeError, ValueError):
        return None


def channel_ready() -> bool:
    """Can the sealed channel run here (``cryptography`` imported)? Without it the ``/health``
    announces no channel and the server never listens beyond loopback."""
    return secure_channel.AESGCM is not None and secure_channel.HKDF is not None


def wanted_host(db: Db) -> str:
    """Where the stored choice says the server listens: ``LISTEN_ANY`` for ``any`` when the
    channel can run, ``HOST`` otherwise."""
    stored = (_meta_get(db).get(META_EXT_BIND) or "").strip().lower()
    return LISTEN_ANY if stored == "any" and channel_ready() else HOST


def default_pairing_open(db: Db) -> PairingOpen:
    """Is a code active? Reads ``pair_codes`` (read only); same rule as
    ``DeviceAuth.pairing_open()``."""

    def check() -> bool:
        row = db.query_one(
            "SELECT 1 AS x FROM pair_codes WHERE used_at IS NULL AND expires_at > ? LIMIT 1",
            (int(time.time()),),
        )
        return row is not None

    return check


# ==================== HTTP


def _on_windows() -> bool:
    return sys.platform == "win32"


def _socket_options() -> list[tuple[str, int, int, int]]:
    """``(name, level, option, value)`` set on the listening socket before ``bind``.

    POSIX: ``SO_REUSEADDR`` (bind again over the previous owner's TIME_WAIT; ``*:P`` is covered
    by the probe). Windows: ``SO_EXCLUSIVEADDRUSE`` only — ``SO_REUSEADDR`` there lets a second
    socket bind a port that is already in use."""
    if _on_windows():
        exclusive = getattr(socket, "SO_EXCLUSIVEADDRUSE", None)
        return (
            [] if exclusive is None else [("SO_EXCLUSIVEADDRUSE", socket.SOL_SOCKET, exclusive, 1)]
        )
    return [("SO_REUSEADDR", socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)]


_SKIPPABLE_BIND_ERRORS = frozenset(
    code
    for code in (
        errno.EADDRINUSE,
        errno.EACCES,
        errno.EADDRNOTAVAIL,
        # Windows socket errors (a port inside a range Windows reserves for Hyper-V/WSL answers
        # WSAEACCES)
        getattr(errno, "WSAEACCES", 10013),
        getattr(errno, "WSAEADDRINUSE", 10048),
        getattr(errno, "WSAEADDRNOTAVAIL", 10049),
    )
)


def _skippable_bind_error(exc: OSError) -> bool:
    """A bind error that means "try the next port of the range"."""
    return exc.errno in _SKIPPABLE_BIND_ERRORS or getattr(exc, "winerror", None) in (
        _SKIPPABLE_BIND_ERRORS
    )


class _HTTPServer(ThreadingHTTPServer):
    daemon_threads = True
    allow_reuse_address = False  # the options come from _socket_options(), per system
    request_queue_size = 64
    ext: ExtServer

    def __init__(self, *args: Any, **kwargs: Any) -> None:
        super().__init__(*args, **kwargs)
        # R3SYS (plan B11): one slot per connection handled; past the cap, no thread at all
        self._slots = threading.BoundedSemaphore(max(1, int(MAX_CONNECTIONS)))

    def process_request(self, request: Any, client_address: Any) -> None:
        if not self._slots.acquire(blocking=False):
            self._refuse_busy(request)
            return
        try:
            super().process_request(request, client_address)
        except BaseException:
            self._slots.release()
            raise

    def process_request_thread(self, request: Any, client_address: Any) -> None:
        try:
            super().process_request_thread(request, client_address)
        finally:
            self._slots.release()

    def _refuse_busy(self, sock: socket.socket) -> None:
        """``503 ext_endpoint_down`` written by the accept loop itself, then closed. Whatever
        already arrived is read first (without waiting), so the close does not reset the reply.

        One non-blocking ``send`` and no wait at all (V01-F9): a client that never reads must not
        stall ``accept``. A fresh socket's send buffer takes the few hundred bytes at once; if it
        does not, the reply is cut, which a client that does not read never sees anyway."""
        payload = json.dumps(transport_error("ext_endpoint_down", "too many connections").payload)
        body = payload.encode("utf-8")
        head = (
            "HTTP/1.1 503 Service Unavailable\r\n"
            "Content-Type: application/json; charset=utf-8\r\n"
            f"Content-Length: {len(body)}\r\n"
            "Cache-Control: no-store\r\nRetry-After: 1\r\nConnection: close\r\n\r\n"
        )
        try:
            sock.setblocking(False)
            with contextlib.suppress(OSError):
                sock.recv(65536)
            sock.send(head.encode("ascii") + body)
        except OSError:
            pass
        finally:
            self.shutdown_request(sock)

    def verify_request(self, request: Any, client_address: Any) -> bool:
        """The TCP peer must be loopback or inside one of this machine's served subnets
        (``netaddresses.admits``); anyone else is closed without a reply, before any thread."""
        try:
            peer = str(client_address[0])
        except (TypeError, IndexError):
            return False
        return self.ext.admits(peer)

    def server_bind(self) -> None:
        for _name, level, option, value in _socket_options():
            self.socket.setsockopt(level, option, value)
        super().server_bind()

    def service_actions(self) -> None:  # runs in the serve_forever loop (each poll)
        self.ext.periodic_guard()


class _Handler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"
    server_version = "tube-ext"
    sys_version = ""
    timeout = REQUEST_TIMEOUT_S
    server: _HTTPServer

    def log_message(self, format: str, *args: Any) -> None:  # noqa: A002 — no per-request log
        return

    # ------------------------------------------------------------------ verbs
    def do_GET(self) -> None:  # noqa: N802
        self._dispatch()

    def do_POST(self) -> None:  # noqa: N802
        self._dispatch()

    def do_OPTIONS(self) -> None:  # noqa: N802
        self._dispatch()

    def do_PUT(self) -> None:  # noqa: N802
        self._dispatch()

    def do_PATCH(self) -> None:  # noqa: N802
        self._dispatch()

    def do_DELETE(self) -> None:  # noqa: N802
        self._dispatch()

    # ------------------------------------------------------------------ output
    def _origin(self) -> str | None:
        return self.headers.get("Origin")

    def _cors_headers(self) -> list[tuple[str, str]]:
        origin = self._origin()
        out = [("Vary", "Origin")]
        if origin is None or not is_extension_origin(origin):
            return out
        out.insert(0, ("Access-Control-Allow-Origin", origin))
        out.append(("Access-Control-Expose-Headers", EXPOSE_HEADERS))
        if self.command == "OPTIONS":
            out += [
                ("Access-Control-Allow-Methods", ALLOW_METHODS),
                ("Access-Control-Allow-Headers", ALLOW_HEADERS),
                ("Access-Control-Max-Age", MAX_AGE_S),
            ]
            if (self.headers.get("Access-Control-Request-Private-Network") or "").lower() == "true":
                out.append(("Access-Control-Allow-Private-Network", "true"))
            if (self.headers.get("Access-Control-Request-Local-Network") or "").lower() == "true":
                out.append(("Access-Control-Allow-Local-Network", "true"))
        return out

    def _write(self, resp: Response, *, cors: bool = True, close: bool = False) -> None:
        content_type = "application/json; charset=utf-8" if resp.payload is not None else None
        try:
            if resp.body is not None:
                body, content_type = resp.body, resp.content_type or "application/octet-stream"
            else:
                body = (
                    b""
                    if resp.payload is None
                    else json.dumps(resp.payload, ensure_ascii=False).encode("utf-8")
                )
        except (TypeError, ValueError):
            logger.exception("%s: response is not serializable", PLUGIN_ID)
            resp = transport_error("internal", "internal error")
            body = json.dumps(resp.payload).encode("utf-8")
            content_type = "application/json; charset=utf-8"
        if close:
            self.close_connection = True
        self.send_response(resp.status)
        for k, v in self._cors_headers() if cors else [("Vary", "Origin")]:
            self.send_header(k, v)
        for k, v in resp.headers:
            self.send_header(k, v)
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        if content_type is not None:
            self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(body)))
        if close:
            self.send_header("Connection", "close")
        self.end_headers()
        if body:
            self.wfile.write(body)

    # ------------------------------------------------------------------ input
    def _body_length(self) -> int:
        """``Content-Length`` from the head: ``0`` without one, ``-1`` when it cannot be used
        (malformed, negative, or ``Transfer-Encoding``)."""
        if self.headers.get("Transfer-Encoding"):
            return -1
        raw = self.headers.get("Content-Length")
        try:
            n = int(raw) if raw else 0
        except ValueError:
            return -1
        return n if n >= 0 else -1

    def _read_body(self, limit: int, *, drain: bool) -> tuple[bytes, Response | None, bool]:
        """``(body, error, close)``. A body over *limit* is discarded: read up to ``DRAIN_CAP``
        when *drain* (an authenticated client, so it gets the reply instead of a reset), never
        read at all otherwise."""
        if self.headers.get("Transfer-Encoding"):
            return b"", transport_error("invalid", "Transfer-Encoding not supported"), True
        n = self._body_length()
        if n < 0:
            return b"", transport_error("invalid", "invalid Content-Length"), True
        if n > limit:
            left = min(n, limit + DRAIN_CAP_BYTES) if drain else 0
            while left > 0:
                chunk = self.rfile.read(min(65536, left))
                if not chunk:
                    break
                left -= len(chunk)
            err = transport_error("invalid", f"body larger than {limit} bytes", max_bytes=limit)
            return b"", err, True
        return (self.rfile.read(n) if n else b""), None, False

    def _dispatch(self) -> None:
        ext = self.server.ext
        try:
            # 1. Host (anti DNS rebinding), no CORS; a request relayed by another program
            # (``RELAY_HEADERS``) is refused the same way. 2. Origin present and not
            # chrome-extension:// → 403 without CORS (OPTIONS included). Both run before the body
            # is read: a refused request never makes the server buffer it; the connection is
            # closed instead of drained.
            host = (self.headers.get("Host") or "").strip().lower()
            port = ext.port
            if port is None or host not in ext._host_allowlist(port):
                return self._write(transport_error("host_forbidden"), cors=False, close=True)
            if is_relayed(self.headers.keys()):
                return self._write(transport_error("host_forbidden"), cors=False, close=True)
            origin = self._origin()
            if origin is not None and not is_extension_origin(origin):
                return self._write(transport_error("origin_forbidden"), cors=False, close=True)
            # from here on the request may read and write the database: a code reload waits for
            # it before closing the database, and one that starts while it closes is refused.
            # R3SYS (plan B11): the head is judged first (guard, route, token, size), then the
            # body is read outside the task (a slow sender never holds up a reload), then the
            # route runs in a task of its own.
            with background.task("extension request", ext.db) as token:
                if token.stopped:
                    return self._write(transport_error("ext_endpoint_down"), close=True)
                head = self._judge_head(ext, origin)
            if head is None:
                return
            route, params, device = head
            limit = min(route.max_body or MAX_BODY_BYTES, MAX_BODY_BYTES)
            body, body_err, close = self._read_body(limit, drain=device is not None)
            if body_err is not None:
                return self._write(body_err, close=close)
            with background.task("extension request", ext.db) as token:
                if token.stopped:
                    return self._write(transport_error("ext_endpoint_down"), close=True)
                request = self._request(route, params, origin, port, body)
                self._run(route, dataclasses.replace(request, device=device), close)
        except (BrokenPipeError, ConnectionResetError, TimeoutError):
            self.close_connection = True

    def _judge_head(
        self, ext: ExtServer, origin: str | None
    ) -> tuple[_Route, dict[str, str], Any] | None:
        """Everything decided from the request head. ``None`` = already answered (the connection
        is closed when a body was announced and is left unread)."""
        n = self._body_length()
        unread = n != 0  # a body (or an unusable length) that is never going to be read
        # 3. plugin disabled in the profile → 503 and shut down
        if not ext.still_enabled():
            self._write(transport_error("plugin_disabled"), close=True)
            ext.stop_async()
            return None
        if n < 0:
            self._write(transport_error("invalid", "invalid Content-Length"), close=True)
            return None
        # 4. preflight
        if self.command == "OPTIONS":
            self._write(Response(204), close=unread)
            return None
        split = urlsplit(self.path)
        path = split.path
        # 5. health (no auth)
        if path == "/health" and self.command == "GET":
            asked = dict(parse_qsl(split.query, keep_blank_values=True))
            data = ext.health_payload(asked)
            if data.get("pairing_open") and _pairing_hello(asked, self.headers):
                ext.note_pairing_seen()
            self._write(Response(200, {"ok": True, "data": data}), close=unread)
            return None
        # 6. mounted routes: the route, then its gate (the token), then the size, from the head
        found = ext.find(self.command, path)
        if found is None:
            self._write(transport_error("not_found", "unknown route"), close=unread)
            return None
        route, params = found
        device = None
        if route.gate is not None:
            head = Head(self.command, self.path, n, self._peer(), ext.channel)
            gated = route.gate(self.headers, origin, head)  # type: ignore[arg-type]
            if isinstance(gated, Response):
                self._write(gated, close=unread)
                return None
            device = gated
        limit = min(route.max_body or MAX_BODY_BYTES, MAX_BODY_BYTES)
        if n > limit and device is None:
            err = transport_error("invalid", f"body larger than {limit} bytes", max_bytes=limit)
            self._write(err, close=True)
            return None
        return route, params, device

    def _request(
        self,
        route: _Route,
        params: dict[str, str],
        origin: str | None,
        port: int | None,
        body: bytes,
    ) -> Request:
        split = urlsplit(self.path)
        return Request(
            method=self.command,
            path=split.path,
            query=dict(parse_qsl(split.query, keep_blank_values=True)),
            path_params=params,
            headers=self.headers,  # type: ignore[arg-type]
            origin=origin,
            body=body,
            port=port,
            peer=self._peer(),
        )

    def _peer(self) -> str:
        address = getattr(self, "client_address", None)
        if isinstance(address, tuple) and address and isinstance(address[0], str):
            return address[0]
        return ""

    def _run(self, route: _Route, request: Request, close: bool) -> None:
        try:
            resp = route.fn(request)
        except Exception:  # noqa: BLE001 — the mounted route already handles TubeError
            logger.exception("%s: route %s %s failed", PLUGIN_ID, self.command, request.path)
            resp = transport_error("internal", "internal error")
        self._write(resp, close=close)


def is_extension_origin(origin: str) -> bool:
    return origin.startswith(EXT_ORIGIN_PREFIX) and len(origin) > len(EXT_ORIGIN_PREFIX)


def is_relayed(names: Any) -> bool:
    """Does a header named in *names* come from a program that relayed the request
    (``RELAY_HEADERS``, compared case-insensitively, whatever its value)?"""
    for raw in names:
        name = str(raw).strip().lower()
        for entry in RELAY_HEADERS:
            if name == entry or (entry.endswith("-") and name.startswith(entry)):
                return True
    return False


def _pairing_hello(query: Mapping[str, str], headers: Any) -> bool:
    """Is this ``GET /health`` the extension's pairing screen saying it is open?

    ``?seen=pairing``, no ``device``, and sent by a browser extension: either an extension
    ``Origin`` or, as Chrome does for a GET to a host the extension has permission for (no
    ``Origin`` at all), ``Sec-Fetch-Site: none`` with ``Sec-Fetch-Mode: cors``. A web page cannot
    produce either (its CORS request carries its own ``Origin`` and is refused before any route; its
    no-cors request says ``cross-site``). A request without browser marks (a script, the owner
    checks of other processes) is not a hello.
    """
    key, value = HELLO_PARAM
    if query.get(key) != value or query.get("device"):
        return False
    origin = headers.get("Origin")
    if origin is not None:
        return is_extension_origin(origin)
    site = (headers.get("Sec-Fetch-Site") or "").strip().lower()
    mode = (headers.get("Sec-Fetch-Mode") or "").strip().lower()
    return site == "none" and mode == "cors"


def pairing_seen_at(db: Db) -> int | None:
    """UTC seconds of the last pairing hello (``None`` = none yet, or unreadable). Never raises
    on a bad value; a database error propagates (``GET /status`` degrades the field)."""
    row = db.query_one("SELECT value FROM meta WHERE key = ?", (META_PAIRING_SEEN,))
    return None if row is None else _int(row["value"])


# ==================== server


@dataclass
class _Route:
    method: str
    template: str
    regex: re.Pattern[str]
    fn: RouteFn
    gate: Gate | None = None
    """Run on the head before the body is read (``Gate``); ``None`` = nothing to check there."""
    max_body: int | None = None
    """Body limit of this route; ``None`` = ``MAX_BODY_BYTES`` (the two batch routes)."""


def _compile(template: str) -> re.Pattern[str]:
    parts = re.split(r"(\{[A-Za-z_][A-Za-z0-9_]*\})", template)
    out = []
    for part in parts:
        if part.startswith("{") and part.endswith("}"):
            out.append(f"(?P<{part[1:-1]}>[^/]+)")
        else:
            out.append(re.escape(part))
    return re.compile("^" + "".join(out) + "$")


class ExtServer:
    """One server instance (one ``data_dir``, one owner). Created only by ``ensure_server``."""

    def __init__(
        self,
        *,
        db: Db,
        data_dir: Path,
        role: str,
        lock_fd: int,
        pairing_open: PairingOpen | None = None,
        host: str = HOST,
        follow_choice: bool = False,
    ) -> None:
        self.db = db
        self.data_dir = Path(data_dir)
        self.role = role
        self.lock_fd: int | None = lock_fd
        self.instance = uuid.uuid4().hex
        self.host = host
        self.follow_choice = follow_choice
        """Started from the stored choice: the guard stops it when the choice moves elsewhere."""
        self._bind_at = time.monotonic()
        self.allowed_hosts: set[str] = set()
        self._net_lock = threading.Lock()
        self._net_at: float | None = None
        self._subnets: list[Any] = []
        self.httpd: _HTTPServer | None = None
        self.thread: threading.Thread | None = None
        self._routes: list[_Route] = []
        self._pairing_open = pairing_open or default_pairing_open(db)
        self._guard_at = time.monotonic()
        self._guard_ok = True
        self._guard_lock = threading.Lock()
        self._stop_lock = threading.Lock()
        self._stopping = False
        self._seen_lock = threading.Lock()
        self._seen_written: int | None = None
        # The sealed channel's secret and session windows live and die with this instance: a new
        # instance (restart, change of bind, reload) refuses every session handed out before.
        self.channel: channel_mod.ChannelState | None = (
            channel_mod.ChannelState() if secure_channel.available() else None
        )

    # ------------------------------------------------------------------ routes
    def add_route(
        self,
        method: str,
        template: str,
        fn: RouteFn,
        *,
        gate: Gate | None = None,
        max_body: int | None = DEFAULT_BODY_BYTES,
    ) -> None:
        """Used by ``_mount.mount``. ``{name}`` in the path becomes a parameter. *gate* and
        *max_body*: see ``_Route``."""
        route = _Route(method.upper(), template, _compile(template), fn, gate, max_body)
        self._routes.append(route)

    def find(self, method: str, path: str) -> tuple[_Route, dict[str, str]] | None:
        for route in self._routes:
            if route.method != method:
                continue
            m = route.regex.match(path)
            if m:
                return route, {k: unquote(v) for k, v in m.groupdict().items()}
        return None

    def match(self, method: str, path: str) -> tuple[RouteFn, dict[str, str]] | None:
        found = self.find(method, path)
        return None if found is None else (found[0].fn, found[1])

    # ------------------------------------------------------------------ state
    @property
    def port(self) -> int | None:
        return None if self.httpd is None else int(self.httpd.server_address[1])

    @property
    def address(self) -> tuple[str, int] | tuple[None, None]:
        if self.httpd is None:
            return (None, None)
        host, port = self.httpd.server_address[:2]
        return (str(host), int(port))

    def alive(self) -> bool:
        return not self._stopping and self.thread is not None and self.thread.is_alive()

    def health_payload(self, query: Mapping[str, str] | None = None) -> dict[str, Any]:
        """``HealthResponse``: no pid and no path (nothing that identifies the user).

        ``channel`` = ``{v: 2, nonce}``, a session this instance issued (only when
        ``cryptography`` is there). With ``device`` and ``nonce`` (hex) in the query and a live
        device, it also carries ``proof`` = ``HMAC(sha256(token), "hermestube-server-v2|" nonce
        "|" port "|" channel nonce)``: the extension trusts a server, and the session it hands
        out, only when it proves it knows the token (``ext/proof.py``)."""
        try:
            pairing = bool(self._pairing_open())
        except Exception:  # noqa: BLE001 — database busy/missing: pairing stays closed
            pairing = False
        out: dict[str, Any] = {
            "service": PLUGIN_ID,
            "instance": self.instance,
            "pairing_open": pairing,
        }
        session = ""
        state = self.channel
        if state is not None and secure_channel.available():
            session = state.issue()
            out["channel"] = {"v": channel_mod.CHANNEL_VERSION, "nonce": session}
        proof = self._proof(query or {}, session)
        if proof is not None:
            out["proof"] = proof
        return out

    def _proof(self, query: Mapping[str, str], session: str = "") -> str | None:
        device, nonce, port = query.get("device"), query.get("nonce"), self.port
        if not device or len(device) > 64 or not proof_mod.valid_nonce(nonce) or port is None:
            return None
        try:
            row = self.db.query_one(
                "SELECT token_hash FROM devices WHERE id = ? AND revoked_at IS NULL", (device,)
            )
        except Exception:  # noqa: BLE001 — database busy: no proof (the extension waits)
            return None
        if row is None or not row["token_hash"]:
            return None
        return proof_mod.server_proof(str(row["token_hash"]), str(nonce), port, session)

    def note_pairing_seen(self) -> None:
        """Records the instant of a pairing hello in ``meta`` (``GET /status`` may run in another
        process of the profile). At most one write per second; never raises (a busy database only
        loses this hello: the screen keeps its buttons)."""
        now = int(time.time())
        with self._seen_lock:
            if self._seen_written == now:
                return
            try:
                _meta_set(self.db, {META_PAIRING_SEEN: now})
            except Exception:  # noqa: BLE001
                logger.debug("%s: could not record the pairing hello", PLUGIN_ID, exc_info=True)
                return
            self._seen_written = now

    # ------------------------------------------------------------------ guard
    def still_enabled(self) -> bool:
        """Is the plugin still loaded in the profile? Checks the lifecycle marker in
        ``data_dir`` at most every ``GUARD_INTERVAL_S`` (never core's ``config.yaml``)."""
        with self._guard_lock:
            now = time.monotonic()
            if now - self._guard_at >= GUARD_INTERVAL_S:
                self._guard_at = now
                self._guard_ok = not is_unloaded(self.data_dir)
            return self._guard_ok

    def periodic_guard(self) -> None:
        """Called by the server loop: shuts down even when no request arrives, when the plugin is
        unloaded and when the stored bind (``wanted_host``) is no longer this server's own; the
        next ``ensure_server`` of the profile then starts it on the new bind."""
        if self._stopping:
            return
        if not self.still_enabled():
            logger.info("%s: plugin disabled in the profile; extension server stopping", PLUGIN_ID)
            self.stop_async()
            return
        if self._bind_moved():
            logger.info("%s: the network choice changed; extension server stopping", PLUGIN_ID)
            self.stop_async()

    def _bind_moved(self) -> bool:
        """Checked at most every ``GUARD_INTERVAL_S``; a database error keeps the server."""
        if not self.follow_choice:
            return False
        now = time.monotonic()
        if now - self._bind_at < GUARD_INTERVAL_S:
            return False
        self._bind_at = now
        try:
            return wanted_host(self.db) != self.host
        except Exception:  # noqa: BLE001 — database busy or closed: decide on the next round
            return False

    # ------------------------------------------------------------------ local network
    def _wide(self) -> bool:
        return self.host not in {HOST, "localhost"}

    def _served(self) -> list[Any]:
        """This machine's served subnets (``netaddresses.local_network``), read again once
        ``HOSTS_TTL_S`` has passed. Empty on the loopback bind, which never reads them."""
        if not self._wide():
            return []
        with self._net_lock:
            now = _now()
            if self._net_at is None or now - self._net_at >= HOSTS_TTL_S:
                try:
                    self._subnets, _reason = netaddresses.local_network()
                except Exception:  # noqa: BLE001 — unreadable: serve loopback only
                    self._subnets = []
                self._net_at = now
            return list(self._subnets)

    def admits(self, peer: str) -> bool:
        """May the TCP peer *peer* talk to this server? Loopback always; on the wide bind, also a
        private IPv4 address inside one of the served subnets."""
        return netaddresses.admits(peer, self._served())

    def _host_allowlist(self, port: int) -> set[str]:
        """``Host`` values answered (anti DNS rebinding): loopback with the port and, on the wide
        bind, the served addresses with the port. Never the machine's name."""
        allowed = {f"127.0.0.1:{port}", f"localhost:{port}"}
        allowed |= {f"{item.ip}:{port}" for item in self._served()}
        self.allowed_hosts = allowed
        return allowed

    # ------------------------------------------------------------------ lifecycle

    def bind(self, port_base: int, span: int) -> int | None:
        for p in range(port_base, port_base + span):
            if _port_in_use(p):
                continue
            try:
                httpd = _HTTPServer((self.host, p), _Handler)
            except OSError as exc:
                if _skippable_bind_error(exc):
                    continue
                raise
            httpd.ext = self
            self.httpd = httpd
            return p
        return None

    def start(self) -> None:
        httpd = self.httpd
        assert httpd is not None
        self.thread = threading.Thread(
            target=httpd.serve_forever,
            kwargs={"poll_interval": POLL_INTERVAL_S},
            name=f"{PLUGIN_ID}-ext-server",
            daemon=True,
        )
        self.thread.start()

    def stop_async(self) -> None:
        """Stops in a separate thread (from inside the loop/handler ``shutdown`` would hang)."""
        if self._stopping:
            return
        threading.Thread(target=self.self_stop, name=f"{PLUGIN_ID}-ext-stop", daemon=True).start()

    def self_stop(self) -> None:
        with _LOCAL_LOCK:
            key = _key(self.data_dir)
            if _LOCAL.get(key) is self:
                _LOCAL.pop(key, None)
        self.stop()

    def stop(self) -> None:
        """Idempotent: closes the socket, clears ``meta`` (only if still the stored instance) and
        releases the lock."""
        with self._stop_lock:
            if self._stopping and self.lock_fd is None:
                return
            self._stopping = True
            self.channel = None  # every session of this instance dies with it
            httpd = self.httpd
            if httpd is not None:
                if self.thread is not None and self.thread is not threading.current_thread():
                    httpd.shutdown()
                httpd.server_close()
            if self.thread is not None and self.thread is not threading.current_thread():
                self.thread.join(2)
            try:
                _meta_clear_if_instance(self.db, self.instance)
            except Exception:  # noqa: BLE001 — database already closed (on_unload): meta stays stale
                logger.debug("%s: could not clear the server meta", PLUGIN_ID, exc_info=True)
            finally:
                if self.lock_fd is not None:
                    _release(self.lock_fd)
                    self.lock_fd = None


def _now() -> float:
    """Clock of the subnet cache (``HOSTS_TTL_S``); the tests move it."""
    return time.monotonic()


_LOCAL: dict[str, ExtServer] = {}
_LOCAL_LOCK = threading.RLock()


def _key(data_dir: str | os.PathLike[str]) -> str:
    return str(Path(data_dir).resolve())


def _port_in_use(port: int) -> bool:
    try:
        with socket.create_connection((HOST, port), timeout=0.3):
            return True
    except ConnectionRefusedError:
        return False
    except TimeoutError:
        # Windows: a closed loopback port answers only after ~2 s of retries; a listener
        # accepts at once. Elsewhere: be conservative, skip the port
        return not _on_windows()
    except OSError:
        return True  # odd error: be conservative, skip the port


def _try_lock(path: Path) -> int | None:
    fd = _filelock.try_lock(path)
    if fd is None:
        return None
    os.ftruncate(fd, 0)
    os.write(fd, f"{os.getpid()}\n".encode())
    return fd


def _release(fd: int) -> None:
    _filelock.release(fd)


def try_lock_free(data_dir: str | os.PathLike[str]) -> bool:
    """Is the owner lock free right now? (tests and diagnostics; does not hold it)."""
    fd = _try_lock(Path(data_dir) / LOCK_NAME)
    if fd is None:
        return False
    _release(fd)
    return True


def health(port: int, timeout: float = HEALTH_TIMEOUT_S) -> dict[str, Any] | None:
    """``data`` of ``GET /health`` on ``127.0.0.1:port`` if it is this plugin; else ``None``."""
    try:
        conn = http.client.HTTPConnection(HOST, int(port), timeout=timeout)
        try:
            conn.request("GET", "/health")
            r = conn.getresponse()
            raw = r.read()
        finally:
            conn.close()
        if r.status != 200:
            return None
        data = (json.loads(raw) or {}).get("data") or {}
        return data if isinstance(data, dict) and data.get("service") == PLUGIN_ID else None
    except (OSError, ValueError, http.client.HTTPException):
        return None


def _healthy_meta(db: Db, timeout: float) -> tuple[dict[str, str], dict[str, Any] | None]:
    meta = _meta_get(db)
    port = _int(meta.get(META_EXT_PORT))
    if port is None:
        return meta, None
    h = health(port, timeout)
    if h is None or h.get("instance") != meta.get(META_INSTANCE):
        return meta, None
    return meta, h


def _handlers_devices(handlers: Any) -> Any:
    """The ``DeviceAuth`` behind ``handlers.authenticate``, for the sealed channel gate."""
    auth = getattr(handlers, "authenticate", None)
    devices = getattr(auth, "keywords", {}).get("devices")
    if devices is None:
        raise RuntimeError("no devices")
    return devices


def _handlers_from_wiring(db: Db, settings: Settings) -> Any:
    wiring = importlib.import_module("tube_pkg.wiring")  # late import
    return wiring.ext_handlers(db=db, settings=settings)


# ==================== public API (contract §9)


def ensure_server(
    *,
    db: Db,
    settings: Settings,
    data_dir: str | Path,
    handlers: Any = None,
    port_base: int = PORT_BASE,
    port_span: int = PORT_SPAN,
    pairing_open: PairingOpen | None = None,
    role: str | None = None,
    host: str | None = None,
) -> int | None:
    """Starts (or reuses) the server and returns the port; ``None`` if it could not
    (→ ``ext_endpoint_down``). Never raises.

    *db* and *data_dir* (``<home>/plugin-data/<PLUGIN_ID>``) come **resolved** by the caller.
    *handlers* (``ExtHandlers``) default: ``tube_pkg.wiring.ext_handlers(db=, settings=)``.
    The other parameters are optional (tests/diagnostics): port range, ``pairing_open``
    reader (default: ``pair_codes``) and the role stored in ``meta.ext_owner_role`` (default
    ``DEFAULT_ROLE``).
    """
    try:
        return _ensure(
            db=db,
            settings=settings,
            data_dir=Path(data_dir),
            handlers=handlers,
            port_base=int(port_base),
            port_span=int(port_span),
            pairing_open=pairing_open,
            role=role or DEFAULT_ROLE,
            host=host,
        )
    except Exception:  # noqa: BLE001 — the caller (GET /status, pair.start) must not break
        logger.exception("%s: the extension server did not start", PLUGIN_ID)
        return None


def _ensure(
    *,
    db: Db,
    settings: Settings,
    data_dir: Path,
    handlers: Any,
    port_base: int,
    port_span: int,
    pairing_open: PairingOpen | None,
    role: str,
    host: str | None = None,
) -> int | None:
    data_dir.mkdir(parents=True, exist_ok=True)
    key = _key(data_dir)
    with _LOCAL_LOCK:
        mine = _LOCAL.get(key)
        if mine is not None and mine.alive():
            return mine.port
        if is_unloaded(data_dir):  # unloaded in this profile: wait for register(ctx)
            return None
        meta, h = _healthy_meta(db, HEALTH_TIMEOUT_S)
        if h is not None:
            return _int(meta.get(META_EXT_PORT))
        if mine is not None:  # the thread died in this process: release the lock and start over
            _LOCAL.pop(key, None)
            with contextlib.suppress(Exception):
                mine.stop()
        lock_path = data_dir / LOCK_NAME
        fd = _try_lock(lock_path)
        deadline = time.monotonic() + WAIT_OWNER_S
        while fd is None:
            # lock held by another process: it is starting (wait for health) or died (lock frees)
            if time.monotonic() >= deadline:
                logger.warning("%s: the extension server owner does not answer", PLUGIN_ID)
                return None
            time.sleep(0.05)
            meta, h = _healthy_meta(db, HEALTH_TIMEOUT_S)
            if h is not None:
                return _int(meta.get(META_EXT_PORT))
            fd = _try_lock(lock_path)
        srv: ExtServer | None = None
        try:
            if handlers is None:
                handlers = _handlers_from_wiring(db, settings)
            follow = host is None
            if host is None:
                host = wanted_host(db)
            if host != HOST and not channel_ready():
                host = HOST  # without the sealed channel, never beyond loopback
            srv = ExtServer(
                db=db,
                data_dir=data_dir,
                role=role,
                lock_fd=fd,
                pairing_open=pairing_open,
                host=host,
                follow_choice=follow,
            )
            port = srv.bind(port_base, port_span)
            if port is None:
                logger.warning(
                    "%s: range %d–%d busy", PLUGIN_ID, port_base, port_base + port_span - 1
                )
                srv.stop()
                return None
            from tube_pkg.ext._mount import mount  # late import: _mount imports this module

            try:
                devices = _handlers_devices(handlers)
            except Exception:  # no devices graph (a stub or a bare test): loopback Bearer only
                devices = None
            mount(srv, handlers=handlers, channel=devices)
            srv.start()
            _meta_set(
                db,
                {
                    META_EXT_PORT: port,
                    META_INSTANCE: srv.instance,
                    META_OWNER_PID: os.getpid(),
                    META_OWNER_ROLE: role,
                    META_EXT_HOST: srv.host,
                },
            )
        except BaseException:
            if srv is not None:
                with contextlib.suppress(Exception):
                    srv.stop()
            else:
                _release(fd)
            raise
        _LOCAL[key] = srv
        return port


def endpoint_up(*, db: Db, data_dir: str | Path) -> bool:
    """Real health: ``meta.ext_port`` answers ``/health`` with the stored ``ext_instance`` (short
    timeout). Becomes ``ext_endpoint_up`` of ``GET /status`` and ``BUILDS``. Never raises."""
    try:
        srv = local_server(data_dir)
        if srv is not None and srv.port is not None:
            return True
        return _healthy_meta(db, HEALTH_TIMEOUT_S)[1] is not None
    except Exception:  # noqa: BLE001
        return False


def current_port(*, db: Db) -> int | None:
    """Port stored in ``meta.ext_port`` (health not checked; combine with ``endpoint_up``)."""
    try:
        return _int(_meta_get(db).get(META_EXT_PORT))
    except Exception:  # noqa: BLE001
        return None


def local_server(data_dir: str | Path) -> ExtServer | None:
    """This process's server for *data_dir*, if alive."""
    with _LOCAL_LOCK:
        srv = _LOCAL.get(_key(data_dir))
    return srv if srv is not None and srv.alive() else None


def stop_local(data_dir: str | Path | None = None) -> bool:
    """Stops THIS process's server (if it is the owner). ``None`` → all. ``True`` if any stopped."""
    with _LOCAL_LOCK:
        keys = list(_LOCAL) if data_dir is None else [_key(data_dir)]
        servers = [s for s in (_LOCAL.pop(k, None) for k in keys) if s is not None]
    for s in servers:
        try:
            s.stop()
        except Exception:  # noqa: BLE001
            logger.exception("%s: failed to stop the extension server", PLUGIN_ID)
    return bool(servers)


def stop() -> bool:
    """``on_unload``: stops every extension server of this process."""
    return stop_local(None)


__all__ = [
    "DEFAULT_BODY_BYTES",
    "HOST",
    "LISTEN_ANY",
    "META_EXT_BIND",
    "META_EXT_HOST",
    "MAX_BODY_BYTES",
    "MAX_CONNECTIONS",
    "PAIR_BODY_BYTES",
    "META_PAIRING_SEEN",
    "PORT_BASE",
    "PORT_SPAN",
    "ExtServer",
    "Request",
    "Response",
    "channel_ready",
    "current_port",
    "endpoint_up",
    "ensure_server",
    "health",
    "is_extension_origin",
    "is_unloaded",
    "local_server",
    "mark_loaded",
    "mark_unloaded",
    "pairing_seen_at",
    "retire",
    "stop",
    "stop_local",
    "transport_error",
    "try_lock_free",
    "wanted_host",
]
