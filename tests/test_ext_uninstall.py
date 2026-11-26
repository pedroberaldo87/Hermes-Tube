"""Removing the extension tells Hermes: the disconnect-only key and the removal page.

- ``POST /ext/uninstall-key`` (Bearer) hands the calling device a random key that can only
  disconnect that device; the database keeps only its hash, one per device, and a new call
  replaces it;
- ``GET /ext/uninstalled?d=&k=`` (no token; the browser opens it after removing the extension):
  the right key revokes that device and nothing else; a wrong key, an unknown device or a device
  already revoked get the same neutral page, and nothing changes;
- the page is minimal HTML in the Hermes language, without any external resource; a client that
  does not ask for HTML gets the handler's envelope.
"""

from __future__ import annotations

import hashlib
import http.client
import importlib.util
import json
import random
import socket
import sys
import types
from collections.abc import Iterator
from pathlib import Path
from typing import Any

import pytest
from fakes import FakeClock, FakeSettings

from tube_pkg.core import db as core_db
from tube_pkg.core import devices as DV
from tube_pkg.core import types as T
from tube_pkg.ext import _mount, _server
from tube_pkg.ext import pair as ext_pair

ROOT = Path(__file__).resolve().parents[1]
ORIGIN = "chrome-extension://abcdefghijklmnopabcdefghijklmnop"
HTML = "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8"


def _load_gen() -> types.ModuleType:
    name = "_gen_types_uninstall"
    if name in sys.modules:
        return sys.modules[name]
    spec = importlib.util.spec_from_file_location(name, ROOT / "scripts" / "gen_types.py")
    assert spec is not None and spec.loader is not None
    module = importlib.util.module_from_spec(spec)
    sys.modules[name] = module
    spec.loader.exec_module(module)
    return module


GEN = _load_gen()
CONTRACT = GEN.load_contract(ROOT)
OPS = {(op.method, op.path): op for op in GEN.iter_operations(CONTRACT)}


@pytest.fixture
def rdb(tmp_path: Path) -> Iterator[Any]:
    db = core_db.build(path=str(tmp_path / "uninstall.db"))
    yield db
    db.close()


@pytest.fixture
def auth(rdb: Any, clock: FakeClock) -> DV.DeviceAuthImpl:
    return DV.build(db=rdb, settings=FakeSettings(), clock=clock)


def _pair(auth: Any, name: str = "Chrome — macOS") -> T.PairedDevice:
    code = auth.start_pairing()
    return auth.complete_pairing(code.code, name, origin=ORIGIN)


def _key_for(device: T.Device, rdb: Any) -> str:
    env = ext_pair.uninstall_key(device, {}, {}, db=rdb)
    assert env["ok"] is True, env
    return env["data"]["key"]


def _revoked_at(rdb: Any, device_id: str) -> int | None:
    row = rdb.query_one("SELECT revoked_at FROM devices WHERE id = ?", (device_id,))
    return None if row is None else row["revoked_at"]


def _dump(rdb: Any) -> str:
    """Every value of every table, as text (to look for a secret written in clear)."""
    out = []
    for t in rdb.query("SELECT name FROM sqlite_master WHERE type = 'table'"):
        for row in rdb.query(f'SELECT * FROM "{t["name"]}"'):
            out.append(json.dumps([str(row[k]) for k in row.keys()]))
    return "\n".join(out)


# --------------------------------------------------------------------------- contract


def test_contract_declares_both_routes() -> None:
    key = OPS[("POST", "/ext/uninstall-key")]
    assert key.transport == "ext"
    assert key.module == "plugin/ext/pair.py"
    assert key.raw.get("x-handler") == "uninstall_key"
    assert key.raw.get("security") == [{"deviceToken": []}]
    GEN.validate_instance(key.data_schema, key.example_data, ROOT)

    page = OPS[("GET", "/ext/uninstalled")]
    assert page.transport == "ext"
    assert page.module == "plugin/ext/pair.py"
    assert page.raw.get("x-handler") == "uninstalled"
    assert page.raw.get("security") == []
    assert {p["name"] for p in page.raw["parameters"]} == {"d", "k"}
    assert "text/html" in page.raw["responses"]["200"]["content"]
    GEN.validate_instance(page.data_schema, page.example_data, ROOT)

    mounted = {(r.method, r.path): r for r in _mount.ROUTES}
    assert mounted[("POST", "/ext/uninstall-key")].auth is True
    assert mounted[("GET", "/ext/uninstalled")].auth is False
    assert mounted[("GET", "/ext/uninstalled")].page is True


