"""Transports: the extension's own server, the ``/ext/*`` route mounter and ``_header``.

Covers (contract/ext-protocol.md §1–§5 and §9):

- server: ``/health`` in the contract format (no pid/path), a single owner across 2 processes
  (race), dead owner → the other takes the same port, port fallback (including a port taken
  on ``*:P``), ``127.0.0.1`` only, invalid ``Host`` 403, web origin 403 without CORS, preflight,
  disabled-plugin guard (503 and shuts down), ``stop_local``, ``endpoint_up``/``current_port``;
- mounter: the 12 contract routes, 401 missing/wrong/``Basic`` (fake ``DeviceAuth`` from
  ``tests/fakes``), ``origin_mismatch``, ``origin_required``, ``TubeError`` → status from
  ``ERROR_HTTP_STATUS``, invalid JSON, body limit, unknown route 404; answers validated
  against the contract (``scripts/gen_types.py``, ``strict=True``);
- ``_header``: ``env -i python -I <shim>`` resolves home, plugin and database with the plugin
  symlinked and copied into a fake ``HERMES_HOME`` tree.

Network: ``127.0.0.1`` only. Ports: random free blocks (never the real range 47615–47624).
"""

from __future__ import annotations

import contextlib
import dataclasses
import functools
import http.client
import importlib.util
import json
import os
import random
import shutil
import signal
import socket
import subprocess
import sys
import time
from collections.abc import Iterator
from pathlib import Path
from typing import Any

import pytest
import yaml
from fakes import FakeDeviceAuth, FakeSettings

import tube_pkg.core.types as T
from tube_pkg._id import PLUGIN_ID
from tube_pkg.core import db as core_db
from tube_pkg.core import netaddresses
from tube_pkg.core import secure_channel as sc
from tube_pkg.ext import _mount, _server
from tube_pkg.routines import _header

ROOT = Path(__file__).resolve().parents[1]
PLUGIN_SRC = ROOT / "plugin"
GEN = ROOT / "scripts" / "gen_types.py"
EXT = "chrome-extension://abcdefghijklmnopabcdefghijklmnop"
EXT_OTHER = "chrome-extension://ponmlkjihgfedcbaponmlkjihgfedcba"
WEB = "https://www.youtube.com"
SPAN = 3


# ==================== contract


def _load_gen():
    spec = importlib.util.spec_from_file_location("_tube_gen_types_transport", GEN)
    assert spec is not None and spec.loader is not None
    module = importlib.util.module_from_spec(spec)
    sys.modules[spec.name] = module
    spec.loader.exec_module(module)
    return module


@pytest.fixture(scope="module")
def gen():
    return _load_gen()


@pytest.fixture(scope="module")
def contract(gen):
    return gen.load_contract(ROOT)


@pytest.fixture(scope="module")
def ext_ops(gen, contract) -> dict[str, Any]:
    """``x-handler`` → contract operation (``x-transport: ext`` routes except ``/health``)."""
    out = {}
    for op in gen.iter_operations(contract):
        if op.transport == "ext" and op.path != "/health":
            out[op.raw["x-handler"]] = op
    return out


def _validate_envelope(gen, op, payload: dict) -> None:
    gen.validate_instance({"$ref": "#/components/schemas/AnyEnvelope"}, payload, ROOT, strict=False)
    if payload["ok"]:
        if op is not None and op.data_schema is not None:
            gen.validate_instance(op.data_schema, payload["data"], ROOT, current=op.doc)
    else:
        gen.validate_instance({"$ref": "#/components/schemas/ErrorEnvelope"}, payload, ROOT)


# ==================== utilities


def _free_port_block(span: int = SPAN) -> int:
    """P with P..P+span-1 free on 127.0.0.1 (best effort; never the real range)."""
    # outside the ephemeral range (macOS: 49152+): outgoing connections from other processes
    # (agents in parallel, HTTP) took P+1 between the check and the bind → flaky test
    rng = random.Random()
    for _ in range(300):
        p = rng.randrange(20000, 40000 - span)
        if _server.PORT_BASE - span <= p <= _server.PORT_BASE + 20:
            continue
        ok = True
        for q in range(p, p + span):
            t = socket.socket()
            try:
                t.bind(("127.0.0.1", q))
            except OSError:
                ok = False
            finally:
                t.close()
        if ok:
            return p
    raise RuntimeError("no free port block")


def _refused(port: int) -> bool:
    try:
        with socket.create_connection(("127.0.0.1", port), timeout=0.3):
            return False
    except ConnectionRefusedError:
        return True
    except OSError:
        return False


def _wait(pred, timeout: float = 20.0, step: float = 0.05) -> bool:  # slack: busy machine
    deadline = time.monotonic() + timeout
    while time.monotonic() < deadline:
        if pred():
            return True
        time.sleep(step)
    return pred()


def req(
    port: int,
    method: str,
    path: str,
    *,
    headers: dict[str, str] | None = None,
    body: Any = None,
    raw: bytes | None = None,
    host: str | None = None,
) -> tuple[int, dict[str, str], Any]:
    conn = http.client.HTTPConnection("127.0.0.1", port, timeout=5)
    conn.putrequest(method, path, skip_host=True, skip_accept_encoding=True)
    conn.putheader("Host", host if host is not None else f"127.0.0.1:{port}")
    data = raw if raw is not None else (None if body is None else json.dumps(body).encode())
    for k, v in (headers or {}).items():
        conn.putheader(k, v)
    if data is not None:
        conn.putheader("Content-Type", "application/json")
        conn.putheader("Content-Length", str(len(data)))
    conn.endheaders()
    if data is not None:
        conn.send(data)
    r = conn.getresponse()
    content = r.read()
    hdrs = {k.lower(): v for k, v in r.getheaders()}
    conn.close()
    payload = json.loads(content) if content else None
    return r.status, hdrs, payload


def bearer(token: str = "tok-dev-1") -> dict[str, str]:
    return {"Authorization": f"Bearer {token}"}


# ==================== fake handlers


class Recorder:
    def __init__(self) -> None:
        self.calls: list[tuple[str, Any, Any, dict[str, str]]] = []


def stub_handlers(
    devices: FakeDeviceAuth, ext_ops: dict[str, Any], rec: Recorder, **override
) -> _mount.ExtHandlers:
    """One handler per ``x-handler`` with the contract example; no example → ``Conflict``."""

    def make(name: str):
        op = ext_ops[name]

        def handler(device, body, query):
            rec.calls.append((name, device, body, dict(query)))
            if op.example_data is None:
                raise T.Conflict("Search expired; the host already finished")
            return {"ok": True, "data": op.example_data}

        return handler

    fields = {
        f.name: make(f.name)
        for f in dataclasses.fields(_mount.ExtHandlers)
        if f.name != "authenticate"
    }
    fields["authenticate"] = _mount.bearer_authenticator(devices)
    fields.update(override)
    return _mount.ExtHandlers(**fields)


# ==================== fixtures


@pytest.fixture
def home(tmp_path: Path) -> Path:
    h = tmp_path / "home"
    (h / "plugin-data" / PLUGIN_ID).mkdir(parents=True)
    return h


@pytest.fixture
def data_dir(home: Path) -> Iterator[Path]:
    d = home / "plugin-data" / PLUGIN_ID
    yield d
    _server.stop_local(d)


@pytest.fixture
def tdb(data_dir: Path) -> Iterator[Any]:
    db = core_db.build(path=str(data_dir / "tube.db"))
    yield db
    _server.stop_local(data_dir)
    db.close()


@pytest.fixture
def devices() -> FakeDeviceAuth:
    d = FakeDeviceAuth()
    d.add_device("Chrome — Mac")  # dev-1 / tok-dev-1
    return d


@pytest.fixture
def rec() -> Recorder:
    return Recorder()


@pytest.fixture
def base() -> int:
    return _free_port_block()


@pytest.fixture
def running(tdb, data_dir, devices, ext_ops, rec, base) -> int:
    port = _server.ensure_server(
        db=tdb,
        settings=FakeSettings(),
        data_dir=data_dir,
        handlers=stub_handlers(devices, ext_ops, rec),
        port_base=base,
        port_span=SPAN,
    )
    assert port == base
    return port


def _meta(db) -> dict[str, str]:
    return {r["key"]: r["value"] for r in db.query("SELECT key, value FROM meta")}


# ==================== server: owner and port


def test_contract_constants(tdb):
    """R3 lock: the server listens on 127.0.0.1 by default; 0.0.0.0 comes only from the choice the
    person stored (``ext_bind = any``), and only with the sealed channel available."""
    assert _server.PORT_BASE == 47615
    assert _server.PORT_SPAN == 10
    assert _server.HOST == "127.0.0.1"
    assert _server.LISTEN_ANY == "0.0.0.0"
    assert _server.wanted_host(tdb) == "127.0.0.1"
    for stored, host in (
        ("loopback", "127.0.0.1"),
        ("0.0.0.0", "127.0.0.1"),
        ("everywhere", "127.0.0.1"),
        ("any", "0.0.0.0"),
    ):
        _server._meta_set(tdb, {_server.META_EXT_BIND: stored})
        assert _server.wanted_host(tdb) == host, stored


