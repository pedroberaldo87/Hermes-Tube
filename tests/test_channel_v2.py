"""Sealed channel v2 through the real server (L1.1 to L1.9 and the server side of L1.11).

Every request here goes over HTTP to a real ``ExtServer`` on 127.0.0.1; the client side is written
from the frozen spec (``contract/vectors/channel-v2.json`` is checked in ``test_secure_channel``).
A peer other than loopback is simulated by replacing ``_Handler._peer``, the one place the server
reads ``client_address``.
"""

from __future__ import annotations

import functools
import http.client
import json
import secrets
import socket
import threading
import time
from collections.abc import Iterator
from dataclasses import dataclass
from pathlib import Path
from typing import Any

import pytest
from fakes import FakeDeviceAuth, FakeSettings
from test_transport import (  # noqa: F401 - fixtures
    EXT,
    SPAN,
    _free_port_block,
    contract,
    ext_ops,
    gen,
    rec,
    stub_handlers,
)

import tube_pkg.core.types as T
from tube_pkg.core import db as core_db
from tube_pkg.core import devices as DV
from tube_pkg.core import secure_channel as sc
from tube_pkg.ext import _server, channel
from tube_pkg.ext import pair as ext_pair
from tube_pkg.ext import proof as PR
from tube_pkg.ext.auth import authenticate as ext_authenticate

LAN_PEER = "192.168.4.7"


class Clock:
    def __init__(self) -> None:
        self.t = 1_700_000_000

    def now(self) -> int:
        return self.t

    def __call__(self) -> int:
        return self.t


@dataclass
class Live:
    db: Any
    devices: Any
    data: Path
    base: int
    handlers: Any
    device_id: str
    token: str

    port: int = 0

    def start(self) -> int:
        port = _server.ensure_server(
            db=self.db,
            settings=FakeSettings(),
            data_dir=self.data,
            handlers=self.handlers,
            port_base=self.base,
            port_span=SPAN,
        )
        assert port is not None
        self.port = port
        return port

    def restart(self) -> int:
        _server.stop_local(self.data)
        return self.start()

    def last_seen(self) -> Any:
        row = self.db.query_one("SELECT last_seen FROM devices WHERE id = ?", (self.device_id,))
        return row["last_seen"]


def _echo(device, body, query):
    return {"ok": True, "data": {"echo": body, "device": device.id}}


def _not_found(device, body, query):
    raise T.NotFound("no such channel")


@pytest.fixture
def live(tmp_path: Path, ext_ops, rec) -> Iterator[Live]:  # noqa: F811
    db = core_db.build(path=str(tmp_path / "v2.db"))
    devices = DV.build(db=db, settings=FakeSettings(), clock=Clock())
    paired = devices.complete_pairing(devices.start_pairing().code, "Chrome")
    data = tmp_path / "v2-data"
    data.mkdir()
    handlers = stub_handlers(
        FakeDeviceAuth(),
        ext_ops,
        rec,
        authenticate=functools.partial(ext_authenticate, devices=devices),
        create_folder=_echo,
        sync_subscriptions=_echo,
        get_channel=_not_found,
        pair_complete=functools.partial(ext_pair.pair_complete, devices=devices),
        pair_invite=functools.partial(ext_pair.pair_invite, db=db, devices=devices),
    )
    srv = Live(db, devices, data, _free_port_block(), handlers, paired.device.id, paired.token)
    srv.start()
    yield srv
    _server.stop_local(data)
    db.close()


# ------------------------------------------------------------------ a client from the spec


def _raw(
    port: int, method: str, target: str, headers: dict[str, str], body: bytes | None = None
) -> tuple[int, dict[str, str], bytes]:
    conn = http.client.HTTPConnection("127.0.0.1", port, timeout=10)
    try:
        conn.request(method, target, body=body, headers={"Origin": EXT, **headers})
        res = conn.getresponse()
        return res.status, {k.lower(): v for k, v in res.getheaders()}, res.read()
    finally:
        conn.close()


def health(port: int, query: str = "") -> dict[str, Any]:
    status, _h, raw = _raw(port, "GET", "/health" + query, {})
    assert status == 200
    return json.loads(raw)["data"]


@dataclass
class Sent:
    status: int
    headers: dict[str, str]
    raw: bytes
    method: str
    target: str
    counter: int
    session: str

    def opened(self, client: Client) -> dict[str, Any]:
        assert self.headers.get("x-htbox-sealed") == "2", (self.status, self.raw[:200])
        aad = sc.signed_text(
            "v2-resp", self.method, self.target, client.device_id, self.session, self.counter
        )
        keys = sc.derive_keys(client.token, self.session)
        return json.loads(sc.open_sealed(keys.s2c, self.counter, self.raw, aad))


