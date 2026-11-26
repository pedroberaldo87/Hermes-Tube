"""The extension's invitation: a single-use ticket inside the extension folder.

Every write of the extension folder (``POST /extension/setup``) puts a new invitation file in it
(``INVITE_NAME``). The
extension reads that file from its own package the first time it runs without a pairing and
exchanges the ticket for a normal pairing (``POST /pair/invite``): the same token and the same
device row the code (PAKE) creates (``core/devices.create_device``). No code to type.

Rules (contract: ``contract/ext-protocol.md`` §3 "Invitation"):

- the ticket is ``inv_`` + 32 random bytes (``secrets.token_urlsafe``, 256 bits); the database
  keeps only ``sha256(ticket)``, in ``meta`` (``META_INVITE``, JSON, no migration);
- it is valid for ``INVITE_TTL_S`` (30 minutes) and for one exchange; the exchange runs in one
  ``Db.transaction()`` (``BEGIN IMMEDIATE``), so two processes can never both use it;
- a new invitation replaces the previous one that was not used yet (only one is open at a time);
- refused exchanges are named (``InviteRefused.reason``): ``unknown`` (never issued here, or
  forgotten), ``used``, ``expired``, ``replaced`` (a newer folder exists). The
  extension then falls back to the code;
- the last ``CLOSED_KEPT`` closed tickets (hash, state, time) are kept only to name the refusal;
- the address in the file is ``None`` or the loopback ``http://127.0.0.1:<port>``
  (``check_address``): any other address is refused before a ticket is minted, so it never
  reaches the folder;
- the ticket is never logged. Who may ask for an invitation is the caller's business: only the
  Desktop routes behind the dashboard gate issue one, never the extension's own server.
"""

from __future__ import annotations

import hashlib
import hmac
import json
import logging
import re
import secrets
from dataclasses import dataclass
from typing import Any

from tube_pkg._id import PLUGIN_ID
from tube_pkg.core import devices as core_devices
from tube_pkg.core import types as T

log = logging.getLogger(__name__)

INVITE_NAME = f"{PLUGIN_ID}-invite.json"
"""File at the root of the extension package that carries the invitation."""
INVITE_KIND = "extension-invite"
INVITE_VERSION = 1
INVITE_PREFIX = "inv_"
INVITE_BYTES = 32
INVITE_TTL_S = 1800
"""30 minutes: time to open the file, turn on Developer mode and drag the folder, with room for a
pause; short enough that a copy of the package left in Downloads is soon worth nothing."""
META_INVITE = "ext_invite"
CLOSED_KEPT = 20
REASONS = ("unknown", "used", "expired", "replaced")
_TICKET_RE = re.compile(r"inv_[A-Za-z0-9_-]{43}")
_NO_HASH = "0" * 64
_LOOPBACK_RE = re.compile(r"http://127\.0\.0\.1:[0-9]{1,5}")


class InviteRefused(T.TubeError):
    """The invitation cannot be exchanged; ``reason`` in ``REASONS``. Nothing was created."""

    code = "invite_refused"

    def __init__(self, reason: str, message: str = "") -> None:
        if reason not in REASONS:
            raise ValueError(f"invalid reason: {reason}")
        super().__init__(message or f"invitation {reason}")
        self.reason = reason


@dataclass(frozen=True)
class Invite:
    """A new invitation (the ticket is in clear only here, once)."""

    ticket: str
    address: str | None
    expires_at: int

    def file_body(self) -> dict[str, Any]:
        """What goes into ``INVITE_NAME``."""
        return {
            "kind": INVITE_KIND,
            "v": INVITE_VERSION,
            "created_by": PLUGIN_ID,
            "address": self.address,
            "invite": self.ticket,
            "expires_at": self.expires_at,
            "note": (
                "A single-use ticket that connects this extension to Hermes the first time it"
                " runs. It expires soon and is worth nothing once used."
            ),
        }

    def file_bytes(self) -> bytes:
        return (json.dumps(self.file_body(), indent=2) + "\n").encode("utf-8")


def check_address(address: str | None) -> str | None:
    """*address* when the extension may be sent there: ``None`` or ``http://127.0.0.1:<port>``.
    ``ValueError`` for anything else (the extension talks only to Hermes on this computer)."""
    if address is None:
        return None
    if isinstance(address, str) and _LOOPBACK_RE.fullmatch(address):
        if 1 <= int(address.rsplit(":", 1)[1]) <= 65535:
            return address
        raise ValueError("bad port")
    raise ValueError("not a loopback address")