def test_health_contract_shape_and_meta(gen, contract, running, tdb, data_dir):
    status, hdrs, payload = req(running, "GET", "/health")
    assert status == 200
    assert payload["ok"] is True
    op = gen.get_operation(contract, "extHealth")
    _validate_envelope(gen, op, payload)  # strict: no pid, no path
    data = payload["data"]
    assert data["service"] == PLUGIN_ID
    assert data["pairing_open"] is False
    meta = _meta(tdb)
    assert meta[T.META_EXT_PORT] == str(running)
    assert meta["ext_instance"] == data["instance"]
    assert meta["ext_owner_pid"] == str(os.getpid())
    assert meta["ext_owner_role"]
    assert str(data_dir) not in json.dumps(payload)
    assert hdrs["content-type"].startswith("application/json")
    assert _server.endpoint_up(db=tdb, data_dir=data_dir) is True
    assert _server.current_port(db=tdb) == running


def test_pairing_open_reflects_active_code(running, tdb):
    now = int(time.time())
    tdb.execute(
        "INSERT INTO pair_codes (code_hash, created_at, expires_at) VALUES (?, ?, ?)",
        ("h-old", now - 600, now - 300),
    )
    assert req(running, "GET", "/health")[2]["data"]["pairing_open"] is False
    tdb.execute(
        "INSERT INTO pair_codes (code_hash, created_at, expires_at) VALUES (?, ?, ?)",
        ("h-new", now, now + 300),
    )
    assert req(running, "GET", "/health")[2]["data"]["pairing_open"] is True


def test_pairing_open_override(tdb, data_dir, devices, ext_ops, rec, base):
    port = _server.ensure_server(
        db=tdb,
        settings=FakeSettings(),
        data_dir=data_dir,
        handlers=stub_handlers(devices, ext_ops, rec),
        port_base=base,
        port_span=SPAN,
        pairing_open=lambda: True,
    )
    assert req(port, "GET", "/health")[2]["data"]["pairing_open"] is True


def test_second_ensure_same_process_reuses(running, tdb, data_dir, devices, ext_ops, rec, base):
    instance = _meta(tdb)["ext_instance"]
    again = _server.ensure_server(
        db=tdb,
        settings=FakeSettings(),
        data_dir=data_dir,
        handlers=stub_handlers(devices, ext_ops, rec),
        port_base=base,
        port_span=SPAN,
    )
    assert again == running
    assert _meta(tdb)["ext_instance"] == instance


def test_binds_loopback_by_default(running, data_dir, tdb):
    """An installation that never asked for the network listens on loopback only (rule 3)."""
    srv = _server.local_server(data_dir)
    assert srv is not None
    assert srv.address[0] == "127.0.0.1"
    assert _server._meta_get(tdb).get(_server.META_EXT_BIND) is None


def _ensure(tdb, data_dir, devices, ext_ops, rec, base, **kw) -> int | None:
    return _server.ensure_server(
        db=tdb,
        settings=FakeSettings(),
        data_dir=data_dir,
        handlers=stub_handlers(devices, ext_ops, rec),
        port_base=base,
        port_span=SPAN,
        **kw,
    )


def test_the_wide_bind_needs_the_stored_choice_and_survives_stop_and_retire(
    tdb, data_dir, devices, ext_ops, rec, base
):
    """`ext_bind: any` is what turns 0.0.0.0 on; it is a preference, not owner state, so a stop,
    an unload/reload or an update keep it (A-06)."""
    _server._meta_set(tdb, {_server.META_EXT_BIND: "any"})
    assert _ensure(tdb, data_dir, devices, ext_ops, rec, base) == base
    srv = _server.local_server(data_dir)
    assert srv is not None and srv.address[0] == _server.LISTEN_ANY == "0.0.0.0"
    assert _server._meta_get(tdb)[_server.META_EXT_HOST] == "0.0.0.0"
    assert _server.META_EXT_BIND not in _server.META_KEYS
    _server.retire(data_dir)
    assert _server._meta_get(tdb).get(_server.META_EXT_BIND) == "any"
    assert _server.META_EXT_HOST not in _server._meta_get(tdb)  # owner state goes with the owner
    _server.mark_loaded(data_dir)
    assert _ensure(tdb, data_dir, devices, ext_ops, rec, base) == base
    srv = _server.local_server(data_dir)
    assert srv is not None and srv.host == "0.0.0.0"
    _server.stop_local(data_dir)
    assert _server._meta_get(tdb).get(_server.META_EXT_BIND) == "any"


def test_without_cryptography_no_channel_and_never_the_wide_bind(
    monkeypatch, tdb, data_dir, devices, ext_ops, rec, base
):
    monkeypatch.setattr(sc, "AESGCM", None)
    monkeypatch.setattr(sc, "HKDF", None)
    assert _server.channel_ready() is False
    _server._meta_set(tdb, {_server.META_EXT_BIND: "any"})
    port = _ensure(tdb, data_dir, devices, ext_ops, rec, base)
    srv = _server.local_server(data_dir)
    assert srv is not None and srv.address[0] == "127.0.0.1"
    assert "channel" not in req(port, "GET", "/health")[2]["data"]
    assert req(port, "GET", "/ext/state", headers={"Origin": EXT, **bearer()})[0] == 200
    _server.stop_local(data_dir)
    _ensure(tdb, data_dir, devices, ext_ops, rec, base, host=_server.LISTEN_ANY)
    srv = _server.local_server(data_dir)
    assert srv is not None and srv.address[0] == "127.0.0.1"


@pytest.fixture
def wired_ext(monkeypatch, tdb, data_dir, devices, ext_ops, rec, base):
    """``wiring`` pointed at this test's database, folder and port range."""
    from tube_pkg import wiring

    def ensure(*, role: str | None = None) -> int | None:
        return _ensure(tdb, data_dir, devices, ext_ops, rec, base, role=role)

    monkeypatch.setattr(wiring, "get_db", lambda: tdb)
    monkeypatch.setattr(wiring, "data_dir", lambda: data_dir)
    monkeypatch.setattr(wiring, "ensure_ext_server", ensure)
    return wiring


def test_set_ext_network_listens_on_the_local_network_and_back(wired_ext, data_dir, base):
    env = wired_ext.set_ext_network("local_network")
    assert (env["bind"], env["listening"], env["pending"], env["port"]) == (
        "local_network",
        "local_network",
        False,
        base,
    )
    srv = _server.local_server(data_dir)
    assert srv is not None and srv.host == "0.0.0.0"
    env = wired_ext.set_ext_network("loopback")
    assert (env["bind"], env["listening"], env["pending"]) == ("loopback", "loopback", False)
    srv = _server.local_server(data_dir)
    assert srv is not None and srv.host == "127.0.0.1"


def test_set_ext_network_without_cryptography_is_invalid(wired_ext, monkeypatch, tdb):
    monkeypatch.setattr(sc, "AESGCM", None)
    with pytest.raises(T.ValidationError) as caught:
        wired_ext.set_ext_network("local_network")
    assert caught.value.details.get("reason") == "needs_crypto"
    assert _server._meta_get(tdb).get(_server.META_EXT_BIND) is None
    assert wired_ext.ext_network()["reason"] in {"needs_crypto", "wsl"}
    from tube_pkg.api import pair as api_pair

    env = api_pair.post_ext_network({"bind": "local_network"}, {})
    assert env["ok"] is False and env["error"]["code"] == "invalid"
    assert env["error"]["reason"] == "needs_crypto"


def test_fallback_to_next_port_when_preferred_taken(tdb, data_dir, devices, ext_ops, rec, base):
    other = socket.socket()
    other.bind(("127.0.0.1", base))
    other.listen(16)
    try:
        port = _server.ensure_server(
            db=tdb,
            settings=FakeSettings(),
            data_dir=data_dir,
            handlers=stub_handlers(devices, ext_ops, rec),
            port_base=base,
            port_span=SPAN,
        )
        assert port == base + 1
        assert req(port, "GET", "/health")[0] == 200
    finally:
        other.close()


def test_preferred_taken_on_wildcard_is_not_shared(tdb, data_dir, devices, ext_ops, rec, base):
    """Another app on ``*:P``: the connection probe skips P (on macOS SO_REUSEADDR would steal)."""
    other = socket.socket()
    other.bind(("", base))
    other.listen(16)
    try:
        port = _server.ensure_server(
            db=tdb,
            settings=FakeSettings(),
            data_dir=data_dir,
            handlers=stub_handlers(devices, ext_ops, rec),
            port_base=base,
            port_span=SPAN,
        )
        assert port == base + 1
        probe = socket.create_connection(("127.0.0.1", base), timeout=1)
        conn, _ = other.accept()  # the connection to 127.0.0.1:P reached the other app
        conn.close()
        probe.close()
    finally:
        other.close()


def test_whole_range_taken_returns_none(tdb, data_dir, devices, ext_ops, rec, base):
    socks = []
    try:
        for p in range(base, base + SPAN):
            s = socket.socket()
            s.bind(("127.0.0.1", p))
            s.listen(1)
            socks.append(s)
        port = _server.ensure_server(
            db=tdb,
            settings=FakeSettings(),
            data_dir=data_dir,
            handlers=stub_handlers(devices, ext_ops, rec),
            port_base=base,
            port_span=SPAN,
        )
        assert port is None
        assert _server.endpoint_up(db=tdb, data_dir=data_dir) is False
        assert _server.local_server(data_dir) is None
    finally:
        for s in socks:
            s.close()


