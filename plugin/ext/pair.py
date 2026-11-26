"""Extension handlers of ``plugin/ext/pair.py``.

Mounted by ``_mount.py`` via ``wiring.ext_handlers``; dependencies by name (``x-deps``). Pure
functions: no ``os.environ`` and no ``get_hermes_home()``.

- ``pair_complete`` (``POST /pair/complete``, no Bearer, ``Origin`` required): validates the body
  (``PairCompleteBody``), reads the origin the mount injects in ``query[ORIGIN_QUERY_KEY]`` and
  pins it to the device (``DeviceAuth.complete_pairing(..., origin=)``). Failure → error envelope
  with the ``reason`` as code (``no_active_code|invalid_code|expired|used|locked``;
  ``invalid_code`` carries ``details.remaining``); a malformed body → ``invalid`` without spending
  an attempt.

  Two bodies (additive):

  - ``{code, name}`` — the code itself (older extensions).
  - ``{name, pake: {x}}`` then ``{name, pake: {session, confirm}}`` — the code never travels
    (``ext/proof.py``). Round 1 spends one attempt of the code (as a wrong code does) and answers
    ``{pake: {session, y, confirm, remaining}}``: only a server that knows the code, on the port the
    extension dialled (``query[PORT_QUERY_KEY]``, injected by the mount), can produce
    ``confirm``. Round 2 checks the extension's confirmation (a wrong one spends another attempt)
    and answers ``PairedDevice``.
- ``pair_invite`` (``POST /pair/invite``, no Bearer, ``Origin`` required): ``{invite, name}`` —
  the single-use ticket the extension read from its own package (``core/ext_invite``) becomes a
  pairing with the origin pinned, as the code does. Refused → ``invite_refused`` with ``reason``
  ``unknown|used|expired|replaced`` (the extension then asks for the code); a malformed body →
  ``invalid``.
- ``unpair`` (``POST /ext/unpair``, Bearer): revokes the calling device.
- ``uninstall_key`` (``POST /ext/uninstall-key``, Bearer): a new disconnect-only key for the
  calling device (``core/devices.py`` keeps only its hash; a new call replaces it). The extension
  puts it in the address the browser opens after removing it (``chrome.runtime.setUninstallURL``).
- ``uninstalled`` (``GET /ext/uninstalled?d=&k=``, no Bearer): the browser removed the extension;
  the right key revokes that device and nothing else. ``data`` = ``{revoked, lang}``; the mount
  turns it into the page (``ext/pages.py``) for a browser navigation. Never an error envelope
  (nothing to tell a wrong key apart from an unknown device).
  The key rides in the query because Chrome opens the uninstall URL itself, as a plain GET with no
  body or headers the extension controls (plan C5). That is acceptable for this key: it can only
  disconnect its own device, is replaced on every request, is stored as a hash, and the server
  logs no request lines.

Errors become envelopes here (the mount sets the status from ``ERROR_HTTP_STATUS``), so the
handler can be called directly (surface test) without raising.
"""

from __future__ import annotations

import re
import time
from collections.abc import Mapping
from typing import Any

from tube_pkg.api._common import Envelope, contract, error_envelope, fail, ok
from tube_pkg.core import devices as core_devices
from tube_pkg.core import ext_invite, netaddresses
from tube_pkg.core import lang as core_lang
from tube_pkg.core import secure_channel as sc
from tube_pkg.core import types as T
from tube_pkg.ext import proof
from tube_pkg.ext._mount import (
    AUTHORITY_QUERY_KEY,
    ORIGIN_QUERY_KEY,
    PEER_QUERY_KEY,
    PORT_QUERY_KEY,
    is_loopback,
)

_CODE_RE = re.compile(r"[0-9]{6}")
_NAME_MAX = 80
_SPEND = "pake-round"
"""Never a valid code (codes are digits): ``complete_pairing`` with it counts one wrong attempt."""
_PAKE_SHAPE = "body must be {name, pake: {x} | {session, confirm}}"


def _name(body: Mapping[str, Any]) -> str | None:
    name = body.get("name")
    if not isinstance(name, str) or not name.strip():
        return None
    return " ".join(name.split())[:_NAME_MAX]


def _parse_body(body: Mapping[str, Any] | None) -> tuple[str, str] | Envelope:
    if not isinstance(body, Mapping):
        return fail("invalid", "body must be {code, name}")
    code = body.get("code")
    if not isinstance(code, str) or not _CODE_RE.fullmatch(code.strip()):
        return fail("invalid", "code must have 6 digits")
    name = _name(body)
    if name is None:
        return fail("invalid", "name is required")
    return code.strip(), name


