"""The extension's pairing screen says hello: ``GET /health?seen=pairing``, ``ext_pairing_seen_at``.

When the extension opens its pairing screen (the first-load tab or the popup, not paired yet) it
sends one ``GET /health?seen=pairing`` without a device. While a pairing code is active, and only
when the request comes from the browser extension, the server records the instant in ``meta``;
``GET /status`` exposes it as ``ext_pairing_seen_at`` so the welcome dialog can move to the code
step by itself.

How the browser marks it (measured in Chrome for Testing): a GET from an extension page or service
worker to ``127.0.0.1`` (a host it has permission for) carries **no** ``Origin`` but
``Sec-Fetch-Site: none`` + ``Sec-Fetch-Mode: cors``; a web page cannot send ``none`` (its no-cors
request says ``cross-site``) and a CORS request from a page is refused with 403 before any route.
"""

from __future__ import annotations

import http.client
import importlib.util
import json
import random
import socket
import sys
import time
from collections.abc import Iterator
from pathlib import Path
from typing import Any

import pytest
from fakes import FakeDeviceAuth, FakeSettings

import tube_pkg.core.types as T
from tube_pkg import wiring
from tube_pkg._id import PLUGIN_ID
from tube_pkg.api import _common
from tube_pkg.api import status as api_status
from tube_pkg.core import db as core_db
from tube_pkg.ext import _mount, _server

ROOT = Path(__file__).resolve().parents[1]
EXT = "chrome-extension://abcdefghijklmnopabcdefghijklmnop"
WEB = "https://www.youtube.com"
SPAN = 2
# what Chrome sends with a GET from the extension to 127.0.0.1 (no Origin)
FROM_EXTENSION = {"Sec-Fetch-Site": "none", "Sec-Fetch-Mode": "cors", "Sec-Fetch-Dest": "empty"}
# a web page's no-cors GET (no Origin either)
FROM_WEB_NO_CORS = {"Sec-Fetch-Site": "cross-site", "Sec-Fetch-Mode": "no-cors"}
HELLO = "/health?seen=pairing"


def _load_gen_types() -> Any:
    name = "_gen_types_pairing_seen"
    if name in sys.modules:
        return sys.modules[name]
    spec = importlib.util.spec_from_file_location(name, ROOT / "scripts" / "gen_types.py")
    assert spec is not None and spec.loader is not None
    module = importlib.util.module_from_spec(spec)
    sys.modules[name] = module
    spec.loader.exec_module(module)
    return module


GEN = _load_gen_types()
CONTRACT = GEN.load_contract(ROOT)


def _free_port_block(span: int = SPAN) -> int:
    rng = random.Random()
    for _ in range(300):
        p = rng.randrange(20000, 40000 - span)
        if _server.PORT_BASE - span <= p <= _server.PORT_BASE + 20:
            continue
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


def req(port: int, path: str, headers: dict[str, str] | None = None) -> tuple[int, Any]:
    conn = http.client.HTTPConnection("127.0.0.1", port, timeout=5)
    conn.putrequest("GET", path, skip_host=True, skip_accept_encoding=True)
    conn.putheader("Host", f"127.0.0.1:{port}")
    for k, v in (headers or {}).items():
        conn.putheader(k, v)
    conn.endheaders()
    r = conn.getresponse()
    raw = r.read()
    conn.close()
    return r.status, (json.loads(raw) if raw else None)


class Pairing:
    """Switchable ``pairing_open`` reader."""

    def __init__(self) -> None:
        self.open = True

    def __call__(self) -> bool:
        return self.open


@pytest.fixture
def data_dir(tmp_path: Path) -> Iterator[Path]:
    d = tmp_path / "home" / "plugin-data" / PLUGIN_ID
    d.mkdir(parents=True)
    yield d
    _server.stop_local(d)


@pytest.fixture
def tdb(data_dir: Path) -> Iterator[Any]:
    db = core_db.build(path=str(data_dir / "tube.db"))
    yield db
    _server.stop_local(data_dir)
    db.close()