def test_stale_meta_pointing_to_foreign_service_is_ignored(
    tdb, data_dir, devices, ext_ops, rec, base
):
    tdb.execute(
        "INSERT OR REPLACE INTO meta (key, value) VALUES (?, ?), (?, ?)",
        (T.META_EXT_PORT, str(base + 2), "ext_instance", "dead"),
    )
    assert _server.endpoint_up(db=tdb, data_dir=data_dir) is False
    port = _server.ensure_server(
        db=tdb,
        settings=FakeSettings(),
        data_dir=data_dir,
        handlers=stub_handlers(devices, ext_ops, rec),
        port_base=base,
        port_span=SPAN,
    )
    assert port == base
    assert _meta(tdb)["ext_instance"] != "dead"


def test_stop_local_clears_meta_and_frees_lock(running, tdb, data_dir, devices, ext_ops, rec, base):
    assert _server.stop_local(data_dir) is True
    assert _refused(running)
    meta = _meta(tdb)
    assert T.META_EXT_PORT not in meta and "ext_instance" not in meta
    assert _server.endpoint_up(db=tdb, data_dir=data_dir) is False
    assert _server.current_port(db=tdb) is None
    again = _server.ensure_server(
        db=tdb,
        settings=FakeSettings(),
        data_dir=data_dir,
        handlers=stub_handlers(devices, ext_ops, rec),
        port_base=base,
        port_span=SPAN,
    )
    assert again == base


def test_stop_all(running, data_dir):
    assert _server.stop() is True
    assert _server.local_server(data_dir) is None
    assert _refused(running)


def test_handlers_come_from_wiring_when_not_given(
    tdb, data_dir, devices, ext_ops, rec, base, monkeypatch
):
    """Without ``handlers=``: uses ``tube_pkg.wiring.ext_handlers(db=, settings=)``."""
    import types as _types

    seen = {}

    def ext_handlers(*, db, settings):
        seen["db"], seen["settings"] = db, settings
        return stub_handlers(devices, ext_ops, rec)

    fake = _types.ModuleType("tube_pkg.wiring")
    fake.ext_handlers = ext_handlers
    monkeypatch.setitem(sys.modules, "tube_pkg.wiring", fake)
    settings = FakeSettings()
    port = _server.ensure_server(
        db=tdb, settings=settings, data_dir=data_dir, port_base=base, port_span=SPAN
    )
    assert port == base
    assert seen == {"db": tdb, "settings": settings}
    assert req(port, "GET", "/ext/state", headers=bearer())[0] == 200


def test_wiring_failure_returns_none(tdb, data_dir, base, monkeypatch):
    import types as _types

    def broken(*, db, settings):
        raise RuntimeError("boom")

    fake = _types.ModuleType("tube_pkg.wiring")
    fake.ext_handlers = broken
    monkeypatch.setitem(sys.modules, "tube_pkg.wiring", fake)
    assert (
        _server.ensure_server(
            db=tdb, settings=FakeSettings(), data_dir=data_dir, port_base=base, port_span=SPAN
        )
        is None
    )
    assert _server.local_server(data_dir) is None
    # the lock was released: another ensure (with handlers) can start it
    assert _server.try_lock_free(data_dir) is True


# ==================== server: race between processes

CHILD = r"""
import importlib.util, json, os, sys, time
spec = importlib.util.spec_from_file_location("_tube_boot_child", sys.argv[1])
m = importlib.util.module_from_spec(spec); spec.loader.exec_module(m); m.ensure()
import dataclasses
import functools
from tube_pkg.core import db as core_db
from tube_pkg.ext import _mount, _server
data_dir, base, start_at = sys.argv[2], int(sys.argv[3]), float(sys.argv[4])
db = core_db.build(path=os.path.join(data_dir, "tube.db"))
ok = lambda d, b, q: {"ok": True, "data": {}}
fields = {f.name: ok for f in dataclasses.fields(_mount.ExtHandlers)}
fields["authenticate"] = lambda a, o: None
handlers = _mount.ExtHandlers(**fields)
while time.time() < start_at:
    pass
def once():
    t = time.monotonic()
    port = _server.ensure_server(db=db, settings=None, data_dir=data_dir, handlers=handlers,
                                 port_base=base, port_span=3)
    meta = {r["key"]: r["value"] for r in db.query("SELECT key, value FROM meta")}
    return {"port": port, "owner": _server.local_server(data_dir) is not None,
            "instance": meta.get("ext_instance"), "pid": os.getpid(),
            "ms": round((time.monotonic() - t) * 1000, 1)}
print(json.dumps(once()), flush=True)
for line in sys.stdin:
    if line.strip() == "ensure":
        print(json.dumps(once()), flush=True)
    else:
        break
"""


def _spawn(data_dir: Path, base: int, start_at: float) -> subprocess.Popen:
    return subprocess.Popen(
        [
            sys.executable,
            "-c",
            CHILD,
            str(PLUGIN_SRC / "_bootstrap.py"),
            str(data_dir),
            str(base),
            str(start_at),
        ],
        stdin=subprocess.PIPE,
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        text=True,
    )


def _read(p: subprocess.Popen) -> dict:
    line = p.stdout.readline()
    if not line:
        raise AssertionError(f"child died: {p.stderr.read()[-800:]}")
    return json.loads(line)


@pytest.mark.parametrize("run", range(3))
def test_two_processes_race_one_owner_and_survivor_takes_over(tmp_path, run):
    data_dir = tmp_path / "home" / "plugin-data" / PLUGIN_ID
    data_dir.mkdir(parents=True)
    core_db.build(path=str(data_dir / "tube.db")).close()  # schema ready before the race
    base = _free_port_block()
    start_at = time.time() + 1.5
    procs = [_spawn(data_dir, base, start_at), _spawn(data_dir, base, start_at)]
    try:
        res = [_read(p) for p in procs]
        assert [r["port"] for r in res] == [base, base], res
        assert sorted(r["owner"] for r in res) == [False, True], res
        assert res[0]["instance"] == res[1]["instance"], res
        owner_i = 0 if res[0]["owner"] else 1
        owner, survivor = procs[owner_i], procs[1 - owner_i]
        assert req(base, "GET", "/health")[2]["data"]["instance"] == res[owner_i]["instance"]
        # owner dies (SIGKILL): the kernel frees flock and port; the next ensure takes the SAME port
        os.kill(owner.pid, signal.SIGKILL)
        owner.wait(5)
        survivor.stdin.write("ensure\n")
        survivor.stdin.flush()
        after = _read(survivor)
        assert after["port"] == base and after["owner"] is True, after
        assert after["instance"] != res[owner_i]["instance"]
        health = req(base, "GET", "/health")[2]["data"]
        assert health["instance"] == after["instance"]
    finally:
        for p in procs:
            if p.poll() is None:
                p.stdin.close()
                try:
                    p.wait(5)
                except subprocess.TimeoutExpired:
                    p.kill()


def test_dead_owner_in_meta_this_process_takes_over(tmp_path, devices, ext_ops, rec):
    data_dir = tmp_path / "home" / "plugin-data" / PLUGIN_ID
    data_dir.mkdir(parents=True)
    db = core_db.build(path=str(data_dir / "tube.db"))
    base = _free_port_block()
    child = _spawn(data_dir, base, time.time())
    try:
        first = _read(child)
        assert first["owner"] is True and first["port"] == base
        os.kill(child.pid, signal.SIGKILL)
        child.wait(5)
        port = _server.ensure_server(
            db=db,
            settings=FakeSettings(),
            data_dir=data_dir,
            handlers=stub_handlers(devices, ext_ops, rec),
            port_base=base,
            port_span=SPAN,
        )
        assert port == base
        assert _meta(db)["ext_owner_pid"] == str(os.getpid())
    finally:
        if child.poll() is None:
            child.kill()
        _server.stop_local(data_dir)
        db.close()


CHILD_BIND = r"""
import importlib.util, dataclasses, json, os, sys
spec = importlib.util.spec_from_file_location("_tube_boot_child", sys.argv[1])
m = importlib.util.module_from_spec(spec); spec.loader.exec_module(m); m.ensure()
from tube_pkg.core import db as core_db
from tube_pkg.ext import _mount, _server
data_dir, base = sys.argv[2], int(sys.argv[3])
_server.GUARD_INTERVAL_S = 3600.0
db = core_db.build(path=os.path.join(data_dir, "tube.db"))
ok = lambda d, b, q: {"ok": True, "data": {}}
fields = {f.name: ok for f in dataclasses.fields(_mount.ExtHandlers)}
fields["authenticate"] = lambda a, o: None
handlers = _mount.ExtHandlers(**fields)
port = _server.ensure_server(db=db, settings=None, data_dir=data_dir, handlers=handlers,
                             port_base=base, port_span=3)
print(json.dumps({"port": port, "host": _server.local_server(data_dir).host}), flush=True)
for line in sys.stdin:
    if line.strip() != "fast":
        break
    _server.GUARD_INTERVAL_S = 0.1
    print(json.dumps({"fast": True}), flush=True)
"""


