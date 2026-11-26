"""Device pairing and auth: ``DeviceAuth`` over ``devices`` and ``pair_codes``.

Rules (``types.DeviceAuth``):

- **Code** — 6 digits (``secrets.randbelow``), valid for **300 s**, single use, **10 wrong
  attempts** in total lock it (``locked``), and **5 from one address** lock it for that address
  (the code stays open for the others); a new code invalidates the previous unused one and resets
  the attempts.
- **Token** — ``tok_`` + 32 random bytes (``token_urlsafe``); shown once.
- **Hashes only** — ``devices.token_hash`` = ``sha256(token)`` (hex); ``pair_codes.code_hash`` =
  ``<salt>$sha256(salt + code)``: the per-code salt avoids key collisions when a code repeats and
  nothing in clear goes to the file/WAL. The code and the token are never logged.
- **Code state** in ``pair_codes`` (schema v1, no new columns):
  active = ``used_at IS NULL``; used = ``used_at`` + ``device_id``; replaced or locked =
  ``used_at`` without ``device_id``. The attempt count of the current code lives in ``meta``
  (``pair_attempts`` = ``{"code_hash", "attempts", "by_peer"}``; one current code at a time).
  Locking also closes the row, so the ``_server`` default reader (``used_at IS NULL AND
  expires_at > now``) agrees with ``pairing_open``.
- **Atomic across processes** — ``complete_pairing`` runs in ``Db.transaction()`` (``BEGIN
  IMMEDIATE``) and ``PairingFailed`` is raised only **after** the ``COMMIT``: the attempt counts
  even when it fails.
- Token lookup is by ``sha256(token)``; the code is compared with ``hmac.compare_digest``.
- ``verify`` updates ``last_seen`` as a best effort (a locked database does not fail the
  request); ``revoke`` is idempotent (keeps the first ``revoked_at``).
- **Extension version** — ``report_ext_version`` keeps, per device, the last ``N.N.N`` version the
  browser reported (``GET /ext/state?v=``) and when, in ``meta`` (``META_EXT_VERSIONS``, JSON, no
  migration); ``list`` fills ``Device.ext_version`` from it; ``revoke`` removes the device's entry
  in the same transaction. The build stamp the browser reports with it (``b``: 64 lowercase hex,
  the hash of the built files its service worker was loaded from) is kept in the same entry
  (``build``) and fills ``Device.ext_build``; a report without a valid stamp leaves the entry
  without one.
- **Disconnect-only key** — ``issue_uninstall_key`` gives a paired device a random key (32 urlsafe
  bytes) that can do one thing: revoke that same device (``revoke_with_uninstall_key``, used by
  the page the browser opens after removing the extension). Only ``sha256(key)`` is kept, one per
  device, in ``meta`` (``META_UNINSTALL_KEYS``, JSON ``{device_id: hash}``, no migration, like the
  extension versions); a new key replaces the previous one; ``revoke`` removes it.
"""

from __future__ import annotations

import dataclasses
import hashlib
import hmac
import json
import logging
import re
import secrets
import sqlite3
from typing import Any

from tube_pkg.core import types as T

log = logging.getLogger(__name__)

PAIRING_TTL_S = 300
"""Validity of the pairing code."""
MAX_ATTEMPTS = 10
"""Wrong attempts, from every address together, before the current code locks."""
MAX_ATTEMPTS_PER_PEER = 5
"""Wrong attempts from one address before the code locks for that address."""
CODE_DIGITS = 6
TOKEN_PREFIX = "tok_"
TOKEN_BYTES = 32
DEVICE_NAME_MAX = 80
CODE_RETENTION_S = 86_400
"""Closed ``pair_codes`` rows older than this are deleted on the next ``start``."""
USED_LOOKBACK = 20
"""Recent used codes checked to answer ``used`` (instead of ``no_active_code``)."""
META_ATTEMPTS = "pair_attempts"
META_EXT_VERSIONS = "ext_versions"
"""Extension version each device last reported: JSON ``{device_id: {"version", "at"}}``, plus
``"build"`` when the report carried a build stamp."""
EXT_VERSION_REFRESH_S = 300
"""The same version reported again is rewritten (new ``at``) at most this often."""
_EXT_VERSION = re.compile(r"[0-9]{1,5}\.[0-9]{1,5}\.[0-9]{1,5}")
_EXT_BUILD = re.compile(r"[0-9a-f]{64}")