@pytest.fixture
def pairing() -> Pairing:
    return Pairing()


@pytest.fixture
def port(tdb: Any, data_dir: Path, pairing: Pairing) -> int:
    devices = FakeDeviceAuth()
    devices.add_device("Chrome — Mac")
    handlers = _mount.ExtHandlers(
        **{
            f: (lambda *a, **k: {"ok": True, "data": None})
            for f in _mount.ExtHandlers.__dataclass_fields__
            if f != "authenticate"
        },
        authenticate=_mount.bearer_authenticator(devices),
    )
    p = _server.ensure_server(
        db=tdb,
        settings=FakeSettings(),
        data_dir=data_dir,
        handlers=handlers,
        port_base=_free_port_block(),
        port_span=SPAN,
        pairing_open=pairing,
    )
    assert p is not None
    return p


# --------------------------------------------------------------------------- the hello


def test_nothing_recorded_before_any_hello(tdb: Any, port: int) -> None:
    assert _server.pairing_seen_at(tdb) is None


def test_extension_hello_while_pairing_is_open_records_the_instant(tdb: Any, port: int) -> None:
    before = int(time.time())
    status, payload = req(port, HELLO, FROM_EXTENSION)
    assert status == 200 and payload["ok"] is True
    seen = _server.pairing_seen_at(tdb)
    assert seen is not None and before <= seen <= int(time.time())


def test_hello_with_an_extension_origin_counts_too(tdb: Any, port: int) -> None:
    status, _ = req(port, HELLO, {"Origin": EXT})
    assert status == 200
    assert _server.pairing_seen_at(tdb) is not None


def test_the_answer_is_the_plain_health_answer(port: int) -> None:
    """The hello changes nothing in what ``/health`` tells (no new field, nothing about anyone)."""
    _, plain = req(port, "/health", FROM_EXTENSION)
    _, hello = req(port, HELLO, FROM_EXTENSION)
    assert (
        set(hello["data"])
        == set(plain["data"])
        == {
            "service",
            "instance",
            "pairing_open",
            "channel",
        }
    )
    op = GEN.get_operation(CONTRACT, "extHealth")
    GEN.validate_instance(op.data_schema, hello["data"], ROOT, current=op.doc, strict=True)


def test_nothing_recorded_while_pairing_is_closed(tdb: Any, port: int, pairing: Pairing) -> None:
    pairing.open = False
    assert req(port, HELLO, FROM_EXTENSION)[0] == 200
    assert req(port, HELLO, {"Origin": EXT})[0] == 200
    assert _server.pairing_seen_at(tdb) is None


def test_a_request_with_a_device_is_not_a_hello(tdb: Any, port: int) -> None:
    assert req(port, HELLO + "&device=dev_1", FROM_EXTENSION)[0] == 200
    assert _server.pairing_seen_at(tdb) is None


def test_a_plain_health_scan_is_not_a_hello(tdb: Any, port: int) -> None:
    """Port discovery (and the owner checks of other processes) never record anything."""
    assert req(port, "/health", FROM_EXTENSION)[0] == 200
    assert req(port, "/health", {"Origin": EXT})[0] == 200
    assert _server.pairing_seen_at(tdb) is None


def test_web_pages_are_ignored(tdb: Any, port: int) -> None:
    # a page's CORS request: refused before any route
    assert req(port, HELLO, {"Origin": WEB})[0] == 403
    # a page's no-cors request: no Origin, but the browser says cross-site
    assert req(port, HELLO, FROM_WEB_NO_CORS)[0] == 200
    # same-site would be another page on 127.0.0.1: not the extension either
    assert req(port, HELLO, {"Sec-Fetch-Site": "same-site", "Sec-Fetch-Mode": "cors"})[0] == 200
    assert _server.pairing_seen_at(tdb) is None


def test_a_request_without_browser_marks_is_ignored(tdb: Any, port: int) -> None:
    """No Origin, no Sec-Fetch headers: not a browser extension (a script, an owner check)."""
    assert req(port, HELLO)[0] == 200
    assert req(port, HELLO, {"Sec-Fetch-Site": "none", "Sec-Fetch-Mode": "navigate"})[0] == 200
    assert _server.pairing_seen_at(tdb) is None