def test_owner_in_another_process_moves_to_the_new_bind(wired_ext, tdb, data_dir, base):
    """PR-20: the owner (another process) sees the stored choice differ from its own bind, stops,
    and the next ensure starts the server on the new bind. Until then `/network` says pending."""
    child = subprocess.Popen(
        [sys.executable, "-c", CHILD_BIND, str(PLUGIN_SRC / "_bootstrap.py"), str(data_dir)]
        + [str(base)],
        stdin=subprocess.PIPE,
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        text=True,
    )
    try:
        assert _read(child) == {"port": base, "host": "127.0.0.1"}
        env = wired_ext.set_ext_network("local_network")
        assert (env["bind"], env["listening"], env["pending"]) == (
            "local_network",
            "loopback",
            True,
        )
        assert _server.local_server(data_dir) is None, "the owner is the other process"
        child.stdin.write("fast\n")
        child.stdin.flush()
        assert _read(child) == {"fast": True}
        assert _wait(lambda: _server._meta_get(tdb).get(_server.META_INSTANCE) is None)
        assert wired_ext.ensure_ext_server(role="host") == base
        srv = _server.local_server(data_dir)
        assert srv is not None and srv.host == "0.0.0.0"
        env = wired_ext.ext_network()
        assert (env["listening"], env["pending"]) == ("local_network", False)
    finally:
        if child.poll() is None:
            child.stdin.close()
            try:
                child.wait(5)
            except subprocess.TimeoutExpired:
                child.kill()


# ==================== transport security


def test_foreign_host_header_is_refused(running):
    for host in (f"evil.example:{running}", "127.0.0.1", "localhost:1", "", f"[::1]:{running}"):
        status, hdrs, payload = req(running, "GET", "/health", host=host, headers={"Origin": EXT})
        assert status == 403, host
        assert payload["error"]["code"] == "host_forbidden"
        assert "access-control-allow-origin" not in hdrs
    assert req(running, "GET", "/health", host=f"localhost:{running}")[0] == 200


def test_foreign_host_header_is_refused_on_the_wide_bind(
    monkeypatch, tdb, data_dir, devices, ext_ops, rec, base
):
    """R3 lock on the local network: the machine's name and a public address are refused as
    ``Host``; loopback and the served private address are answered."""
    nics = [_nic("192.168.1.20"), _nic("203.0.113.4")]
    monkeypatch.setattr(netaddresses, "in_wsl", lambda: False)
    monkeypatch.setattr(netaddresses, "_interfaces", lambda: list(nics))
    monkeypatch.setattr(socket, "gethostname", lambda: "Pedros-Mac.local")
    port = _ensure(tdb, data_dir, devices, ext_ops, rec, base, host=_server.LISTEN_ANY)
    srv = _server.local_server(data_dir)
    assert srv is not None and srv.address[0] == "0.0.0.0"
    for host in (f"pedros-mac.local:{port}", f"203.0.113.4:{port}", f"192.168.9.9:{port}"):
        status, hdrs, payload = req(port, "GET", "/health", host=host, headers={"Origin": EXT})
        assert status == 403, host
        assert payload["error"]["code"] == "host_forbidden"
        assert "access-control-allow-origin" not in hdrs
    for host in (f"192.168.1.20:{port}", f"127.0.0.1:{port}"):
        assert req(port, "GET", "/health", host=host, headers={"Origin": EXT})[0] == 200, host


# ==================== local network admission (bind any)


def _lan(monkeypatch, tdb, data_dir, ifaces) -> _server.ExtServer:
    """An ``ExtServer`` on the wide bind (nothing is bound) over the interfaces *ifaces*."""
    monkeypatch.setattr(netaddresses, "in_wsl", lambda: False)
    monkeypatch.setattr(netaddresses, "_interfaces", lambda: list(ifaces))
    return _server.ExtServer(
        db=tdb, data_dir=data_dir, role="test", lock_fd=None, host=_server.LISTEN_ANY
    )


def _nic(address: str, prefix: int = 24, flags: int = netaddresses.IFF_UP):
    return netaddresses.Interface("en0", address, prefix, flags)


def test_peers_outside_the_local_network_are_refused(monkeypatch, tdb, data_dir):
    p2p = netaddresses.IFF_UP | netaddresses.IFF_POINTOPOINT
    srv = _lan(monkeypatch, tdb, data_dir, [_nic("192.168.1.20"), _nic("10.8.0.5", 8, p2p)])
    httpd = type("H", (), {"ext": srv})()
    verify = functools.partial(_server._HTTPServer.verify_request, httpd, None)
    assert verify(("8.8.8.8", 50000)) is False
    assert verify(("192.168.2.5", 50000)) is False  # private, another subnet
    assert verify(("10.8.0.9", 50000)) is False  # behind a point-to-point interface
    assert verify(("192.168.1.77", 50000)) is True
    assert verify(("127.0.0.1", 50000)) is True


def test_host_allowlist_is_loopback_and_served_addresses_refreshed_after_ttl(
    monkeypatch, tdb, data_dir
):
    clock = [1000.0]
    monkeypatch.setattr(_server, "_now", lambda: clock[0])
    monkeypatch.setattr(socket, "gethostname", lambda: "Pedros-Mac.local")
    nics = [_nic("192.168.1.20"), _nic("203.0.113.4")]
    srv = _lan(monkeypatch, tdb, data_dir, nics)
    port = 47615
    assert srv._host_allowlist(port) == {
        f"127.0.0.1:{port}",
        f"localhost:{port}",
        f"192.168.1.20:{port}",
    }
    nics[:] = [_nic("192.168.5.9")]  # the computer moved to another network
    clock[0] += _server.HOSTS_TTL_S - 1
    assert f"192.168.5.9:{port}" not in srv._host_allowlist(port)
    assert not srv.admits("192.168.5.40")
    clock[0] += 2
    assert f"192.168.5.9:{port}" in srv._host_allowlist(port)
    assert f"192.168.1.20:{port}" not in srv._host_allowlist(port)
    assert srv.admits("192.168.5.40")
    assert _server.HOSTS_TTL_S == 30


def test_loopback_server_admits_only_loopback_and_reads_no_interface(monkeypatch, tdb, data_dir):
    def boom():
        raise AssertionError("a loopback server never reads the interfaces")

    monkeypatch.setattr(netaddresses, "_interfaces", boom)
    srv = _server.ExtServer(db=tdb, data_dir=data_dir, role="test", lock_fd=None)
    assert srv.admits("127.0.0.1") and not srv.admits("192.168.1.77")
    assert srv._host_allowlist(1) == {"127.0.0.1:1", "localhost:1"}


RELAY_ADDED = (
    ("Forwarded", "for=192.0.2.7;host=elsewhere.example"),
    ("Via", "1.1 elsewhere.example"),
    ("X-Real-IP", "192.0.2.7"),
    ("X-Forwarded-For", "192.0.2.7"),
    ("X-Forwarded-Host", "elsewhere.example"),
    ("X-Forwarded-Proto", "https"),
    ("x-forwarded-anything", "1"),
)
"""Headers a program that relays a request adds; the browser and the extension never send them."""


@pytest.mark.parametrize(("name", "value"), RELAY_ADDED, ids=[n for n, _ in RELAY_ADDED])
@pytest.mark.parametrize(("path", "auth"), [("/health", False), ("/ext/state", True)])
def test_relayed_request_is_refused_like_a_foreign_host(running, rec, name, value, path, auth):
    # a request relayed by another program shows the right Host and an extension Origin; the
    # header it adds still refuses it, before any route, and a valid token does not rescue it
    headers = {"Origin": EXT, name: value, **(bearer() if auth else {})}
    status, hdrs, payload = req(running, "GET", path, headers=headers)
    assert status == 403, name
    assert payload["error"]["code"] == "host_forbidden"
    assert "access-control-allow-origin" not in hdrs
    assert hdrs.get("connection") == "close"
    assert rec.calls == []
    plain = {"Origin": EXT, **(bearer() if auth else {})}
    assert req(running, "GET", path, headers=plain)[0] == 200


@pytest.mark.parametrize(
    ("method", "path", "auth"),
    [("GET", "/health", False), ("OPTIONS", "/ext/state", False), ("GET", "/ext/state", True)],
)
def test_web_origin_is_refused_without_cors_headers(running, rec, method, path, auth):
    headers = {"Origin": WEB, **(bearer() if auth else {})}
    status, hdrs, payload = req(running, method, path, headers=headers)
    assert status == 403
    assert payload["error"]["code"] == "origin_forbidden"
    assert "access-control-allow-origin" not in hdrs
    assert rec.calls == []


@pytest.mark.parametrize("origin", ["null", "chrome-extension://", "moz-extension://abc"])
def test_other_origins_are_refused(running, origin):
    status, _, payload = req(running, "GET", "/health", headers={"Origin": origin})
    assert status == 403 and payload["error"]["code"] == "origin_forbidden"


def test_preflight_from_extension_origin(running):
    status, hdrs, payload = req(
        running,
        "OPTIONS",
        "/ext/state",
        headers={
            "Origin": EXT,
            "Access-Control-Request-Method": "GET",
            "Access-Control-Request-Headers": "authorization",
            "Access-Control-Request-Private-Network": "true",
            "Access-Control-Request-Local-Network": "true",
        },
    )
    assert status == 204
    assert payload is None
    assert hdrs["access-control-allow-origin"] == EXT
    assert "Origin" in hdrs["vary"]
    assert hdrs["access-control-allow-methods"] == "GET, POST, PATCH, OPTIONS"
    assert hdrs["access-control-allow-headers"] == (
        "Authorization, Content-Type, X-HTBox-Device, X-HTBox-Session, X-HTBox-Counter, "
        "X-HTBox-Auth"
    )
    assert hdrs["access-control-max-age"] == "600"
    assert hdrs["access-control-allow-private-network"] == "true"
    assert hdrs["access-control-allow-local-network"] == "true"