def clean_ext_version(value: Any) -> str | None:
    """*value* when it is an ``N.N.N`` version (each part 1–5 digits), else ``None``."""
    if isinstance(value, str) and _EXT_VERSION.fullmatch(value):
        return value
    return None


def clean_ext_build(value: Any) -> str | None:
    """*value* when it is a build stamp (64 lowercase hex, not all zeros: the build's
    placeholder), else ``None``."""
    if isinstance(value, str) and _EXT_BUILD.fullmatch(value) and value.strip("0"):
        return value
    return None


def ext_versions(db: T.Db) -> dict[str, dict[str, Any]]:
    """``{device_id: {"version", "at"[, "build"]}}`` as stored; an unreadable record or entry is
    left out, and so is an unreadable ``build`` (the entry keeps its version)."""
    row = db.query_one("SELECT value FROM meta WHERE key = ?", (META_EXT_VERSIONS,))
    if row is None or not row["value"]:
        return {}
    try:
        data = json.loads(row["value"])
    except ValueError:
        log.warning("meta.%s unreadable; ignored", META_EXT_VERSIONS)
        return {}
    if not isinstance(data, dict):
        return {}
    out: dict[str, dict[str, Any]] = {}
    for device_id, entry in data.items():
        if not isinstance(entry, dict):
            continue
        version = clean_ext_version(entry.get("version"))
        at = entry.get("at")
        if version is None or isinstance(at, bool) or not isinstance(at, int):
            continue
        clean: dict[str, Any] = {"version": version, "at": at}
        build = clean_ext_build(entry.get("build"))
        if build is not None:
            clean["build"] = build
        out[str(device_id)] = clean
    return out


def _write_ext_versions(db: T.Db, data: dict[str, dict[str, Any]]) -> None:
    if not data:
        db.execute("DELETE FROM meta WHERE key = ?", (META_EXT_VERSIONS,))
        return
    db.execute(
        "INSERT INTO meta (key, value) VALUES (?, ?)"
        " ON CONFLICT(key) DO UPDATE SET value = excluded.value",
        (META_EXT_VERSIONS, json.dumps(data, sort_keys=True)),
    )


def report_ext_version(db: T.Db, device_id: str, version: Any, now: int, build: Any = None) -> bool:
    """Store *version* (and the build stamp *build*, when it is one) as what *device_id* runs, at
    *now*. A malformed version, an unknown or revoked device, or the same version and stamp
    reported again within ``EXT_VERSION_REFRESH_S`` writes nothing; a malformed stamp counts as
    none. Returns ``True`` when it wrote."""
    clean = clean_ext_version(version)
    stamp = clean_ext_build(build)
    if clean is None or not device_id:
        return False
    with db.transaction():
        row = db.query_one("SELECT revoked_at FROM devices WHERE id = ?", (str(device_id),))
        if row is None or row["revoked_at"] is not None:
            return False
        data = ext_versions(db)
        current = data.get(str(device_id))
        if (
            current is not None
            and current["version"] == clean
            and current.get("build") == stamp
            and 0 <= int(now) - int(current["at"]) < EXT_VERSION_REFRESH_S
        ):
            return False
        entry: dict[str, Any] = {"version": clean, "at": int(now)}
        if stamp is not None:
            entry["build"] = stamp
        data[str(device_id)] = entry
        _write_ext_versions(db, data)
    return True


def _forget_ext_version(db: T.Db, device_id: str) -> None:
    data = ext_versions(db)
    if data.pop(str(device_id), None) is not None:
        _write_ext_versions(db, data)


META_UNINSTALL_KEYS = "ext_uninstall_keys"
"""Hash of each device's disconnect-only key: JSON ``{device_id: sha256_hex}``."""
UNINSTALL_KEY_BYTES = 32
_HEX64 = re.compile(r"[0-9a-f]{64}")
_NO_HASH = "0" * 64
"""Compared against when the device has no key: every answer costs one comparison."""