# --------------------------------------------------------------------------- the key


def test_key_is_random_long_and_only_its_hash_is_stored(auth: Any, rdb: Any) -> None:
    device = _pair(auth).device
    key = _key_for(device, rdb)
    assert isinstance(key, str) and len(key) >= 22  # ≥ 128 bits in urlsafe base64
    assert key != _key_for(_pair(auth, "Edge — Windows").device, rdb)
    dump = _dump(rdb)
    assert key not in dump
    assert hashlib.sha256(key.encode()).hexdigest() in dump


def test_a_new_call_rotates_the_key(auth: Any, rdb: Any) -> None:
    device = _pair(auth).device
    first = _key_for(device, rdb)
    second = _key_for(device, rdb)
    assert first != second
    stored = DV.uninstall_key_hashes(rdb)
    assert list(stored) == [device.id]  # one per device
    assert DV.revoke_with_uninstall_key(rdb, device.id, first, now=1) is False
    assert _revoked_at(rdb, device.id) is None
    assert DV.revoke_with_uninstall_key(rdb, device.id, second, now=1) is True


def test_the_key_route_needs_the_device(rdb: Any) -> None:
    env = ext_pair.uninstall_key(None, {}, {}, db=rdb)
    assert env["ok"] is False and env["error"]["code"] == "unauthorized"


def test_no_key_for_a_revoked_device(auth: Any, rdb: Any) -> None:
    device = _pair(auth).device
    auth.revoke(device.id)
    env = ext_pair.uninstall_key(device, {}, {}, db=rdb)
    assert env["ok"] is False and env["error"]["code"] == "unauthorized"
    assert DV.uninstall_key_hashes(rdb) == {}


def test_revoking_from_hermes_forgets_the_key(auth: Any, rdb: Any) -> None:
    device = _pair(auth).device
    key = _key_for(device, rdb)
    assert auth.revoke(device.id) is True
    assert DV.uninstall_key_hashes(rdb) == {}
    assert DV.revoke_with_uninstall_key(rdb, device.id, key, now=1) is False


def test_the_key_is_compared_in_constant_time(
    auth: Any, rdb: Any, monkeypatch: pytest.MonkeyPatch
) -> None:
    device = _pair(auth).device
    _key_for(device, rdb)
    calls: list[tuple[Any, Any]] = []
    real = DV.hmac.compare_digest

    def spy(a: Any, b: Any) -> bool:
        calls.append((a, b))
        return real(a, b)

    monkeypatch.setattr(DV.hmac, "compare_digest", spy)
    wrong = "wrong-key-wrong-key-wrong"
    assert DV.revoke_with_uninstall_key(rdb, device.id, wrong, now=1) is False
    assert calls, "the stored hash is compared with hmac.compare_digest"
    calls.clear()
    # an unknown device still runs one comparison (no early return that tells it apart by time)
    assert DV.revoke_with_uninstall_key(rdb, "dev_nobody", wrong, now=1) is False
    assert calls


# --------------------------------------------------------------------------- the handler


def test_right_key_revokes_only_that_device(auth: Any, rdb: Any) -> None:
    orphan = _pair(auth).device
    real = _pair(auth).device  # the same name: "Chrome — macOS" twice
    key = _key_for(orphan, rdb)
    _key_for(real, rdb)
    env = ext_pair.uninstalled(
        None, None, {"d": orphan.id, "k": key}, db=rdb, devices=auth, settings=FakeSettings()
    )
    assert env == {"ok": True, "data": {"revoked": True, "lang": "en"}}
    assert _revoked_at(rdb, orphan.id) is not None
    assert _revoked_at(rdb, real.id) is None
    assert [d.id for d in auth.list()] == [real.id]
    assert list(DV.uninstall_key_hashes(rdb)) == [real.id]