def ticket_hash(ticket: str) -> str:
    return hashlib.sha256(ticket.encode("utf-8")).hexdigest()


def valid_ticket(value: Any) -> bool:
    return isinstance(value, str) and _TICKET_RE.fullmatch(value) is not None


def _load(db: T.Db) -> dict[str, Any]:
    row = db.query_one("SELECT value FROM meta WHERE key = ?", (META_INVITE,))
    if row is None or not row["value"]:
        return {"active": None, "closed": []}
    try:
        data = json.loads(row["value"])
    except ValueError:
        log.warning("meta.%s unreadable; invitations reset", META_INVITE)
        return {"active": None, "closed": []}
    if not isinstance(data, dict):
        return {"active": None, "closed": []}
    active = data.get("active")
    closed = data.get("closed")
    return {
        "active": active
        if isinstance(active, dict) and isinstance(active.get("hash"), str)
        else None,
        "closed": [c for c in closed if isinstance(c, dict)] if isinstance(closed, list) else [],
    }


def _save(db: T.Db, data: dict[str, Any]) -> None:
    db.execute(
        "INSERT INTO meta (key, value) VALUES (?, ?)"
        " ON CONFLICT(key) DO UPDATE SET value = excluded.value",
        (META_INVITE, json.dumps(data, sort_keys=True)),
    )


def _close(data: dict[str, Any], entry: dict[str, Any], state: str, now: int) -> None:
    closed = [*data["closed"], {"hash": entry["hash"], "state": state, "at": int(now)}]
    data["closed"] = closed[-CLOSED_KEPT:]


def issue(db: T.Db, *, address: str | None, now: int) -> Invite:
    """A new invitation for the extension at *address* (``http://127.0.0.1:<port>``; ``None`` =
    the extension looks for Hermes on the ports of this computer). The open one
    that was not used is replaced. ``ValueError`` (nothing issued) for any other address
    (``check_address``)."""
    address = check_address(address)
    ticket = INVITE_PREFIX + secrets.token_urlsafe(INVITE_BYTES)
    expires = int(now) + INVITE_TTL_S
    with db.transaction():
        data = _load(db)
        if data["active"] is not None:
            _close(data, data["active"], "replaced", now)
        data["active"] = {
            "hash": ticket_hash(ticket),
            "created_at": int(now),
            "expires_at": expires,
        }
        _save(db, data)
    return Invite(ticket=ticket, address=address, expires_at=expires)


def _closed_state(data: dict[str, Any], offered: str) -> str | None:
    for entry in reversed(data["closed"]):
        stored = entry.get("hash")
        if isinstance(stored, str) and hmac.compare_digest(offered, stored):
            state = entry.get("state")
            return state if state in REASONS else "unknown"
    return None


def redeem(db: T.Db, ticket: Any, *, name: str, origin: str | None, now: int) -> T.PairedDevice:
    """Exchange *ticket* for a pairing (single use). Raises ``InviteRefused``; on success the
    invitation is closed as ``used`` in the same transaction that creates the device."""
    offered = ticket_hash(ticket) if valid_ticket(ticket) else _NO_HASH
    error: InviteRefused | None = None
    paired: T.PairedDevice | None = None
    with db.transaction():
        data = _load(db)
        active = data["active"]
        matches = active is not None and hmac.compare_digest(offered, str(active["hash"]))
        if offered == _NO_HASH:
            error = InviteRefused("unknown")
        elif matches and active is not None:
            if int(now) >= int(active.get("expires_at") or 0):
                _close(data, active, "expired", now)
                data["active"] = None
                _save(db, data)
                error = InviteRefused("expired")
            else:
                paired = core_devices.create_device(db, name, origin, int(now))
                _close(data, active, "used", now)
                data["active"] = None
                _save(db, data)
        else:
            error = InviteRefused(_closed_state(data, offered) or "unknown")
    if error is not None:
        raise error
    assert paired is not None
    return paired


def open_invite(db: T.Db, now: int) -> dict[str, Any] | None:
    """``{"created_at", "expires_at"}`` of the open invitation, or ``None`` (no ticket, no hash)."""
    active = _load(db)["active"]
    if active is None or int(now) >= int(active.get("expires_at") or 0):
        return None
    return {
        "created_at": int(active.get("created_at") or 0),
        "expires_at": int(active["expires_at"]),
    }


__all__ = [
    "INVITE_NAME",
    "INVITE_TTL_S",
    "META_INVITE",
    "REASONS",
    "Invite",
    "InviteRefused",
    "check_address",
    "issue",
    "open_invite",
    "redeem",
    "ticket_hash",
    "valid_ticket",
]