class Client:
    def __init__(self, live: Live, session: str | None = None) -> None:
        self.live = live
        self.device_id = live.device_id
        self.token = live.token
        self.session = session or health(live.port)["channel"]["nonce"]
        self.counter = 0
        self._lock = threading.Lock()

    def next(self) -> int:
        with self._lock:
            n = self.counter
            self.counter += 1
            return n

    def headers(
        self, method: str, target: str, counter: int, sealed_len: int, session: str | None = None
    ) -> dict[str, str]:
        session = session or self.session
        keys = sc.derive_keys(self.token, session)
        text = sc.signed_text("v2", method, target, self.device_id, session, counter)
        return {
            channel.DEVICE_HEADER: self.device_id,
            channel.SESSION_HEADER: session,
            channel.COUNTER_HEADER: str(counter),
            channel.TAG_HEADER: sc.auth_tag(keys.auth, text, sealed_len),
        }

    def seal(self, method: str, target: str, counter: int, plaintext: bytes) -> bytes:
        keys = sc.derive_keys(self.token, self.session)
        aad = sc.signed_text("v2", method, target, self.device_id, self.session, counter)
        return sc.seal(keys.c2s, counter, plaintext, aad)

    def send(
        self,
        method: str,
        target: str,
        body: Any = None,
        *,
        counter: int | None = None,
        sent_target: str | None = None,
        raw_body: bytes | None = None,
        headers: dict[str, str] | None = None,
    ) -> Sent:
        n = self.next() if counter is None else counter
        if raw_body is None and body is not None:
            raw_body = self.seal(method, target, n, json.dumps(body).encode())
        sealed_len = len(raw_body) if raw_body else 0
        head = headers or self.headers(method, target, n, sealed_len)
        status, got, raw = _raw(self.live.port, method, sent_target or target, head, raw_body)
        return Sent(status, got, raw, method, target, n, self.session)


REFUSED = {"ok": False, "error": {"code": "unauthorized", "message": "channel: refused"}}


def _refused(sent: Sent) -> bool:
    return (
        sent.status == 401
        and json.loads(sent.raw) == REFUSED
        and "x-htbox-sealed" not in (sent.headers)
    )


# ------------------------------------------------------------------ the happy path


def test_a_sealed_get_and_a_sealed_post_answer_sealed(live: Live) -> None:
    client = Client(live)
    got = client.send("GET", "/ext/state?v=0.2.2")
    assert got.status == 200 and got.opened(client)["ok"] is True
    got = client.send("POST", "/ext/folders", {"name": "Weekend"})
    assert got.status == 200
    assert got.opened(client)["data"] == {"echo": {"name": "Weekend"}, "device": live.device_id}
    assert b"Weekend" not in got.raw


# ------------------------------------------------------------------ L1.1 sessions


def test_the_session_comes_from_the_server_and_is_refused_in_another_shape(live: Live) -> None:
    session = health(live.port)["channel"]["nonce"]
    assert sc.valid_session(session)
    client = Client(live, session)
    assert client.send("GET", "/ext/state", counter=0).status == 200
    # the same request replayed with the session in capitals (A-04): never a second state
    for n in (0, 1):
        head = client.headers("GET", "/ext/state", n, 0)
        head[channel.SESSION_HEADER] = session.upper()
        status, _h, raw = _raw(live.port, "GET", "/ext/state", head)
        assert status == 401 and json.loads(raw) == REFUSED


def test_an_invented_session_is_refused(live: Live) -> None:
    client = Client(live, secrets.token_hex(32))
    assert _refused(client.send("GET", "/ext/state"))


def test_a_restart_refuses_every_older_session(live: Live) -> None:
    client = Client(live)
    first = client.send("GET", "/ext/state", counter=0)
    assert first.status == 200
    live.restart()
    assert _refused(client.send("GET", "/ext/state", counter=1))
    # the very request that passed before, replayed byte for byte
    status, _h, raw = _raw(
        live.port, "GET", "/ext/state", client.headers("GET", "/ext/state", 0, 0)
    )
    assert status == 401 and json.loads(raw) == REFUSED
    fresh = Client(live)
    assert fresh.send("GET", "/ext/state").status == 200


def test_an_old_session_is_refused_after_ten_minutes() -> None:
    now = [100.0]
    state = channel.ChannelState(clock=lambda: now[0])
    session = state.issue()
    assert state.take("dev_1", session, 0) is True
    now[0] += channel.SESSION_TTL_S + 1
    assert state.take("dev_1", session, 1) is False
    assert state.take("dev_1", state.issue(), 0) is True