@pytest.mark.parametrize("case", ["wrong_key", "unknown_device", "missing", "other_device_key"])
def test_wrong_answers_reveal_nothing_and_change_nothing(auth: Any, rdb: Any, case: str) -> None:
    a = _pair(auth).device
    b = _pair(auth, "Edge — Windows").device
    key_a = _key_for(a, rdb)
    key_b = _key_for(b, rdb)
    query = {
        "wrong_key": {"d": a.id, "k": key_a[:-2] + ("AA" if not key_a.endswith("AA") else "BB")},
        "unknown_device": {"d": "dev_000000000000", "k": key_a},
        "missing": {},
        "other_device_key": {"d": a.id, "k": key_b},
    }[case]
    env = ext_pair.uninstalled(None, None, query, db=rdb, devices=auth, settings=FakeSettings())
    assert env == {"ok": True, "data": {"revoked": False, "lang": "en"}}
    assert _revoked_at(rdb, a.id) is None and _revoked_at(rdb, b.id) is None


def test_idempotent(auth: Any, rdb: Any, clock: FakeClock) -> None:
    device = _pair(auth).device
    key = _key_for(device, rdb)
    q = {"d": device.id, "k": key}
    first = ext_pair.uninstalled(None, None, q, db=rdb, devices=auth, settings=FakeSettings())
    at = _revoked_at(rdb, device.id)
    clock.advance(100)
    again = ext_pair.uninstalled(None, None, q, db=rdb, devices=auth, settings=FakeSettings())
    assert first["data"]["revoked"] is True and again["data"]["revoked"] is False
    assert _revoked_at(rdb, device.id) == at


def test_language_follows_hermes(auth: Any, rdb: Any) -> None:
    device = _pair(auth).device
    env = ext_pair.uninstalled(
        None,
        None,
        {"d": device.id, "k": "x"},
        db=rdb,
        devices=auth,
        settings=FakeSettings(language="pt-BR"),
    )
    assert env["data"]["lang"] == "pt-BR"


# --------------------------------------------------------------------------- the server


def _free_block(span: int = 3) -> int:
    rng = random.Random()
    for _ in range(300):
        p = rng.randrange(20000, 40000 - span)
        ok = True
        for q in range(p, p + span):
            s = socket.socket()
            try:
                s.bind(("127.0.0.1", q))
            except OSError:
                ok = False
            finally:
                s.close()
        if ok:
            return p
    raise RuntimeError("no free port block")


def _get(
    port: int,
    path: str,
    *,
    accept: str | None = HTML,
    token: str | None = None,
    method: str = "GET",
) -> tuple[int, dict[str, str], bytes]:
    conn = http.client.HTTPConnection("127.0.0.1", port, timeout=5)
    headers = {"Host": f"127.0.0.1:{port}"}
    if accept:
        headers["Accept"] = accept
    if token:
        headers["Authorization"] = f"Bearer {token}"
        headers["Origin"] = ORIGIN
    try:
        conn.request(method, path, headers=headers, body=b"" if method == "POST" else None)
        resp = conn.getresponse()
        return resp.status, {k.lower(): v for k, v in resp.getheaders()}, resp.read()
    finally:
        conn.close()