def test_preflight_allows_every_channel_header(running):
    from tube_pkg.ext import channel as channel_mod

    status, hdrs, _ = req(
        running,
        "OPTIONS",
        "/ext/state",
        headers={
            "Origin": EXT,
            "Access-Control-Request-Method": "POST",
            "Access-Control-Request-Headers": "x-htbox-auth",
        },
    )
    assert status == 204
    allowed = {h.strip().lower() for h in hdrs["access-control-allow-headers"].split(",")}
    assert "x-htbox-auth" in allowed
    names = [  # the sealed marker is a response header: exposed, not requested
        v for k, v in vars(channel_mod).items() if k.endswith("_HEADER") and k != "SEALED_HEADER"
    ]
    assert names and all(name.lower() in allowed for name in names), names


def test_responses_expose_the_sealed_header(running):
    _, hdrs, _ = req(running, "GET", "/health", headers={"Origin": EXT})
    assert hdrs["access-control-expose-headers"] == "X-HTBox-Sealed"
    _, plain, _ = req(running, "GET", "/health")
    assert "access-control-expose-headers" not in plain  # no extension Origin, no CORS


def test_mounted_routes_see_the_tcp_peer(running, data_dir):
    srv = _server.local_server(data_dir)
    assert srv is not None
    route, _ = srv.find("GET", "/ext/state")
    seen: list[str] = []
    inner = route.fn

    def spy(request):
        seen.append(request.peer)
        return inner(request)

    route.fn = spy
    assert req(running, "GET", "/ext/state", headers={"Origin": EXT, **bearer()})[0] == 200
    assert seen == ["127.0.0.1"]
    fields = {f.name: f.default for f in dataclasses.fields(_server.Request)}
    assert fields["peer"] == ""  # a Request built elsewhere counts as not loopback


def test_preflight_without_pna_request_has_no_pna_header(running):
    status, hdrs, _ = req(running, "OPTIONS", "/pair/complete", headers={"Origin": EXT})
    assert status == 204
    assert "access-control-allow-private-network" not in hdrs


def test_responses_with_extension_origin_carry_cors(running):
    status, hdrs, _ = req(running, "GET", "/ext/state", headers={"Origin": EXT, **bearer()})
    assert status == 200
    assert hdrs["access-control-allow-origin"] == EXT
    assert "Origin" in hdrs["vary"]
    status, hdrs, _ = req(running, "GET", "/ext/state", headers={"Origin": EXT})
    assert status == 401
    assert hdrs["access-control-allow-origin"] == EXT  # the error is readable by the extension


def test_missing_origin_is_accepted_but_token_still_required(running):
    assert req(running, "GET", "/health")[0] == 200
    assert req(running, "GET", "/ext/state")[0] == 401
    status, hdrs, _ = req(running, "GET", "/ext/state", headers=bearer())
    assert status == 200
    assert "access-control-allow-origin" not in hdrs


@pytest.mark.parametrize(
    "authorization",
    [None, "Basic dXNlcjpwYXNz", "Bearer", "Bearer ", "Bearer wrong-token", "tok-dev-1"],
)
def test_401_without_or_wrong_token(gen, running, rec, authorization):
    headers = {} if authorization is None else {"Authorization": authorization}
    status, hdrs, payload = req(running, "GET", "/ext/state", headers=headers)
    assert status == 401
    assert hdrs["www-authenticate"].startswith("Bearer")
    assert payload["error"]["code"] == "unauthorized"
    _validate_envelope(gen, None, payload)
    assert rec.calls == []


def test_revoked_token_is_401(running, devices, rec):
    devices.revoke("dev-1")
    status, hdrs, payload = req(running, "POST", "/ext/unpair", headers=bearer(), body={})
    assert status == 401 and payload["error"]["code"] == "unauthorized"
    assert rec.calls == []


def test_token_is_pinned_to_pairing_origin(running, devices, rec):
    devices.devices["dev-1"] = dataclasses.replace(devices.devices["dev-1"], origin=EXT)
    status, hdrs, payload = req(
        running, "GET", "/ext/state", headers={"Origin": EXT_OTHER, **bearer()}
    )
    assert status == 403 and payload["error"]["code"] == "origin_mismatch"
    assert rec.calls == []
    assert req(running, "GET", "/ext/state", headers={"Origin": EXT, **bearer()})[0] == 200
    # a service worker GET sends no Origin: the token still counts
    assert req(running, "GET", "/ext/state", headers=bearer())[0] == 200


def test_mount_checks_origin_even_if_authenticator_does_not(
    tdb, data_dir, devices, ext_ops, rec, base
):
    pinned = T.Device(id="dev-9", name="x", created_at=1, origin=EXT)
    handlers = stub_handlers(devices, ext_ops, rec, authenticate=lambda a, o: pinned)
    port = _server.ensure_server(
        db=tdb,
        settings=FakeSettings(),
        data_dir=data_dir,
        handlers=handlers,
        port_base=base,
        port_span=SPAN,
    )
    status, _, payload = req(port, "GET", "/ext/state", headers={"Origin": EXT_OTHER, **bearer()})
    assert status == 403 and payload["error"]["code"] == "origin_mismatch"


def test_authenticator_crash_is_500_internal(tdb, data_dir, devices, ext_ops, rec, base):
    def boom(a, o):
        raise RuntimeError("secret " + "/Us" + "ers/x")  # assembled path (public scanner)

    port = _server.ensure_server(
        db=tdb,
        settings=FakeSettings(),
        data_dir=data_dir,
        handlers=stub_handlers(devices, ext_ops, rec, authenticate=boom),
        port_base=base,
        port_span=SPAN,
    )
    status, _, payload = req(port, "GET", "/ext/state", headers=bearer())
    assert status == 500 and payload["error"]["code"] == "internal"
    assert "secret" not in json.dumps(payload)


# ==================== disabled plugin guard (lifecycle, never config.yaml: plan A9)

_CONFIG_READS: list[str] | None = None


def _audit(event: str, args: tuple[Any, ...]) -> None:
    reads = _CONFIG_READS
    if reads is None or event != "open" or len(args) < 3:
        return
    path, mode, flags = args[0], args[1], args[2]
    if not isinstance(path, (str, bytes, os.PathLike)):
        return
    if not os.fsdecode(path).endswith("config.yaml"):
        return
    if isinstance(mode, str):
        reading = not any(c in mode for c in "wax+")
    else:
        reading = not (int(flags or 0) & (os.O_WRONLY | os.O_RDWR))
    if reading:  # the test's own writes are not reads by the plugin
        reads.append(os.fsdecode(path))


sys.addaudithook(_audit)  # permanent hook, active only while ``_CONFIG_READS`` is a list


@pytest.fixture
def config_reads() -> Iterator[list[str]]:
    """Every ``open`` of a ``config.yaml`` (builtins, ``io``, ``os``, ``Path``) during the test."""
    global _CONFIG_READS
    _CONFIG_READS = []
    try:
        yield _CONFIG_READS
    finally:
        _CONFIG_READS = None


def _write_config(home: Path, enabled: list[str], disabled: list[str] | None = None) -> None:
    cfg = {"plugins": {"enabled": enabled, "disabled": disabled or []}}
    (home / "config.yaml").write_text(yaml.safe_dump(cfg), encoding="utf-8")


def _start(tdb, data_dir, devices, ext_ops, rec, base) -> int | None:
    return _server.ensure_server(
        db=tdb,
        settings=FakeSettings(),
        data_dir=data_dir,
        handlers=stub_handlers(devices, ext_ops, rec),
        port_base=base,
        port_span=SPAN,
    )


def test_ext_server_stops_on_disable(
    home, tdb, data_dir, devices, ext_ops, rec, base, monkeypatch, config_reads
):
    """Disabling = Hermes unloads the plugin and runs its ``on_unload`` callback
    (``wiring.shutdown(home)``): the server stops, does not start again until the plugin is
    registered again, and nothing ever reads the profile's ``config.yaml``."""
    from tube_pkg import wiring

    monkeypatch.setattr(_server, "GUARD_INTERVAL_S", 0.05)
    _write_config(home, ["other"], [PLUGIN_ID])  # what core's config says is not the guard
    port = _start(tdb, data_dir, devices, ext_ops, rec, base)
    assert port is not None
    assert req(port, "GET", "/ext/state", headers=bearer())[0] == 200
    time.sleep(0.3)  # several guard ticks
    assert req(port, "GET", "/ext/state", headers=bearer())[0] == 200
    wiring.shutdown(home)  # the on_unload callback of this profile
    assert _wait(lambda: _refused(port))
    assert _server.local_server(data_dir) is None
    assert _start(tdb, data_dir, devices, ext_ops, rec, base) is None
    _server.mark_loaded(data_dir)  # register(ctx) of this profile again
    assert _start(tdb, data_dir, devices, ext_ops, rec, base) is not None
    assert config_reads == []


