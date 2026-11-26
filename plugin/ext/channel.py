"""The sealed channel v2 on ``/ext/*``: the gate on the request head, then the sealed body.

Spec: ``contract/ext-protocol.md`` ("Sealed channel v2"); primitives in ``core/secure_channel.py``.

- ``ChannelState`` belongs to one ``ExtServer`` instance: its secret signs the sessions handed out
  in ``GET /health``, so a new instance (``stop_local`` + ``ensure_server``, a change of bind, a
  reload) refuses every older session.
- ``check_head`` runs before a byte of the body is read: known device, valid session, right tag
  (which covers the declared ``Content-Length``), counter inside the window. The counter is then
  marked under the state's lock (test and mark at once), and only then may the body be read.
- A session's state is born with its first valid tag. Eight live sessions per device and 4 096 in
  total; an evicted session is marked dead until it expires and is never accepted again.
- Every refusal is the same ``401 {"code": "unauthorized", "message": "channel: refused"}``.
"""

from __future__ import annotations

import re
import threading
import time
from collections import OrderedDict
from collections.abc import Callable, Mapping
from dataclasses import dataclass
from typing import Any

from tube_pkg.core import secure_channel as sc
from tube_pkg.core.types import Device, Unauthorized

DEVICE_HEADER = "X-HTBox-Device"
SESSION_HEADER = "X-HTBox-Session"
COUNTER_HEADER = "X-HTBox-Counter"
TAG_HEADER = "X-HTBox-Auth"
SEALED_HEADER = "X-HTBox-Sealed"
SEALED_VALUE = "2"
CHANNEL_VERSION = 2
REFUSED = "channel: refused"

SESSION_TTL_S = 600
MAX_SESSIONS_PER_DEVICE = 8
MAX_SESSIONS = 4096
MAX_DEAD = 4 * MAX_SESSIONS
"""Dead marks kept; past it the oldest go and every session up to their ``t`` is refused."""

_COUNTER_RE = re.compile(r"0|[1-9][0-9]{0,15}")


def refused() -> Unauthorized:
    return Unauthorized(REFUSED)


class Window:
    """The last ``WINDOW`` counters: each one in ``[max - 63, max + MAX_SKIP]`` is taken once."""

    __slots__ = ("bits", "high")

    def __init__(self) -> None:
        self.high = -1
        self.bits = 0

    def take(self, counter: int) -> bool:
        if counter > self.high:
            shift = counter - self.high
            if shift > sc.MAX_SKIP:
                return False
            self.bits = ((self.bits << shift) | 1) & ((1 << sc.WINDOW) - 1)
            self.high = counter
            return True
        offset = self.high - counter
        if offset >= sc.WINDOW or (self.bits >> offset) & 1:
            return False
        self.bits |= 1 << offset
        return True


@dataclass
class _Live:
    t: int
    window: Window


class ChannelState:
    """The secret and the session windows of one server instance."""

    def __init__(
        self, secret: bytes | None = None, clock: Callable[[], float] = time.monotonic
    ) -> None:
        self.secret = secret or sc.new_secret()
        self._clock = clock
        self._started = clock()
        self._lock = threading.Lock()
        self._live: OrderedDict[tuple[str, str], _Live] = OrderedDict()
        self._per_device: dict[str, OrderedDict[str, None]] = {}
        self._dead: OrderedDict[tuple[str, str], int] = OrderedDict()
        self._floor = -1
        self._swept = -1

    def now_t(self) -> int:
        return int(self._clock() - self._started)

    def issue(self) -> str:
        """A new session for ``GET /health``."""
        return sc.make_session(self.secret, self.now_t())

    def session_t(self, session: object) -> int | None:
        """``t`` of a session this instance issued and that has not expired."""
        t = sc.session_time(self.secret, session)
        now = self.now_t()
        if t is None or t > now or now - t > SESSION_TTL_S:
            return None
        return t

    def take(self, device_id: str, session: str, counter: int) -> bool:
        """Test and mark *counter* for ``(device, session)`` at once; ``False`` refuses."""
        t = self.session_t(session)
        if t is None:
            return False
        key = (device_id, session)
        with self._lock:
            self._sweep()
            live = self._live.get(key)
            if live is None:
                if key in self._dead or t <= self._floor:
                    return False
                window = Window()
                if not window.take(counter):
                    return False
                self._admit(key, _Live(t, window))
                return True
            self._live.move_to_end(key)
            self._per_device[device_id].move_to_end(session)
            return live.window.take(counter)

    def _admit(self, key: tuple[str, str], live: _Live) -> None:
        device_id, session = key
        mine = self._per_device.setdefault(device_id, OrderedDict())
        while len(mine) >= MAX_SESSIONS_PER_DEVICE:
            self._evict((device_id, next(iter(mine))))
        while len(self._live) >= MAX_SESSIONS:
            self._evict(next(iter(self._live)))
        mine = self._per_device.setdefault(device_id, OrderedDict())
        mine[session] = None
        self._live[key] = live

    def _evict(self, key: tuple[str, str]) -> None:
        live = self._live.pop(key, None)
        device_id, session = key
        mine = self._per_device.get(device_id)
        if mine is not None:
            mine.pop(session, None)
            if not mine:
                del self._per_device[device_id]
        if live is None:
            return
        self._dead[key] = live.t
        while len(self._dead) > MAX_DEAD:
            _old, old_t = self._dead.popitem(last=False)
            self._floor = max(self._floor, old_t)

    def _sweep(self) -> None:
        """Drops what expired, at most once a second."""
        now = self.now_t()
        if now == self._swept:
            return
        self._swept = now
        for key in [k for k, v in self._live.items() if now - v.t > SESSION_TTL_S]:
            live = self._live.pop(key)
            mine = self._per_device.get(key[0])
            if mine is not None:
                mine.pop(key[1], None)
                if not mine:
                    del self._per_device[key[0]]
            del live
        for key in [k for k, t in self._dead.items() if now - t > SESSION_TTL_S]:
            del self._dead[key]

    def sizes(self) -> tuple[int, int]:
        """``(live, dead)`` (tests and diagnostics)."""
        with self._lock:
            return len(self._live), len(self._dead)