def _active_code_hash(devices: T.DeviceAuth) -> str | None:
    """Salted hash of the open code (read only; same rule as ``pairing_open``)."""
    db = getattr(devices, "db", None)
    if db is None:
        return None
    clock = getattr(devices, "clock", None)
    now = int(clock.now()) if clock is not None else int(time.time())
    row = db.query_one(
        "SELECT code_hash FROM pair_codes WHERE used_at IS NULL AND expires_at > ?"
        " ORDER BY created_at DESC, rowid DESC LIMIT 1",
        (now,),
    )
    return str(row["code_hash"]) if row is not None else None


def _peer(query: Mapping[str, str]) -> str:
    return str(query.get(PEER_QUERY_KEY) or "")


def _local_only() -> Envelope:
    """``/pair/invite`` and the plain ``{code, name}`` body: this computer only (the code and the
    token would cross the network in clear)."""
    return fail("host_forbidden", "pair from another computer with the code exchange")


def _spend_attempt(
    devices: T.DeviceAuth, name: str, origin: str | None, peer: str = ""
) -> Envelope | int:
    """Counts one attempt of the open code: the attempts left, or the error if the code closed."""
    try:
        devices.complete_pairing(_SPEND, name, origin=origin, peer=peer)
    except T.PairingFailed as exc:
        if exc.reason == "invalid_code":
            left = exc.details.get("remaining")
            return int(left) if isinstance(left, int) else 0
        return error_envelope(exc)
    except T.TubeError as exc:
        return error_envelope(exc)
    return fail("internal", "pairing proof failed")  # unreachable: the marker never matches


def _round_one(
    pake: Mapping[str, Any], name: str, query: Mapping[str, str], devices: T.DeviceAuth
) -> Envelope:
    x = pake.get("x")
    if not isinstance(x, str) or len(x) != proof.ELEMENT_HEX:
        return fail("invalid", "pake.x must be a group element")
    try:
        port = int(query.get(PORT_QUERY_KEY) or "")
    except ValueError:
        return fail("invalid", "server port unknown")
    host = (query.get(AUTHORITY_QUERY_KEY) or "127.0.0.1").split(":")[0]
    authority = netaddresses.validate_authority(host, port)
    if authority is None:
        return fail("invalid", "server address unknown")
    stored = _active_code_hash(devices)
    if stored is None:
        return error_envelope(T.PairingFailed("no_active_code", "no active pairing code"))
    spent = _spend_attempt(devices, name, query.get(ORIGIN_QUERY_KEY) or None, _peer(query))
    if not isinstance(spent, int):
        return spent
    code = proof.SESSIONS.code_for(stored)
    answer = proof.server_round(code, x, authority) if code is not None else None
    if code is None or answer is None:
        return fail("invalid", "pake.x must be a group element")
    y, server_confirm, key = answer
    session = proof.SESSIONS.open(key, code, stored)
    # `remaining`: attempts left if the extension's code is wrong (it cannot tell a typo apart)
    return ok({"pake": {"session": session, "y": y, "confirm": server_confirm, "remaining": spent}})


def _round_two(
    pake: Mapping[str, Any], name: str, query: Mapping[str, str], devices: T.DeviceAuth
) -> Envelope:
    origin = query.get(ORIGIN_QUERY_KEY) or None
    found = proof.SESSIONS.take(pake.get("session"))
    if found is None:
        return error_envelope(T.PairingFailed("expired", "pairing step expired; try again"))
    if _active_code_hash(devices) != found.stored:
        return error_envelope(T.PairingFailed("no_active_code", "no active pairing code"))
    if not proof.same(pake.get("confirm"), proof.confirm(found.key, "client")):
        spent = _spend_attempt(devices, name, origin, _peer(query))
        if not isinstance(spent, int):
            return spent
        error = T.PairingFailed("invalid_code", f"wrong code ({spent} attempts left)")
        error.details["remaining"] = spent
        return error_envelope(error)
    try:
        paired = devices.complete_pairing(found.code, name, origin=origin, peer=_peer(query))
        # the token never travels in clear: sealed under a key only the two SPAKE2 ends hold
        sealed_token = sc.seal_token(found.key, paired.token, paired.device.id)
    except T.TubeError as exc:
        return error_envelope(exc)
    except sc.ChannelError:
        return fail("internal", "pairing could not seal the token")
    return ok({"device": paired.device, "sealed_token": sealed_token})