def test_disabled_plugin_answers_503_and_stops(
    home, tdb, data_dir, devices, ext_ops, rec, base, monkeypatch, config_reads
):
    """The server belongs to another process (the plugin host): the gateway's ``on_unload``
    leaves the marker, and the owner's guard answers 503 and shuts down."""
    monkeypatch.setattr(_server, "GUARD_INTERVAL_S", 0.05)
    port = _start(tdb, data_dir, devices, ext_ops, rec, base)
    assert req(port, "GET", "/ext/state", headers=bearer())[0] == 200
    _server.mark_unloaded(data_dir)  # written by the other process: no local stop
    seen: list[tuple[int, object]] = []

    def _disabled_or_gone() -> bool:
        # under load the guard may answer 503 or have already stopped the server: both are fine
        if _refused(port):
            return True
        try:
            status, _, payload = req(port, "GET", "/ext/state", headers=bearer())
        except (OSError, http.client.HTTPException):  # server stopped mid-request
            return True
        seen.append((status, payload))
        return status == 503

    assert _wait(_disabled_or_gone)
    for status, payload in seen:
        assert status in (200, 503)
        if status == 503:
            assert payload["error"]["code"] == "plugin_disabled"
    assert _wait(lambda: _refused(port))
    assert _wait(lambda: _server.local_server(data_dir) is None)
    # `stop()` clears the meta after joining the thread it stops, so the marker can still be there a
    # moment after `local_server()` answered `None`; the test wants it gone, not gone by then.
    assert _wait(lambda: T.META_EXT_PORT not in _meta(tdb))
    assert config_reads == []


def test_disabled_plugin_stops_without_any_request(
    home, tdb, data_dir, devices, ext_ops, rec, base, monkeypatch
):
    monkeypatch.setattr(_server, "GUARD_INTERVAL_S", 0.05)
    port = _start(tdb, data_dir, devices, ext_ops, rec, base)
    _server.mark_unloaded(data_dir)
    assert _wait(lambda: _server.local_server(data_dir) is None, timeout=5)
    assert _wait(lambda: _refused(port))


def test_already_unloaded_plugin_does_not_start(home, tdb, data_dir, devices, ext_ops, rec, base):
    _server.mark_unloaded(data_dir)
    assert _server.is_unloaded(data_dir) is True
    assert _start(tdb, data_dir, devices, ext_ops, rec, base) is None
    assert _refused(base)
    assert _server.try_lock_free(data_dir) is True


def test_core_config_does_not_drive_the_guard(running, home, monkeypatch, config_reads):
    monkeypatch.setattr(_server, "GUARD_INTERVAL_S", 0.0)
    assert req(running, "GET", "/health")[0] == 200
    (home / "config.yaml").write_text("plugins: [unterminated", encoding="utf-8")
    assert req(running, "GET", "/health")[0] == 200
    _write_config(home, [], [PLUGIN_ID])
    assert req(running, "GET", "/health")[0] == 200
    assert config_reads == []


def test_register_clears_the_unloaded_marker(tmp_path):
    from tube_pkg import wiring

    ddir = wiring.data_dir()
    _server.mark_unloaded(ddir)
    assert _server.is_unloaded(ddir) is True
    wiring.bind_ctx(object())
    try:
        assert _server.is_unloaded(ddir) is False
    finally:
        wiring.shutdown()
        _server.mark_loaded(ddir)


# ==================== mounter


def test_routes_match_contract(gen, contract):
    ops = {
        (op.method, op.path): op.raw.get("x-handler")
        for op in gen.iter_operations(contract)
        if op.transport == "ext" and op.path != "/health"
    }
    mounted = {(r.method, r.path): r.handler for r in _mount.ROUTES}
    assert mounted == ops
    auth = {
        (op.method, op.path): bool(op.raw.get("security"))
        for op in gen.iter_operations(contract)
        if op.transport == "ext" and op.path != "/health"
    }
    assert {(r.method, r.path): r.auth for r in _mount.ROUTES} == auth
    names = {f.name for f in dataclasses.fields(_mount.ExtHandlers)} - {"authenticate"}
    assert names == {r.handler for r in _mount.ROUTES}


def _sample_path(path: str) -> str:
    return path.replace("{id}", "q%201")


def test_every_route_answers_through_the_mount(gen, running, ext_ops, rec):
    for name, op in ext_ops.items():
        path = _sample_path(op.path)
        headers = {"Origin": EXT}
        if op.raw.get("security"):
            headers.update(bearer())
        body = op.example_body if op.method != "GET" else None
        if op.method != "GET" and body is None:
            body = {}
        status, _, payload = req(running, op.method, path, headers=headers, body=body)
        _validate_envelope(gen, op, payload)
        if op.example_data is None:
            assert status == 409 and payload["error"]["code"] == "conflict", name
        else:
            assert status == 200, (name, payload)
            assert payload == {"ok": True, "data": op.example_data}
        called = [c for c in rec.calls if c[0] == name]
        assert len(called) == 1, name
        _, device, got_body, query = called[0]
        if op.raw.get("security"):
            assert isinstance(device, T.Device) and device.id == "dev-1"
        else:
            assert device is None
        if op.method == "GET":
            assert got_body is None
        else:
            assert got_body == body
        if "{id}" in op.path:
            assert query["id"] == "q 1"


def test_query_and_path_params_reach_handler(running, rec):
    status, _, _ = req(
        running,
        "GET",
        "/ext/feed?tab=all-new&limit=5&limit=7&cursor=&x=%C3%A9",
        headers=bearer(),
    )
    assert status == 200
    _, _, body, query = rec.calls[-1]
    assert body is None
    assert query == {"tab": "all-new", "limit": "7", "cursor": "", "x": "é"}
    req(running, "POST", "/ext/queue/q_7/result?id=evil", headers=bearer(), body={"status": "done"})
    assert rec.calls[-1][3]["id"] == "q_7"  # path wins over the query


def test_pair_complete_requires_origin_and_passes_it(running, rec):
    status, _, payload = req(
        running, "POST", "/pair/complete", body={"code": "123456", "name": "c"}
    )
    assert status == 403 and payload["error"]["code"] == "origin_required"
    assert rec.calls == []
    status, _, payload = req(
        running,
        "POST",
        f"/pair/complete?{_mount.ORIGIN_QUERY_KEY}=forged",
        headers={"Origin": EXT},
        body={"code": "123456", "name": "c"},
    )
    assert status == 200
    name, device, body, query = rec.calls[-1]
    assert name == "pair_complete" and device is None
    assert query[_mount.ORIGIN_QUERY_KEY] == EXT


def test_reserved_origin_key_is_stripped_elsewhere(running, rec):
    req(running, "GET", f"/ext/feed?{_mount.ORIGIN_QUERY_KEY}=forged&tab=t", headers=bearer())
    assert _mount.ORIGIN_QUERY_KEY not in rec.calls[-1][3]


@pytest.mark.parametrize(
    ("exc", "status", "code"),
    [
        (T.NotFound("no channel"), 404, "not_found"),
        (T.Conflict("expired"), 409, "conflict"),
        (T.ValidationError("field", field="signal"), 422, "invalid"),
        (T.Unauthorized("x"), 401, "unauthorized"),
        (T.PairingFailed("invalid_code"), 400, "invalid_code"),
        (T.PairingFailed("locked"), 400, "locked"),
        (T.UndoRefused("already_executed"), 409, "undo_refused"),
        (T.OperationTimeout("slow"), 504, "timeout"),
        (ValueError("bug with " + "/Us" + "ers/secret"), 500, "internal"),
    ],
)
def test_handler_errors_become_contract_status(
    gen, tdb, data_dir, devices, ext_ops, rec, base, exc, status, code
):
    def raiser(device, body, query):
        raise exc

    port = _server.ensure_server(
        db=tdb,
        settings=FakeSettings(),
        data_dir=data_dir,
        handlers=stub_handlers(devices, ext_ops, rec, get_state=raiser, pair_complete=raiser),
        port_base=base,
        port_span=SPAN,
    )
    path, method, headers, body = "/ext/state", "GET", bearer(), None
    if isinstance(exc, T.PairingFailed):
        path, method, headers, body = "/pair/complete", "POST", {"Origin": EXT}, {"code": "1"}
    got_status, hdrs, payload = req(port, method, path, headers=headers, body=body)
    assert got_status == status
    assert payload["ok"] is False and payload["error"]["code"] == code
    _validate_envelope(gen, None, payload)
    if code == "undo_refused":
        assert payload["error"]["reason"] == "already_executed"
    if code == "invalid":
        assert payload["error"]["details"] == {"field": "signal"}
    if code == "internal":
        assert "secret" not in json.dumps(payload)
    if code == "unauthorized":
        assert hdrs["www-authenticate"].startswith("Bearer")


def test_handler_returning_error_envelope_gets_its_status(
    gen, tdb, data_dir, devices, ext_ops, rec, base
):
    def h(device, body, query):
        return {"ok": False, "error": {"code": "not_found", "message": "x"}}

    def bad(device, body, query):
        return ["not", "an", "envelope"]

    port = _server.ensure_server(
        db=tdb,
        settings=FakeSettings(),
        data_dir=data_dir,
        handlers=stub_handlers(devices, ext_ops, rec, get_state=h, get_queue=bad),
        port_base=base,
        port_span=SPAN,
    )
    status, _, payload = req(port, "GET", "/ext/state", headers=bearer())
    assert status == 404 and payload["error"]["code"] == "not_found"
    status, _, payload = req(port, "GET", "/ext/queue", headers=bearer())
    assert status == 500 and payload["error"]["code"] == "internal"