def headers_of(source: Mapping[str, str]) -> dict[str, str]:
    """Header lookup that ignores case, as the transport does."""
    return {str(key).lower(): value for key, value in source.items()}


def has_channel_headers(headers: Mapping[str, str]) -> bool:
    head = headers_of(headers)
    names = (DEVICE_HEADER, SESSION_HEADER, COUNTER_HEADER, TAG_HEADER)
    return any(name.lower() in head for name in names)


@dataclass(frozen=True)
class Grant:
    """A request the gate let through: the device, its keys and the authenticated counter."""

    device: Device
    keys: sc.Keys
    method: str
    target: str
    session: str
    counter: int

    @property
    def id(self) -> str:
        return self.device.id

    def _text(self, kind: str) -> str:
        return sc.signed_text(
            kind, self.method, self.target, self.device.id, self.session, self.counter
        )

    def open_body(self, body: bytes) -> bytes:
        """The plaintext of the request body (``b""`` without one); ``ChannelError`` refuses."""
        if not body:
            return b""
        return sc.open_sealed(self.keys.c2s, self.counter, body, self._text(sc.VERSION))

    def seal(self, payload: bytes) -> bytes:
        """The reply under ``s2c`` with the request's own counter."""
        return sc.seal(self.keys.s2c, self.counter, payload, self._text(sc.RESPONSE_KIND))


def check_head(
    devices: Any,
    state: ChannelState | None,
    method: str,
    target: str,
    headers: Mapping[str, str],
    length: int,
) -> Grant:
    """The gate, from the head alone. ``Unauthorized(REFUSED)`` on any failure."""
    if state is None or not sc.available():
        raise refused()
    head = headers_of(headers)
    device_id = head.get(DEVICE_HEADER.lower(), "")
    session = head.get(SESSION_HEADER.lower(), "")
    raw_counter = head.get(COUNTER_HEADER.lower(), "")
    tag = head.get(TAG_HEADER.lower(), "")
    if not device_id or len(device_id) > 64 or not isinstance(length, int) or length < 0:
        raise refused()
    if not isinstance(raw_counter, str) or not _COUNTER_RE.fullmatch(raw_counter):
        raise refused()
    counter = int(raw_counter)
    if not sc.valid_counter(counter) or state.session_t(session) is None:
        raise refused()
    material = getattr(devices, "channel_material", None)
    found = material(device_id) if callable(material) else None
    if found is None:
        raise refused()
    device, token_material = found
    try:
        keys = sc.keys_from_hash(token_material, session)
        text = sc.signed_text(sc.VERSION, method, target, device_id, session, counter)
        expected = sc.auth_tag(keys.auth, text, length)
    except sc.ChannelError:
        raise refused() from None
    if not sc.same_tag(tag, expected):
        raise refused()
    if not state.take(device_id, session, counter):
        raise refused()
    touch = getattr(devices, "touch", None)
    if callable(touch):
        touch(device_id)  # last_seen only after a valid tag
    return Grant(device, keys, method.upper(), target, session, counter)