def uninstall_key_hashes(db: T.Db) -> dict[str, str]:
    """``{device_id: sha256_hex}`` as stored; an unreadable record or entry is left out."""
    row = db.query_one("SELECT value FROM meta WHERE key = ?", (META_UNINSTALL_KEYS,))
    if row is None or not row["value"]:
        return {}
    try:
        data = json.loads(row["value"])
    except ValueError:
        log.warning("meta.%s unreadable; ignored", META_UNINSTALL_KEYS)
        return {}
    if not isinstance(data, dict):
        return {}
    return {str(k): v for k, v in data.items() if isinstance(v, str) and _HEX64.fullmatch(v)}


def _write_uninstall_keys(db: T.Db, data: dict[str, str]) -> None:
    if not data:
        db.execute("DELETE FROM meta WHERE key = ?", (META_UNINSTALL_KEYS,))
        return
    db.execute(
        "INSERT INTO meta (key, value) VALUES (?, ?)"
        " ON CONFLICT(key) DO UPDATE SET value = excluded.value",
        (META_UNINSTALL_KEYS, json.dumps(data, sort_keys=True)),
    )


def _forget_uninstall_key(db: T.Db, device_id: str) -> None:
    data = uninstall_key_hashes(db)
    if data.pop(str(device_id), None) is not None:
        _write_uninstall_keys(db, data)


def issue_uninstall_key(db: T.Db, device_id: str) -> str | None:
    """A new disconnect-only key for *device_id* (replaces the previous one); ``None`` when the
    device is unknown or revoked. The key itself is returned once and never stored."""
    key = secrets.token_urlsafe(UNINSTALL_KEY_BYTES)
    with db.transaction():
        row = db.query_one("SELECT revoked_at FROM devices WHERE id = ?", (str(device_id),))
        if row is None or row["revoked_at"] is not None:
            return None
        data = uninstall_key_hashes(db)
        data[str(device_id)] = token_hash(key)
        _write_uninstall_keys(db, data)
    return key


def _revoke_row(db: T.Db, device_id: str, now: int) -> bool:
    """Inside a transaction: marks *device_id* revoked (keeps the first ``revoked_at``) and forgets
    what was kept for it. ``False`` when the device does not exist."""
    row = db.query_one("SELECT revoked_at FROM devices WHERE id = ?", (str(device_id),))
    if row is None:
        return False
    if row["revoked_at"] is None:
        db.execute("UPDATE devices SET revoked_at = ? WHERE id = ?", (int(now), str(device_id)))
    _forget_ext_version(db, str(device_id))
    _forget_uninstall_key(db, str(device_id))
    return True


def revoke_with_uninstall_key(db: T.Db, device_id: Any, key: Any, now: int) -> bool:
    """Revoke *device_id* when *key* is its current disconnect-only key. ``True`` only when this
    call revoked it; a wrong key, an unknown or already revoked device change nothing. The hash
    is compared in constant time, also when there is nothing to compare against."""
    if not isinstance(device_id, str) or not isinstance(key, str):
        device_id, key = "", ""
    offered = token_hash(key)
    with db.transaction():
        stored = uninstall_key_hashes(db).get(device_id) if device_id else None
        matches = hmac.compare_digest(offered, stored or _NO_HASH)
        if stored is None or not key or not matches:
            return False
        row = db.query_one("SELECT revoked_at FROM devices WHERE id = ?", (device_id,))
        if row is None or row["revoked_at"] is not None:
            _forget_uninstall_key(db, device_id)
            return False
        return _revoke_row(db, device_id, now)


def token_hash(token: str) -> str:
    """``sha256(token)`` in hex (what goes to ``devices.token_hash``)."""
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


def _code_hash(code: str, salt: str) -> str:
    return f"{salt}${hashlib.sha256((salt + code).encode('utf-8')).hexdigest()}"


def _code_matches(code: str, stored: str) -> bool:
    salt, sep, _ = stored.partition("$")
    if not sep:
        return False
    return hmac.compare_digest(_code_hash(code, salt), stored)