def test_ten_thousand_sessions_keep_the_state_bounded() -> None:
    state = channel.ChannelState()
    first = state.issue()
    assert state.take("dev_1", first, 0)
    for _ in range(10_000):
        assert state.take("dev_1", state.issue(), 0)
    live, dead = state.sizes()
    assert live == channel.MAX_SESSIONS_PER_DEVICE
    assert dead <= channel.MAX_DEAD
    # an evicted session is never recreated, not even with a counter it never used
    assert state.take("dev_1", first, 1) is False
    assert state.take("dev_1", first, 0) is False
    many = channel.ChannelState()
    for n in range(5_000):
        assert many.take(f"dev_{n}", many.issue(), 0)
    assert many.sizes()[0] == channel.MAX_SESSIONS


# ------------------------------------------------------------------ L1.2 keys and the reply


def test_a_reply_sent_back_as_a_request_is_refused(live: Live) -> None:
    client = Client(live)
    got = client.send("POST", "/ext/folders", {"name": "A"}, counter=5)
    assert got.status == 200
    # same counter in a new request: the window refuses it
    assert _refused(client.send("POST", "/ext/folders", raw_body=got.raw, counter=5))
    # an unused counter: the nonce inside the reply does not match the header
    assert _refused(client.send("POST", "/ext/folders", raw_body=got.raw, counter=6))
    # a new session where counter 5 is still free: the reply is under s2c, not c2s
    other = Client(live)
    assert _refused(other.send("POST", "/ext/folders", raw_body=got.raw, counter=5))


# ------------------------------------------------------------------ L1.3 the raw target


def test_a_changed_query_is_refused(live: Live) -> None:
    client = Client(live)
    assert _refused(client.send("GET", "/ext/feed?limit=1", sent_target="/ext/feed?limit=2"))
    assert _refused(client.send("GET", "/ext/feed?limit=1", sent_target="/ext/feed?limit=%31"))
    assert _refused(client.send("GET", "/ext/feed?limit=1", sent_target="/ext/feed"))
    assert client.send("GET", "/ext/feed?limit=1").status == 200


def test_a_route_with_a_body_refuses_a_sealed_request_without_one(live: Live) -> None:
    client = Client(live)
    assert _refused(client.send("POST", "/ext/folders"))


# ------------------------------------------------------------------ L1.4 the window


def test_a_hundred_sealed_requests_and_eight_in_parallel_all_pass(live: Live) -> None:
    client = Client(live)
    for n in range(100):
        got = client.send("POST", "/ext/folders", {"name": f"f{n}"})
        assert got.status == 200, (n, got.raw[:120])
        assert got.opened(client)["data"]["echo"] == {"name": f"f{n}"}
    results: list[int] = []

    def one() -> None:
        results.append(client.send("POST", "/ext/folders", {"name": "p"}).status)

    threads = [threading.Thread(target=one) for _ in range(8)]
    for t in threads:
        t.start()
    for t in threads:
        t.join()
    assert results == [200] * 8


def test_out_of_order_counters_pass_once_each(live: Live) -> None:
    client = Client(live)
    assert client.send("GET", "/ext/state", counter=5).status == 200
    assert client.send("GET", "/ext/state", counter=4).status == 200
    assert _refused(client.send("GET", "/ext/state", counter=4))
    assert _refused(client.send("GET", "/ext/state", counter=5))
    assert client.send("GET", "/ext/state", counter=5 + sc.MAX_SKIP).status == 200
    assert _refused(client.send("GET", "/ext/state", counter=5 + 2 * sc.MAX_SKIP + 1))
    assert _refused(client.send("GET", "/ext/state", counter=4))  # now below the window


def test_two_threads_with_the_same_counter_get_exactly_one_answer(live: Live) -> None:
    for trial in range(5):
        client = Client(live)
        target = f"/ext/state?trial={trial}"
        headers = client.headers("GET", target, 0, 0)
        barrier = threading.Barrier(2)
        statuses: list[int] = []

        def one(
            h: dict[str, str] = headers,
            t: str = target,
            gate: threading.Barrier = barrier,
            out: list[int] = statuses,
        ) -> None:
            gate.wait()
            out.append(_raw(live.port, "GET", t, h)[0])

        threads = [threading.Thread(target=one) for _ in range(2)]
        for t in threads:
            t.start()
        for t in threads:
            t.join()
        assert sorted(statuses) == [200, 401], statuses


# ------------------------------------------------------------------ L1.5 the gate before the body