def test_dataclass_results_are_serialized(tdb, data_dir, devices, ext_ops, rec, base):
    dev = T.Device(id="dev-1", name="n", created_at=5)

    def h(device, body, query):
        return {"ok": True, "data": T.PairedDevice(device=dev, token="t")}

    port = _server.ensure_server(
        db=tdb,
        settings=FakeSettings(),
        data_dir=data_dir,
        handlers=stub_handlers(devices, ext_ops, rec, pair_complete=h),
        port_base=base,
        port_span=SPAN,
    )
    status, _, payload = req(
        port, "POST", "/pair/complete", headers={"Origin": EXT}, body={"code": "1", "name": "n"}
    )
    assert status == 200
    assert payload["data"]["device"]["id"] == "dev-1" and payload["data"]["token"] == "t"


@pytest.mark.parametrize("raw", [b"{not json", b"[1, 2]", b'"x"', b"\xff\xfe"])
def test_invalid_json_body_is_422(running, rec, raw):
    status, _, payload = req(running, "POST", "/ext/sync/watch", headers=bearer(), raw=raw)
    assert status == 422 and payload["error"]["code"] == "invalid"
    assert rec.calls == []


def test_empty_post_body_is_empty_object(running, rec):
    status, _, _ = req(running, "POST", "/ext/unpair", headers=bearer(), raw=b"")
    assert status == 200
    assert rec.calls[-1][2] == {}


def test_body_limit(running, rec, monkeypatch):
    monkeypatch.setattr(_server, "MAX_BODY_BYTES", 64)
    status, hdrs, payload = req(
        running, "POST", "/ext/sync/watch", headers=bearer(), body={"events": ["x" * 100]}
    )
    assert status == 422 and payload["error"]["code"] == "invalid"
    assert rec.calls == []
    assert hdrs.get("connection", "").lower() == "close"


def test_body_limit_default_fits_full_subscription_list():
    # 5000 channels in one request (SubscriptionBatchBody.maxItems) and search ytInitialData
    assert _server.MAX_BODY_BYTES >= 8 * 1024 * 1024


# R3SYS (plan B11, U05-F1): route and Bearer from the headers, BEFORE any byte of the body


def _headers_only(port: int, method: str, path: str, headers: dict[str, str]) -> bytes:
    """Send only the request head (the body never comes) and return what the server answers
    within 2 s (``b""`` when it answers nothing in that time)."""
    lines = [f"{method} {path} HTTP/1.1", f"Host: 127.0.0.1:{port}"]
    lines += [f"{k}: {v}" for k, v in headers.items()]
    s = socket.create_connection(("127.0.0.1", port), timeout=2)
    try:
        s.sendall(("\r\n".join(lines) + "\r\n\r\n").encode())
        got = b""
        deadline = time.monotonic() + 2
        while b"\r\n\r\n" not in got and time.monotonic() < deadline:
            try:
                chunk = s.recv(65536)
            except (TimeoutError, OSError):
                break
            if not chunk:
                break
            got += chunk
        return got
    finally:
        s.close()


@pytest.fixture
def body_reads(monkeypatch) -> list[int]:
    """Bytes of body the server read, per call of ``_Handler._read_body``."""
    reads: list[int] = []
    real = _server._Handler._read_body

    def spy(self, *args, **kwargs):
        out = real(self, *args, **kwargs)
        reads.append(len(out[0]))
        return out

    monkeypatch.setattr(_server._Handler, "_read_body", spy)
    return reads


BIG = str(16 * 1024 * 1024)


def test_bad_token_rejected_before_body(running, rec, body_reads):
    started = time.monotonic()
    for auth in ({"Authorization": "Bearer wrong"}, {}):
        got = _headers_only(
            running,
            "POST",
            "/ext/sync/subscriptions",
            {**auth, "Content-Type": "application/json", "Content-Length": BIG},
        )
        assert got.startswith(b"HTTP/1.1 401"), got[:80]
        assert b"connection: close" in got.lower()
    # an unknown route and a pairing body over its own limit: refused from the head as well
    got = _headers_only(running, "POST", "/nope", {"Content-Length": BIG})
    assert got.startswith(b"HTTP/1.1 404"), got[:80]
    got = _headers_only(running, "POST", "/pair/complete", {"Origin": EXT, "Content-Length": BIG})
    assert got.startswith(b"HTTP/1.1 422"), got[:80]
    assert time.monotonic() - started < 4
    assert sum(body_reads) == 0
    assert rec.calls == []


def test_body_limit_is_per_route(running, rec):
    """Pairing takes a few hundred bytes (16 KiB cap), the default route 1 MiB, and only the two
    batch routes (the subscription list, a search page) the full ``MAX_BODY_BYTES``."""
    limits = {(r.method, r.path): r.max_body for r in _mount.ROUTES}
    assert limits[("POST", "/pair/complete")] == limits[("POST", "/pair/invite")] == 16 * 1024
    assert limits[("POST", "/ext/sync/watch")] == _server.DEFAULT_BODY_BYTES == 1024 * 1024
    big = {k for k, v in limits.items() if v is None}
    assert big == {("POST", "/ext/sync/subscriptions"), ("POST", "/ext/search-jobs/{id}/result")}
    raw = json.dumps({"events": [{"video_id": "x" * (2 * 1024 * 1024)}]}).encode()
    status, hdrs, payload = req(running, "POST", "/ext/sync/watch", headers=bearer(), raw=raw)
    assert status == 422 and payload["error"]["details"]["max_bytes"] == 1024 * 1024
    assert rec.calls == []
    status, _, _ = req(running, "POST", "/ext/sync/subscriptions", headers=bearer(), raw=raw)
    assert status == 200


def test_connection_cap(tdb, data_dir, devices, ext_ops, rec, base, monkeypatch):
    monkeypatch.setattr(_server, "MAX_CONNECTIONS", 2, raising=False)
    port = _start(tdb, data_dir, devices, ext_ops, rec, base)
    held = [socket.create_connection(("127.0.0.1", port), timeout=2) for _ in range(2)]
    try:
        time.sleep(0.3)  # both accepted: each holds a handler, waiting for its request line
        third = socket.create_connection(("127.0.0.1", port), timeout=2)
        try:
            got = third.recv(65536)
        except TimeoutError:
            got = b""
        finally:
            third.close()
        assert got.startswith(b"HTTP/1.1 503"), got[:80]
        assert b'"ext_endpoint_down"' in got
        held.pop().close()  # one slot frees when its handler ends
        assert _wait(lambda: _ok_health(port), timeout=5)
    finally:
        for s in held:
            s.close()


def test_busy_refusal_never_waits_on_a_client_that_does_not_read():
    """V01-F9: past the cap the 503 is written by the accept loop itself. A client that never
    reads (its window full) must not stall ``accept``: one non-blocking send, then close."""
    a, b = socket.socketpair()
    try:
        a.setblocking(False)
        with contextlib.suppress(BlockingIOError, InterruptedError):
            while True:
                a.send(b"x" * 65536)  # fill every buffer between the two ends
        server = _server._HTTPServer.__new__(_server._HTTPServer)
        started = time.monotonic()
        server._refuse_busy(a)
        assert time.monotonic() - started < 0.2
        assert a.fileno() == -1, "the refused connection is closed"
    finally:
        a.close()
        b.close()


def _ok_health(port: int) -> bool:
    try:
        return req(port, "GET", "/health")[0] == 200
    except (OSError, http.client.HTTPException):
        return False


@pytest.mark.parametrize(
    ("method", "path"),
    [
        ("GET", "/nope"),
        ("GET", "/ext"),
        ("GET", "/ext/sync/watch"),  # route exists only as POST
        ("POST", "/ext/state"),
        ("DELETE", "/ext/state"),
        ("PUT", "/health"),
        ("GET", "/ext/queue/a/b/result"),
        ("GET", "/api/plugins/x/ext/state"),
    ],
)
def test_unknown_routes_are_404(gen, running, rec, method, path):
    status, _, payload = req(running, method, path, headers=bearer())
    assert status == 404 and payload["error"]["code"] == "not_found"
    _validate_envelope(gen, None, payload)
    assert rec.calls == []


def test_keep_alive_two_requests_on_one_connection(running):
    conn = http.client.HTTPConnection("127.0.0.1", running, timeout=5)
    for _ in range(2):
        conn.request("POST", "/ext/sync/watch", body=b"{}", headers=bearer())
        r = conn.getresponse()
        assert r.status == 200
        json.loads(r.read())
    conn.close()


def test_bearer_authenticator_unit(devices):
    auth = _mount.bearer_authenticator(devices)
    assert auth("Bearer tok-dev-1", None).id == "dev-1"
    assert auth("bearer   tok-dev-1  ", EXT).id == "dev-1"
    for bad in (None, "", "Basic x", "Bearer", "Bearer nope", "tok-dev-1"):
        with pytest.raises(T.Unauthorized):
            auth(bad, None)
    devices.devices["dev-1"] = dataclasses.replace(devices.devices["dev-1"], origin=EXT)
    with pytest.raises(T.TubeError) as ei:
        auth("Bearer tok-dev-1", EXT_OTHER)
    assert ei.value.code == "origin_mismatch"
    assert auth("Bearer tok-dev-1", EXT).id == "dev-1"