_DEVICE_COLS = "id, name, created_at, last_seen, revoked_at, origin"


def _device(row: T.Row) -> T.Device:
    return T.Device(
        id=str(row["id"]),
        name=str(row["name"] or ""),
        created_at=int(row["created_at"]),
        last_seen=None if row["last_seen"] is None else int(row["last_seen"]),
        revoked_at=None if row["revoked_at"] is None else int(row["revoked_at"]),
        origin=row["origin"] or None,
    )


def create_device(db: T.Db, name: str, origin: str | None, now: int) -> T.PairedDevice:
    """Inside a transaction: a new device row and its token (shown once; only the hash is kept).
    The one way a device is created, whether by the code or by an invitation."""
    clean = " ".join(str(name or "").split())[:DEVICE_NAME_MAX]
    pinned = (str(origin).strip() or None) if origin else None
    token = TOKEN_PREFIX + secrets.token_urlsafe(TOKEN_BYTES)
    device = T.Device(id=f"dev_{secrets.token_hex(6)}", name=clean, created_at=now, origin=pinned)
    db.execute(
        "INSERT INTO devices (id, name, token_hash, created_at, origin) VALUES (?, ?, ?, ?, ?)",
        (device.id, device.name, token_hash(token), now, pinned),
    )
    return T.PairedDevice(device=device, token=token)


def _locked() -> T.PairingFailed:
    return T.PairingFailed("locked", "too many attempts; create a new code in Hermes")


def _no_active() -> T.PairingFailed:
    return T.PairingFailed("no_active_code", "no active pairing code")