def test_a_wrong_tag_with_a_huge_length_is_refused_at_once(live: Live) -> None:
    client = Client(live)
    before = live.last_seen()
    head = client.headers("POST", "/ext/sync/subscriptions", 0, 16 * 1024 * 1024)
    head[channel.TAG_HEADER] = "0" * 64
    lines = [
        "POST /ext/sync/subscriptions HTTP/1.1",
        f"Host: 127.0.0.1:{live.port}",
        f"Origin: {EXT}",
        "Content-Length: 16777216",
        *(f"{k}: {v}" for k, v in head.items()),
    ]
    sock = socket.create_connection(("127.0.0.1", live.port), timeout=5)
    try:
        started = time.monotonic()
        sock.sendall(("\r\n".join(lines) + "\r\n\r\n").encode())
        reply = b""
        while b"\r\n\r\n" not in reply:
            chunk = sock.recv(65536)
            if not chunk:
                break
            reply += chunk
        elapsed = time.monotonic() - started
    finally:
        sock.close()
    assert reply.startswith(b"HTTP/1.1 401"), reply[:80]
    assert elapsed < 2
    assert live.last_seen() == before


def test_a_valid_tag_over_the_route_limit_gets_a_sealed_422_unread(live: Live) -> None:
    client = Client(live)
    length = 2 * 1024 * 1024  # /ext/folders takes 1 MiB
    head = client.headers("POST", "/ext/folders", 0, length)
    lines = [
        "POST /ext/folders HTTP/1.1",
        f"Host: 127.0.0.1:{live.port}",
        f"Origin: {EXT}",
        f"Content-Length: {length}",
        *(f"{k}: {v}" for k, v in head.items()),
    ]
    sock = socket.create_connection(("127.0.0.1", live.port), timeout=5)
    try:
        sock.sendall(("\r\n".join(lines) + "\r\n\r\n").encode())
        reply = b""
        while True:
            chunk = sock.recv(65536)
            if not chunk:
                break
            reply += chunk
    finally:
        sock.close()
    top, _sep, raw = reply.partition(b"\r\n\r\n")
    assert top.startswith(b"HTTP/1.1 422"), top[:80]
    assert b"X-HTBox-Sealed: 2" in top
    sent = Sent(422, {"x-htbox-sealed": "2"}, raw, "POST", "/ext/folders", 0, client.session)
    assert sent.opened(client)["error"]["code"] == "invalid"


def test_last_seen_changes_only_after_a_valid_tag(live: Live) -> None:
    live.db.execute("UPDATE devices SET last_seen = NULL WHERE id = ?", (live.device_id,))
    client = Client(live)
    bad = client.headers("GET", "/ext/state", 0, 0)
    bad[channel.TAG_HEADER] = "1" * 64
    assert _raw(live.port, "GET", "/ext/state", bad)[0] == 401
    assert live.last_seen() is None
    assert client.send("GET", "/ext/state").status == 200
    assert live.last_seen() is not None


# ------------------------------------------------------------------ L1.6 errors


def test_a_domain_error_through_the_channel_is_sealed_with_its_status(live: Live) -> None:
    client = Client(live)
    got = client.send("GET", "/ext/channels/UC123")
    assert got.status == 404
    assert got.opened(client)["error"]["code"] == "not_found"


def test_an_unknown_device_and_a_wrong_tag_get_the_same_body(live: Live) -> None:
    client = Client(live)
    unknown = client.headers("GET", "/ext/state", 0, 0)
    unknown[channel.DEVICE_HEADER] = "dev_nobody"
    wrong = client.headers("GET", "/ext/state", 1, 0)
    wrong[channel.TAG_HEADER] = "2" * 64
    a = _raw(live.port, "GET", "/ext/state", unknown)
    b = _raw(live.port, "GET", "/ext/state", wrong)
    assert a[0] == b[0] == 401
    assert a[2] == b[2]
    assert json.loads(a[2]) == REFUSED


# ------------------------------------------------------------------ L1.7 (server side) and L1.8