def test_a_later_hello_moves_the_instant_forward(
    tdb: Any, port: int, monkeypatch: pytest.MonkeyPatch
) -> None:
    now = [1_762_700_000.0]
    monkeypatch.setattr(_server.time, "time", lambda: now[0])
    req(port, HELLO, FROM_EXTENSION)
    assert _server.pairing_seen_at(tdb) == 1_762_700_000
    now[0] += 30
    req(port, HELLO, FROM_EXTENSION)
    assert _server.pairing_seen_at(tdb) == 1_762_700_030


def test_unreadable_value_reads_as_none(tdb: Any) -> None:
    tdb.execute("INSERT INTO meta (key, value) VALUES (?, ?)", (_server.META_PAIRING_SEEN, "x"))
    assert _server.pairing_seen_at(tdb) is None


def test_a_broken_database_never_breaks_health(port: int, monkeypatch: pytest.MonkeyPatch) -> None:
    def boom(*a: Any, **k: Any) -> None:
        raise RuntimeError("database gone")

    monkeypatch.setattr(_server, "_meta_set", boom)
    status, payload = req(port, HELLO, FROM_EXTENSION)
    assert status == 200 and payload["data"]["service"] == PLUGIN_ID


# --------------------------------------------------------------------------- GET /status


class StubRefresher:
    def __init__(self, db: Any) -> None:
        self.db = db

    def kick_if_due(self, force: bool = False) -> None:
        return None

    def status(self) -> T.StatusSnapshot:
        return T.StatusSnapshot(
            new_total=0,
            new_by_tab=(),
            fav_new=(),
            ext_endpoint_up=True,
            last_rss_at=None,
            refresh_running=False,
        )

    def last_rss_at(self) -> int | None:
        return None

    def is_running(self) -> bool:
        return False


@pytest.fixture
def status_db(tmp_path: Path, wire: Any, monkeypatch: pytest.MonkeyPatch) -> Iterator[Any]:
    db = core_db.build(path=str(tmp_path / "status.db"))
    api_status.reset()
    wire.set("refresher", StubRefresher(db))
    monkeypatch.setattr(wiring, "ensure_ext_server", lambda *, role=None: 47615)
    yield db
    api_status.reset()
    db.close()


def status() -> dict[str, Any]:
    env = api_status.get_status(None, {})
    assert _common.is_envelope(env) and env["ok"] is True, env
    op = GEN.get_operation(CONTRACT, "getStatus")
    GEN.validate_instance(op.data_schema, env["data"], ROOT, current=op.doc, strict=True)
    return env["data"]


def test_status_says_null_before_any_hello(status_db: Any) -> None:
    data = status()
    assert "ext_pairing_seen_at" in data and data["ext_pairing_seen_at"] is None


def test_status_exposes_the_last_hello(status_db: Any) -> None:
    status_db.execute(
        "INSERT INTO meta (key, value) VALUES (?, ?)", (_server.META_PAIRING_SEEN, "1762700042")
    )
    assert status()["ext_pairing_seen_at"] == 1_762_700_042


def test_status_without_a_database_omits_the_field(
    wire: Any, monkeypatch: pytest.MonkeyPatch
) -> None:
    class NoDb(StubRefresher):
        def __init__(self) -> None:
            pass

    api_status.reset()
    wire.set("refresher", NoDb())
    monkeypatch.setattr(wiring, "ensure_ext_server", lambda *, role=None: 47615)
    try:
        assert "ext_pairing_seen_at" not in status()
    finally:
        api_status.reset()


def test_contract_and_types_declare_the_field() -> None:
    assert "ext_pairing_seen_at" in (ROOT / "contract" / "api.yaml").read_text(encoding="utf-8")
    ts = (ROOT / "shared" / "api-types.ts").read_text(encoding="utf-8")
    assert "ext_pairing_seen_at?: number | null;" in ts