class DeviceAuthImpl:
    """Real ``DeviceAuth`` over the plugin's SQLite."""

    PAIRING_TTL_S = PAIRING_TTL_S
    MAX_ATTEMPTS = MAX_ATTEMPTS

    def __init__(self, *, db: T.Db, settings: T.Settings, clock: T.Clock | None = None) -> None:
        self.db = db
        self.settings = settings
        self.clock = clock or T.SystemClock()

    def _now(self) -> int:
        return int(self.clock.now())

    # ------------------------------------------------------------------ pairing

    def start_pairing(self) -> T.PairingCode:
        code = f"{secrets.randbelow(10**CODE_DIGITS):0{CODE_DIGITS}d}"
        stored = _code_hash(code, secrets.token_hex(8))
        with self.db.transaction():
            now = self._now()
            expires = now + PAIRING_TTL_S
            # invalidate the previous unused code ("replaced": closed and without a device)
            self.db.execute("UPDATE pair_codes SET used_at = ? WHERE used_at IS NULL", (now,))
            self.db.execute(
                "DELETE FROM pair_codes WHERE used_at IS NOT NULL AND created_at < ?",
                (now - CODE_RETENTION_S,),
            )
            self.db.execute(
                "INSERT INTO pair_codes (code_hash, created_at, expires_at) VALUES (?, ?, ?)",
                (stored, now, expires),
            )
            self.db.execute("DELETE FROM meta WHERE key = ?", (META_ATTEMPTS,))
        return T.PairingCode(code=code, expires_at=expires)

    def complete_pairing(
        self, code: str, device_name: str, origin: str | None = None, peer: str | None = None
    ) -> T.PairedDevice:
        code = "".join(str(code or "").split())
        name = " ".join(str(device_name or "").split())[:DEVICE_NAME_MAX]
        pinned = (str(origin).strip() or None) if origin else None
        source = str(peer or "")[:64]
        error: T.PairingFailed | None = None
        paired: T.PairedDevice | None = None
        with self.db.transaction():
            now = self._now()
            latest = self.db.query_one(
                "SELECT rowid AS rid, code_hash, expires_at, used_at, device_id"
                " FROM pair_codes ORDER BY created_at DESC, rowid DESC LIMIT 1"
            )
            if latest is None:
                error = _no_active()
            elif latest["used_at"] is not None:
                error = self._closed_reason(code, latest)
            elif now >= int(latest["expires_at"]):
                error = T.PairingFailed("expired", "code expired; create a new one in Hermes")
            elif self._peer_attempts(str(latest["code_hash"]), source) >= MAX_ATTEMPTS_PER_PEER:
                error = _locked()
            elif not _code_matches(code, str(latest["code_hash"])):
                error = self._count_wrong(latest, now, source)
            else:
                paired = self._pair(latest, name, pinned, now)
        # raise only after the COMMIT: the attempt and the lock stay recorded
        if error is not None:
            raise error
        assert paired is not None
        return paired

    def _count_wrong(self, latest: T.Row, now: int, source: str = "") -> T.PairingFailed:
        stored = str(latest["code_hash"])
        attempts = self._attempts(stored) + 1
        by_peer = self._by_peer(stored)
        by_peer[source] = by_peer.get(source, 0) + 1
        record = {"code_hash": stored, "attempts": attempts, "by_peer": by_peer}
        self.db.execute(
            "INSERT INTO meta (key, value) VALUES (?, ?)"
            " ON CONFLICT(key) DO UPDATE SET value = excluded.value",
            (META_ATTEMPTS, json.dumps(record)),
        )
        if attempts >= MAX_ATTEMPTS:
            self.db.execute(
                "UPDATE pair_codes SET used_at = ? WHERE rowid = ?", (now, latest["rid"])
            )
            return _locked()
        if by_peer[source] >= MAX_ATTEMPTS_PER_PEER:
            return _locked()
        remaining = min(MAX_ATTEMPTS - attempts, MAX_ATTEMPTS_PER_PEER - by_peer[source])
        error = T.PairingFailed("invalid_code", f"wrong code ({remaining} attempts left)")
        error.details["remaining"] = remaining
        return error

    def _pair(self, row: T.Row, name: str, origin: str | None, now: int) -> T.PairedDevice:
        paired = create_device(self.db, name, origin, now)
        self.db.execute(
            "UPDATE pair_codes SET used_at = ?, device_id = ? WHERE rowid = ?",
            (now, paired.device.id, row["rid"]),
        )
        self.db.execute("DELETE FROM meta WHERE key = ?", (META_ATTEMPTS,))
        return paired

    def _closed_reason(self, code: str, latest: T.Row) -> T.PairingFailed:
        """Latest code already closed: locked, this code already used, or none active."""
        if latest["device_id"] is None and self._attempts(str(latest["code_hash"])) >= MAX_ATTEMPTS:
            return _locked()
        rows = self.db.query(
            "SELECT code_hash FROM pair_codes WHERE device_id IS NOT NULL"
            " ORDER BY created_at DESC, rowid DESC LIMIT ?",
            (USED_LOOKBACK,),
        )
        if any(_code_matches(code, str(r["code_hash"])) for r in rows):
            return T.PairingFailed("used", "code already used; create a new one in Hermes")
        return _no_active()

    def _record(self, stored: str) -> dict[str, Any]:
        """The attempt record of code *stored* (empty if ``meta`` refers to another code)."""
        row = self.db.query_one("SELECT value FROM meta WHERE key = ?", (META_ATTEMPTS,))
        if row is None or not row["value"]:
            return {}
        try:
            data: Any = json.loads(row["value"])
        except ValueError:
            log.warning("meta.%s unreadable; attempts reset", META_ATTEMPTS)
            return {}
        if not isinstance(data, dict) or data.get("code_hash") != stored:
            return {}
        return data

    def _attempts(self, stored: str) -> int:
        """Wrong attempts of code *stored*, every address together."""
        try:
            return max(0, int(self._record(stored).get("attempts", 0)))
        except (TypeError, ValueError):
            return 0

    def _by_peer(self, stored: str) -> dict[str, int]:
        raw = self._record(stored).get("by_peer")
        if not isinstance(raw, dict):
            return {}
        return {k: v for k, v in raw.items() if isinstance(k, str) and isinstance(v, int) and v > 0}

    def _peer_attempts(self, stored: str, source: str) -> int:
        """Wrong attempts of code *stored* from one address."""
        return self._by_peer(stored).get(source, 0)

    def pairing_open(self) -> bool:
        row = self.db.query_one(
            "SELECT 1 AS x FROM pair_codes WHERE used_at IS NULL AND expires_at > ? LIMIT 1",
            (self._now(),),
        )
        return row is not None

    # ------------------------------------------------------------------ devices

    def verify(self, token: str) -> T.Device:
        if not isinstance(token, str) or not token:
            raise T.Unauthorized("invalid or revoked token")
        row = self.db.query_one(
            f"SELECT {_DEVICE_COLS} FROM devices WHERE token_hash = ?", (token_hash(token),)
        )
        if row is None or row["revoked_at"] is not None:
            raise T.Unauthorized("invalid or revoked token")
        now = self._now()
        try:
            self.db.execute(
                "UPDATE devices SET last_seen = ?"
                " WHERE id = ? AND revoked_at IS NULL AND (last_seen IS NULL OR last_seen <> ?)",
                (now, row["id"], now),
            )
        except sqlite3.Error:  # best effort: a busy database never fails a valid request
            log.debug("could not store last_seen of device %s", row["id"], exc_info=True)
        device = _device(row)
        return T.Device(
            id=device.id,
            name=device.name,
            created_at=device.created_at,
            last_seen=now,
            revoked_at=None,
            origin=device.origin,
        )

    def channel_material(self, device_id: str) -> tuple[T.Device, str] | None:
        """The active device and its ``token_hash``, for the sealed channel. ``None`` if unknown.

        Read only: ``last_seen`` changes in ``touch``, after the channel checked the tag."""
        if not isinstance(device_id, str) or not device_id:
            return None
        row = self.db.query_one(
            f"SELECT {_DEVICE_COLS}, token_hash FROM devices WHERE id = ? AND revoked_at IS NULL",
            (device_id,),
        )
        if row is None:
            return None
        return _device(row), str(row["token_hash"])

    def touch(self, device_id: str) -> None:
        """``last_seen`` of a device whose request the channel accepted (best effort)."""
        now = self._now()
        try:
            self.db.execute(
                "UPDATE devices SET last_seen = ?"
                " WHERE id = ? AND revoked_at IS NULL AND (last_seen IS NULL OR last_seen <> ?)",
                (now, str(device_id), now),
            )
        except sqlite3.Error:  # best effort, as in verify()
            log.debug("could not store last_seen of device %s", device_id, exc_info=True)

    def revoke(self, device_id: str) -> bool:
        with self.db.transaction():
            return _revoke_row(self.db, str(device_id), self._now())

    def list(self) -> list[T.Device]:
        rows = self.db.query(
            f"SELECT {_DEVICE_COLS} FROM devices WHERE revoked_at IS NULL"
            " ORDER BY created_at, rowid"
        )
        versions = ext_versions(self.db)
        out = []
        for r in rows:
            device = _device(r)
            reported = versions.get(device.id)
            if reported is not None:
                device = dataclasses.replace(
                    device, ext_version=reported["version"], ext_build=reported.get("build")
                )
            out.append(device)
        return out

    def any_seen_within(self, seconds: float = T.DEVICE_ONLINE_WINDOW_S) -> bool:
        since = float(self._now()) - float(seconds)
        row = self.db.query_one(
            "SELECT 1 AS x FROM devices WHERE revoked_at IS NULL AND last_seen IS NOT NULL"
            " AND last_seen >= ? LIMIT 1",
            (since,),
        )
        return row is not None


def build(*, db: T.Db, settings: T.Settings, clock: T.Clock | None = None) -> T.DeviceAuth:
    """Real ``DeviceAuth`` (signature from ``BUILD_SIGNATURES``; no network or thread)."""
    return DeviceAuthImpl(db=db, settings=settings, clock=clock)


__all__ = [
    "CODE_DIGITS",
    "MAX_ATTEMPTS",
    "MAX_ATTEMPTS_PER_PEER",
    "META_UNINSTALL_KEYS",
    "PAIRING_TTL_S",
    "TOKEN_PREFIX",
    "DeviceAuthImpl",
    "build",
    "create_device",
    "issue_uninstall_key",
    "revoke_with_uninstall_key",
    "token_hash",
    "uninstall_key_hashes",
]