def test_without_cryptography_health_has_no_channel_and_bearer_still_works(
    live: Live, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(sc, "AESGCM", None)
    live.restart()
    data = health(live.port)
    assert "channel" not in data
    status, _h, _raw_body = _raw(
        live.port, "GET", "/ext/state", {"Authorization": f"Bearer {live.token}"}
    )
    assert status == 200
    monkeypatch.undo()
    client = Client(live, secrets.token_hex(32))
    assert _refused(client.send("GET", "/ext/state"))


def test_bearer_is_accepted_only_from_a_loopback_peer(
    live: Live, monkeypatch: pytest.MonkeyPatch
) -> None:
    bearer = {"Authorization": f"Bearer {live.token}"}
    assert _raw(live.port, "GET", "/ext/state", bearer)[0] == 200
    monkeypatch.setattr(_server._Handler, "_peer", lambda self: LAN_PEER)
    status, _h, raw = _raw(live.port, "GET", "/ext/state", bearer)
    assert status == 401 and json.loads(raw) == REFUSED
    # the channel still works from the same peer
    assert Client(live).send("GET", "/ext/state").status == 200


# ------------------------------------------------------------------ L1.9 the health proof


def test_the_health_proof_covers_the_channel_nonce(live: Live) -> None:
    nonce = "cd" * 16
    data = health(live.port, f"?device={live.device_id}&nonce={nonce}")
    session = data["channel"]["nonce"]
    th = sc.token_hash(live.token)
    assert data["proof"] == sc.server_proof(th, nonce, live.port, session)
    other = health(live.port)["channel"]["nonce"]
    assert data["proof"] != sc.server_proof(th, nonce, live.port, other)
    assert data["proof"] != sc.server_proof(th, nonce, live.port, "")


# ------------------------------------------------------------------ L1.11 (server side)


def _post(port: int, target: str, body: Any) -> tuple[int, bytes]:
    status, _h, raw = _raw(
        port, "POST", target, {"Content-Type": "application/json"}, json.dumps(body).encode()
    )
    return status, raw


def test_pairing_over_http_never_sends_the_token_in_clear(live: Live) -> None:
    PR.SESSIONS.clear()
    code = live.devices.start_pairing().code
    a, x = PR.client_start(code)
    status, raw = _post(live.port, "/pair/complete", {"name": "Chrome", "pake": {"x": x}})
    assert status == 200, raw
    pake = json.loads(raw)["data"]["pake"]
    key = PR.client_finish(code, a, x, pake["y"], f"127.0.0.1:{live.port}")
    assert key is not None and PR.same(pake["confirm"], PR.confirm(key, "server"))
    confirm = PR.confirm(key, "client")
    body = {"name": "Chrome", "pake": {"session": pake["session"], "confirm": confirm}}
    status, raw = _post(live.port, "/pair/complete", body)
    assert status == 200, raw
    assert b"tok_" not in raw
    data = json.loads(raw)["data"]
    assert set(data) == {"device", "sealed_token"}
    token = sc.open_token(key, data["sealed_token"], data["device"]["id"])
    assert live.devices.verify(token).id == data["device"]["id"]


def test_the_plain_code_and_the_invite_are_refused_off_this_computer(
    live: Live, monkeypatch: pytest.MonkeyPatch
) -> None:
    code = live.devices.start_pairing().code
    monkeypatch.setattr(_server._Handler, "_peer", lambda self: LAN_PEER)
    status, raw = _post(live.port, "/pair/complete", {"code": code, "name": "x"})
    assert status == 403 and json.loads(raw)["error"]["code"] == "host_forbidden"
    status, raw = _post(live.port, "/pair/invite", {"invite": "inv_" + "a" * 43, "name": "x"})
    assert status == 403 and json.loads(raw)["error"]["code"] == "host_forbidden"
    assert live.devices.pairing_open() is True, "a refused body spends no attempt"
    monkeypatch.undo()
    status, raw = _post(live.port, "/pair/complete", {"code": code, "name": "x"})
    assert status == 200 and json.loads(raw)["data"]["token"].startswith("tok_")


def test_pairing_attempts_are_counted_per_address(
    live: Live, monkeypatch: pytest.MonkeyPatch
) -> None:
    """PR-14 over HTTP: one address spends five, the code stays open for the next."""
    PR.SESSIONS.clear()
    live.devices.start_pairing()
    peer = [LAN_PEER]
    monkeypatch.setattr(_server._Handler, "_peer", lambda self: peer[0])
    codes = []
    for _ in range(6):
        _a, x = PR.client_start("000000")
        status, raw = _post(live.port, "/pair/complete", {"name": "x", "pake": {"x": x}})
        codes.append(json.loads(raw).get("error", {}).get("code", "ok"))
    assert codes == ["ok"] * 4 + ["locked", "locked"]
    peer[0] = "192.168.4.8"
    _a, x = PR.client_start("000000")
    status, raw = _post(live.port, "/pair/complete", {"name": "x", "pake": {"x": x}})
    assert status == 200, raw


def test_the_body_flag_of_each_route_is_the_contract_request_body(ext_ops) -> None:  # noqa: F811
    from tube_pkg.ext import _mount

    for route in _mount.ROUTES:
        op = ext_ops[route.handler]
        assert route.body == bool(op.raw.get("requestBody")), route.path
