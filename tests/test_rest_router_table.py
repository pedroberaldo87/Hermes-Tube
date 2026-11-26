"""The REST router resolves method + path against the route table of the current code generation.

Hermes loads ``dashboard/plugin_api.py`` once per process and keeps the app. A route added by a
plugin update must answer without a restart: the router cannot freeze the table it saw at import
time. An unknown route is the ``not_found`` envelope (HTTP 200), never FastAPI's raw 404.
"""

from __future__ import annotations

import importlib
import importlib.util
import sys
import types
from collections.abc import Iterator
from pathlib import Path
from typing import Any

import pytest

from tube_pkg._id import PLUGIN_ID

ROOT = Path(__file__).resolve().parents[1]
PREFIX = f"/api/plugins/{PLUGIN_ID}"
PROBE_MODULE = "tube_pkg.api._probe_routes"


def _load_plugin_api() -> Any:
    name = "_tube_plugin_api_router_table"
    spec = importlib.util.spec_from_file_location(
        name, ROOT / "plugin" / "dashboard" / "plugin_api.py"
    )
    assert spec is not None and spec.loader is not None
    module = importlib.util.module_from_spec(spec)
    sys.modules[name] = module
    spec.loader.exec_module(module)
    return module


@pytest.fixture
def client() -> Iterator[Any]:
    from fastapi import FastAPI
    from fastapi.testclient import TestClient

    api = _load_plugin_api()
    app = FastAPI()
    app.include_router(api.router, prefix=PREFIX)
    with TestClient(app) as c:
        yield c


@pytest.fixture
def probe(monkeypatch: pytest.MonkeyPatch) -> types.ModuleType:
    """A handler module that only exists after the router was built."""
    mod = types.ModuleType(PROBE_MODULE)

    def get_probe(body: Any, query: Any) -> dict[str, Any]:
        return {"ok": True, "data": {"query": dict(query)}}

    def post_probe(body: Any, query: Any) -> dict[str, Any]:
        return {"ok": True, "data": {"body": body, "query": dict(query)}}

    mod.get_probe = get_probe  # type: ignore[attr-defined]
    mod.post_probe = post_probe  # type: ignore[attr-defined]
    monkeypatch.setitem(sys.modules, PROBE_MODULE, mod)
    return mod


def _add_routes(monkeypatch: pytest.MonkeyPatch, *routes: Any) -> None:
    wiring = importlib.import_module("tube_pkg.wiring")
    monkeypatch.setattr(wiring, "REST_ROUTES", (*wiring.REST_ROUTES, *routes))


def test_a_route_added_after_the_import_answers(
    client: Any, probe: types.ModuleType, monkeypatch: pytest.MonkeyPatch
) -> None:
    wiring = importlib.import_module("tube_pkg.wiring")
    assert client.get(f"{PREFIX}/probe/abc").json()["ok"] is False  # not in the table yet
    _add_routes(
        monkeypatch,
        wiring.RestRoute("GET", "/probe/{name}", PROBE_MODULE, "get_probe", "getProbe"),
        wiring.RestRoute("POST", "/probe/{name}/items", PROBE_MODULE, "post_probe", "postProbe"),
    )
    resp = client.get(f"{PREFIX}/probe/abc", params={"q": "1"})
    assert resp.status_code == 200, resp.text
    assert resp.json() == {"ok": True, "data": {"query": {"q": "1", "name": "abc"}}}
    resp = client.post(f"{PREFIX}/probe/x%20y/items", json={"a": 1})
    assert resp.status_code == 200, resp.text
    assert resp.json()["data"] == {"body": {"a": 1}, "query": {"name": "x y"}}


def test_a_route_removed_from_the_table_stops_answering(
    client: Any, monkeypatch: pytest.MonkeyPatch
) -> None:
    wiring = importlib.import_module("tube_pkg.wiring")
    assert client.get(f"{PREFIX}/status").json()["ok"] is True
    monkeypatch.setattr(
        wiring, "REST_ROUTES", tuple(r for r in wiring.REST_ROUTES if r.path != "/status")
    )
    resp = client.get(f"{PREFIX}/status")
    assert resp.status_code == 200
    assert resp.json()["ok"] is False and resp.json()["error"]["code"] == "not_found"


@pytest.mark.parametrize(
    ("method", "path"),
    [
        ("GET", "/no/such/route"),
        ("GET", "/"),
        ("DELETE", "/status"),
        ("PUT", "/channels/UCaaaaaaaaaaaaaaaaaaaaaa"),
        ("GET", "/prefs/browser/extra"),
    ],
)
def test_unknown_routes_are_a_not_found_envelope(client: Any, method: str, path: str) -> None:
    resp = client.request(method, f"{PREFIX}{path}")
    assert resp.status_code == 200, resp.text
    env = resp.json()
    assert env["ok"] is False and env["error"]["code"] == "not_found", env


def test_fixed_paths_win_over_parameterized_ones(
    client: Any, probe: types.ModuleType, monkeypatch: pytest.MonkeyPatch
) -> None:
    wiring = importlib.import_module("tube_pkg.wiring")
    # declared in the "wrong" order on purpose: the fixed path must still win
    _add_routes(
        monkeypatch,
        wiring.RestRoute("POST", "/probe/{name}", PROBE_MODULE, "get_probe", "probeAny"),
        wiring.RestRoute("POST", "/probe/batch", PROBE_MODULE, "post_probe", "probeBatch"),
    )
    data = client.post(f"{PREFIX}/probe/batch", json={"k": True}).json()["data"]
    assert data == {"body": {"k": True}, "query": {}}
    data = client.post(f"{PREFIX}/probe/other", json={}).json()["data"]
    assert data == {"query": {"name": "other"}}


def test_the_router_has_no_route_per_contract_path() -> None:
    """One catch-all route: nothing about the table is frozen at import time."""
    api = _load_plugin_api()
    assert len(api.router.routes) == 1