@pytest.fixture
def server(rdb: Any, auth: Any, tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Iterator[int]:
    from tube_pkg import wiring

    settings = FakeSettings()
    monkeypatch.setattr(wiring, "get_devices", lambda: auth)
    handlers = wiring.ext_handlers(db=rdb, settings=settings)
    import dataclasses
    import functools

    handlers = dataclasses.replace(
        handlers,
        authenticate=functools.partial(sys.modules["tube_pkg.ext.auth"].authenticate, devices=auth),
        uninstalled=functools.partial(
            ext_pair.uninstalled, db=rdb, devices=auth, settings=settings
        ),
    )
    data_dir = tmp_path / "plugin-data"
    base = _free_block()
    port = _server.ensure_server(
        db=rdb, settings=settings, data_dir=data_dir, handlers=handlers, port_base=base, port_span=3
    )
    assert port is not None
    try:
        yield port
    finally:
        _server.stop_local(data_dir)
        wiring.reset()


def _text(body: bytes) -> str:
    return body.decode("utf-8")


def test_through_the_server(server: int, auth: Any, rdb: Any) -> None:
    port = server
    orphan = _pair(auth)
    real = _pair(auth)
    # the key route needs the token
    status, _, body = _get(port, "/ext/uninstall-key", accept=None, method="POST")
    assert status == 401 and json.loads(body)["error"]["code"] == "unauthorized"
    status, _, body = _get(
        port, "/ext/uninstall-key", accept=None, token=orphan.token, method="POST"
    )
    assert status == 200, body
    key = json.loads(body)["data"]["key"]

    # a wrong key: the neutral page, nothing revoked
    status, headers, wrong = _get(port, f"/ext/uninstalled?d={orphan.device.id}&k=nope")
    assert status == 404
    assert headers["content-type"].startswith("text/html")
    assert _revoked_at(rdb, orphan.device.id) is None
    # an unknown device: the very same page
    status, _, unknown = _get(port, f"/ext/uninstalled?d=dev_000000000000&k={key}")
    assert status == 404 and unknown == wrong

    # the right key: revoked, and only that device
    status, headers, page = _get(port, f"/ext/uninstalled?d={orphan.device.id}&k={key}")
    assert status == 200
    assert headers["content-type"] == "text/html; charset=utf-8"
    assert "default-src 'none'" in headers["content-security-policy"]
    assert headers["referrer-policy"] == "no-referrer"
    assert headers["cache-control"] == "no-store"
    text = _text(page)
    assert "HermesTube was removed from this browser and disconnected from Hermes." in text
    assert _revoked_at(rdb, orphan.device.id) is not None
    assert _revoked_at(rdb, real.device.id) is None

    # again: already revoked → the neutral page (nothing changes)
    status, _, again = _get(port, f"/ext/uninstalled?d={orphan.device.id}&k={key}")
    assert status == 404 and again == wrong

    # the neutral page says only that the extension was removed
    neutral = _text(wrong)
    assert "HermesTube was removed from this browser." in neutral
    assert "disconnected" not in neutral
    for page_text in (text, neutral):
        low = page_text.lower()
        assert low.startswith("<!doctype html>")
        assert "<script" not in low and "<link" not in low and "<img" not in low
        assert "http://" not in low and "https://" not in low and "url(" not in low
        assert orphan.device.id not in page_text and key not in page_text
        assert "chrome" not in low  # no device name


def test_without_html_the_envelope(server: int, auth: Any) -> None:
    paired = _pair(auth)
    status, headers, body = _get(
        server, f"/ext/uninstalled?d={paired.device.id}&k=nope", accept="application/json"
    )
    assert status == 200 and headers["content-type"].startswith("application/json")
    assert json.loads(body) == {"ok": True, "data": {"revoked": False, "lang": "en"}}


def test_page_in_portuguese(auth: Any, rdb: Any) -> None:
    from tube_pkg.ext import pages

    ok = pages.uninstalled_page({"ok": True, "data": {"revoked": True, "lang": "pt-BR"}})
    assert ok.status == 200
    text = ok.body.decode("utf-8")
    assert 'lang="pt-BR"' in text
    assert "O HermesTube foi removido deste navegador e desconectado do Hermes." in text
    neutral = pages.uninstalled_page({"ok": True, "data": {"revoked": False, "lang": "pt-BR"}})
    assert neutral.status == 404
    assert "O HermesTube foi removido deste navegador." in neutral.body.decode("utf-8")
    # anything unexpected from the handler: the neutral page, never an error text
    broken = pages.uninstalled_page({"ok": False, "error": {"code": "internal", "message": "x"}})
    assert broken.status == 404 and b"HermesTube" in broken.body