def test_error_envelope_helper_unit():
    status, env, headers = _mount.error_response(T.PairingFailed("expired"))
    assert status == 400 and env["error"]["code"] == "expired"
    assert "reason" not in (env["error"].get("details") or {})
    status, env, headers = _mount.error_response(T.Unauthorized())
    assert status == 401 and ("WWW-Authenticate", f'Bearer realm="{PLUGIN_ID}"') in headers

    class Weird(T.TubeError):
        code = "not_in_contract"

    status, env, _ = _mount.error_response(Weird("x"))
    assert status == 500 and env["error"]["code"] == "internal"


def test_handlers_never_see_process_state():
    """Contract §9: the mount reads neither os.environ nor get_hermes_home()."""
    import ast

    for name in ("_mount.py", "_server.py"):
        tree = ast.parse((PLUGIN_SRC / "ext" / name).read_text(encoding="utf-8"))
        for fn in ast.walk(tree):
            if not isinstance(fn, ast.FunctionDef | ast.Module):
                continue
            for node in ast.walk(fn):
                if isinstance(node, ast.Name | ast.Attribute):
                    ident = node.id if isinstance(node, ast.Name) else node.attr
                    assert ident != "get_hermes_home", name
                    # R3SYS (plan C6, U05-F8): no process sniffing at all, not even for the role
                    assert ident not in ("environ", "getenv"), (name, getattr(fn, "name", ""))


def test_role_is_the_callers_word_never_sniffed(
    tdb, data_dir, devices, ext_ops, rec, base, monkeypatch
):
    """R3SYS (plan C6, U05-F8): the owner role in ``meta`` is what the caller says (every real
    caller passes one: ``wiring.ensure_ext_server(role=...)``), else the neutral ``process``. No
    core env marker and no ``sys.modules`` lookup decide it: v0.23.1 publishes no signal for "this
    is the plugin host" (``HERMES_PLUGIN_HOST_PROCESS`` lives in ``hermes_cli.plugin_isolation``,
    outside ``plugin_api.json``)."""
    import ast

    tree = ast.parse((PLUGIN_SRC / "ext" / "_server.py").read_text(encoding="utf-8"))
    docs = {id(n.value) for n in ast.walk(tree) if isinstance(n, ast.Expr)}  # docstrings
    for node in ast.walk(tree):
        if isinstance(node, ast.Attribute) and node.attr == "modules":
            assert not (isinstance(node.value, ast.Name) and node.value.id == "sys")
        if isinstance(node, ast.Constant) and isinstance(node.value, str) and id(node) not in docs:
            assert "HERMES_PLUGIN_HOST_PROCESS" not in node.value
    assert not hasattr(_server, "_detect_role")
    monkeypatch.setenv("HERMES_PLUGIN_HOST_PROCESS", "1")
    assert _start(tdb, data_dir, devices, ext_ops, rec, base) is not None
    assert _meta(tdb)[_server.META_OWNER_ROLE] == "process"


def test_no_network_or_thread_on_import(tmp_path):
    code = (
        "import importlib.util, sys, threading\n"
        f"s = importlib.util.spec_from_file_location('_b', {str(PLUGIN_SRC / '_bootstrap.py')!r})\n"
        "m = importlib.util.module_from_spec(s); s.loader.exec_module(m); m.ensure()\n"
        "n = threading.active_count()\n"
        "import tube_pkg.ext._server, tube_pkg.ext._mount, tube_pkg.routines._header\n"
        "assert threading.active_count() == n\n"
        "print('ok')\n"
    )
    out = subprocess.run([sys.executable, "-c", code], capture_output=True, text=True, timeout=60)
    assert out.returncode == 0, out.stderr
    assert out.stdout.strip() == "ok"


# ==================== _header (routines)

SHIM = """\
import json, os, pathlib, runpy, sys
home = pathlib.Path(__file__).resolve().parents[1]
h = runpy.run_path(str(home / "plugins" / "{pid}" / "routines" / "_header.py"))
r = h["bootstrap"](__file__)
import tube_pkg._id
print(json.dumps({{"home": str(r.home), "plugin_dir": str(r.plugin_dir), "db_path": str(r.db_path),
                  "id": tube_pkg._id.PLUGIN_ID, "env": sorted(os.environ),
                  "warn": h["check_env"](r)}}))
"""


def _fake_home(tmp_path: Path, mode: str) -> Path:
    h = (tmp_path / "profiles" / "p1").resolve()
    (h / "plugins").mkdir(parents=True)
    (h / "scripts").mkdir()
    target = h / "plugins" / PLUGIN_ID
    if mode == "symlink":
        target.symlink_to(PLUGIN_SRC, target_is_directory=True)
    else:
        shutil.copytree(PLUGIN_SRC, target, ignore=shutil.ignore_patterns("__pycache__"))
    (h / "scripts" / "probe.py").write_text(SHIM.format(pid=PLUGIN_ID), encoding="utf-8")
    return h


def _run_shim_empty_env(script: Path, *extra_env: str) -> subprocess.CompletedProcess:
    return subprocess.run(
        ["/usr/bin/env", "-i", *extra_env, sys.executable, "-I", str(script)],
        capture_output=True,
        text=True,
        timeout=60,
        cwd=str(script.parent),
    )


@pytest.mark.parametrize("mode", ["symlink", "copy"])
def test_header_resolves_db_with_empty_env(tmp_path, mode):
    h = _fake_home(tmp_path, mode)
    proc = _run_shim_empty_env(h / "scripts" / "probe.py")
    assert proc.returncode == 0, proc.stderr
    out = json.loads(proc.stdout)
    assert out["home"] == str(h)
    assert out["plugin_dir"] == str(h / "plugins" / PLUGIN_ID)
    assert out["db_path"] == str(h / "plugin-data" / PLUGIN_ID / "tube.db")
    assert out["id"] == PLUGIN_ID
    assert "HERMES_HOME" not in out["env"] and "PYTHONPATH" not in out["env"]
    assert out["warn"] is None


def test_header_ignores_lying_hermes_home(tmp_path):
    h = _fake_home(tmp_path, "symlink")
    proc = _run_shim_empty_env(h / "scripts" / "probe.py", "HERMES_HOME=/nonexistent/launch")
    assert proc.returncode == 0, proc.stderr
    out = json.loads(proc.stdout)
    assert out["home"] == str(h)  # the shim path wins over the environment
    assert out["warn"] and "HERMES_HOME" in out["warn"]


def test_header_through_symlinked_shim(tmp_path):
    """Shim whose path is a symlink: ``resolve()`` follows it to the file in ``<home>/scripts``."""
    h = _fake_home(tmp_path, "copy")
    link_dir = tmp_path / "elsewhere"
    link_dir.mkdir()
    (link_dir / "probe.py").symlink_to(h / "scripts" / "probe.py")
    proc = _run_shim_empty_env(link_dir / "probe.py")
    assert proc.returncode == 0, proc.stderr
    assert json.loads(proc.stdout)["home"] == str(h)


def test_header_missing_plugin_fails_loudly(tmp_path):
    h = (tmp_path / "home").resolve()
    (h / "scripts").mkdir(parents=True)
    (h / "plugins").mkdir()
    script = h / "scripts" / "x.py"
    script.write_text("", encoding="utf-8")
    with pytest.raises(SystemExit) as ei:
        _header.resolve(script)
    assert ei.value.code not in (0, None)
    assert PLUGIN_ID in str(ei.value)


def test_header_script_outside_scripts_dir_fails(tmp_path):
    script = tmp_path / "a" / "x.py"
    script.parent.mkdir()
    script.write_text("", encoding="utf-8")
    with pytest.raises(SystemExit) as ei:
        _header.resolve(script)
    assert ei.value.code not in (0, None)


def test_header_resolve_in_process(tmp_path):
    h = _fake_home(tmp_path, "symlink")
    r = _header.resolve(str(h / "scripts" / "probe.py"))
    home, plugin_dir, db_path = r  # unpacks as a tuple
    assert (home, plugin_dir, db_path) == (
        h,
        h / "plugins" / PLUGIN_ID,
        h / "plugin-data" / PLUGIN_ID / "tube.db",
    )
    assert not db_path.parent.exists()  # resolver creates nothing


def test_header_cli_exit_code(tmp_path):
    """``python -I _header.py <script>``: prints JSON; failure → exit ≠ 0 and a stderr message."""
    h = _fake_home(tmp_path, "copy")
    hdr = h / "plugins" / PLUGIN_ID / "routines" / "_header.py"
    ok = subprocess.run(
        ["/usr/bin/env", "-i", sys.executable, "-I", str(hdr), str(h / "scripts" / "probe.py")],
        capture_output=True,
        text=True,
        timeout=60,
    )
    assert ok.returncode == 0, ok.stderr
    assert json.loads(ok.stdout)["db_path"] == str(h / "plugin-data" / PLUGIN_ID / "tube.db")
    bad = subprocess.run(
        ["/usr/bin/env", "-i", sys.executable, "-I", str(hdr), str(tmp_path / "nope.py")],
        capture_output=True,
        text=True,
        timeout=60,
    )
    assert bad.returncode != 0
    assert bad.stderr.strip()


# The sealed channel through the real server: tests/test_channel_v2.py.


def test_header_is_stdlib_only():
    src = (PLUGIN_SRC / "routines" / "_header.py").read_text(encoding="utf-8")
    for banned in ("import yaml", "from tube_pkg", "import tube_pkg", "from plugin"):
        assert banned not in src