def _pake(body: Mapping[str, Any], query: Mapping[str, str], devices: T.DeviceAuth) -> Envelope:
    pake = body.get("pake")
    name = _name(body)
    if not isinstance(pake, Mapping) or name is None:
        return fail("invalid", _PAKE_SHAPE)
    if "x" in pake:
        return _round_one(pake, name, query, devices)
    if isinstance(pake.get("session"), str) and isinstance(pake.get("confirm"), str):
        return _round_two(pake, name, query, devices)
    return fail("invalid", _PAKE_SHAPE)


@contract.real
def pair_complete(
    device: T.Device | None,
    body: Mapping[str, Any] | None,
    query: Mapping[str, str],
    *,
    devices: T.DeviceAuth,
) -> Envelope:
    """POST /pair/complete.

    Exchanges the 6-digit code for a token (single use)
    """
    if isinstance(body, Mapping) and "pake" in body and "code" not in body:
        try:
            return _pake(body, query or {}, devices)
        except T.TubeError as exc:
            return error_envelope(exc)
    if not is_loopback(_peer(query or {})):
        return _local_only()
    parsed = _parse_body(body)
    if isinstance(parsed, dict):
        return parsed
    code, name = parsed
    origin = (query or {}).get(ORIGIN_QUERY_KEY) or None
    try:
        paired = devices.complete_pairing(code, name, origin=origin, peer=_peer(query or {}))
    except T.TubeError as exc:
        return error_envelope(exc)
    return ok(paired)


_INVITE_FIELDS = frozenset({"invite", "name"})


@contract.real
def pair_invite(
    device: T.Device | None,
    body: Mapping[str, Any] | None,
    query: Mapping[str, str],
    *,
    db: T.Db,
    devices: T.DeviceAuth,
) -> Envelope:
    """POST /pair/invite.

    Exchanges the invitation in the extension package for a token (single use)
    """
    if not is_loopback(_peer(query or {})):
        return _local_only()
    if not isinstance(body, Mapping) or set(body) - _INVITE_FIELDS:
        return fail("invalid", "body must be {invite, name}")
    invite = body.get("invite")
    if not isinstance(invite, str) or not invite or len(invite) > 128:
        return fail("invalid", "invite must be the ticket of the extension package")
    name = _name(body)
    if name is None:
        return fail("invalid", "name is required")
    origin = (query or {}).get(ORIGIN_QUERY_KEY) or None
    try:
        paired = ext_invite.redeem(db, invite, name=name, origin=origin, now=_now(devices))
    except ext_invite.InviteRefused as exc:
        return fail("invite_refused", _INVITE_MESSAGES[exc.reason], reason=exc.reason)
    except T.TubeError as exc:
        return error_envelope(exc)
    return ok(paired)


_INVITE_MESSAGES = {
    "unknown": "this invitation is not known here; pair with the code",
    "used": "this invitation was already used; pair with the code",
    "expired": "this invitation expired; pair with the code",
    "replaced": "a newer invitation replaced this one; pair with the code",
}


@contract.real
def unpair(
    device: T.Device | None,
    body: Mapping[str, Any] | None,
    query: Mapping[str, str],
    *,
    devices: T.DeviceAuth,
) -> Envelope:
    """POST /ext/unpair.

    Unpair from the device itself (revokes this device's token)
    """
    if device is None:
        return fail("unauthorized", "Bearer device token required")
    return ok({"revoked": bool(devices.revoke(device.id))})


@contract.real
def uninstall_key(
    device: T.Device | None,
    body: Mapping[str, Any] | None,
    query: Mapping[str, str],
    *,
    db: T.Db,
) -> Envelope:
    """POST /ext/uninstall-key.

    A disconnect-only key for this device (the browser opens the removal page with it)
    """
    if device is None:
        return fail("unauthorized", "Bearer device token required")
    key = core_devices.issue_uninstall_key(db, device.id)
    if key is None:  # revoked between the token check and here
        return fail("unauthorized", "invalid or revoked token")
    return ok({"key": key})


def _now(devices: Any) -> int:
    clock = getattr(devices, "clock", None)
    return int(clock.now()) if clock is not None else int(time.time())


@contract.real
def uninstalled(
    device: T.Device | None,
    body: Mapping[str, Any] | None,
    query: Mapping[str, str],
    *,
    db: T.Db,
    devices: T.DeviceAuth,
    settings: T.Settings,
) -> Envelope:
    """GET /ext/uninstalled.

    The browser removed the extension (opened by the browser itself, no token)
    """
    q = query or {}
    revoked = core_devices.revoke_with_uninstall_key(db, q.get("d"), q.get("k"), _now(devices))
    try:
        lang = core_lang.resolve(settings)
    except Exception:  # noqa: BLE001 — an unreadable profile language never hides the page
        lang = core_lang.DEFAULT
    return ok({"revoked": revoked, "lang": lang})
