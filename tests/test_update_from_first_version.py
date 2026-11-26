"""Updating from the first published version (0.1.0) while Hermes stays open.

Hermes loads ``dashboard/plugin_api.py`` once per process and never again. The first version's file
(pinned below, verbatim) mounted one FastAPI route per entry of *its* ``REST_ROUTES``, once, at
start; each of those routes calls the handler of the code in use *now* (``_bootstrap.refresh``
swaps the code under it). So after an update with Hermes open, every route of the first version
answers with the new code, and a route the first version did not have is FastAPI's bare 404
(``{"detail": "Not Found"}``), not the plugin's ``unknown route`` envelope, until Hermes restarts.

These tests pin the first version's route tables and its router, and check that:

- every first-version route still exists with the same handler (the old router calls it by name);
- every REST route added since is registered in ``AFTER_FIRST_VERSION`` with the way a screen gets
  through a first-version router (a route that version mounts, or a restart notice);
- the Desktop texts come through ``GET /status?texts=<locale>`` under the first-version router;
- the extension server (its own HTTP server, swapped with the code generation) serves the routes
  added since right after the swap, with no restart.
"""

from __future__ import annotations

import importlib
import importlib.util
import json
import os
import shutil
import subprocess
import sys
import textwrap
import types
from collections.abc import Iterator
from pathlib import Path
from typing import Any

import _isolation
import pytest

from tube_pkg._id import PLUGIN_ID

ROOT = Path(__file__).resolve().parents[1]
PREFIX = f"/api/plugins/{PLUGIN_ID}"

FIRST_VERSION = "0.1.0"

FIRST_VERSION_REST_ROUTES: tuple[tuple[str, str, str, str], ...] = (
    # (method, path, module under tube_pkg.api, handler): wiring.REST_ROUTES of the first version
    ("GET", "/status", "status", "get_status"),
    ("POST", "/refresh", "refresh", "post_refresh"),
    ("POST", "/refresh/{channel_id}", "refresh", "post_refresh_channel"),
    ("POST", "/read", "refresh", "post_read"),
    ("GET", "/state", "state", "get_state"),
    ("GET", "/feed", "feed", "get_feed"),
    ("POST", "/feed/preview", "feed", "post_feed_preview"),
    ("GET", "/videos", "feed", "get_videos"),
    ("GET", "/videos/state", "state", "get_videos_by_state"),
    ("POST", "/videos/state", "state", "post_videos_state"),
    ("GET", "/channels", "channels", "get_channels"),
    ("GET", "/channels/{id}", "channels", "get_channel"),
    ("PATCH", "/channels/{id}", "channels", "patch_channel"),
    ("POST", "/channels/batch", "channels", "post_channels_batch"),
    ("POST", "/channels/add", "channels", "post_channels_add"),
    ("GET", "/changes", "changes", "get_changes"),
    ("POST", "/changes/{id}/undo", "changes", "post_change_undo"),
    ("GET", "/folders", "taxonomy", "get_folders"),
    ("POST", "/folders", "taxonomy", "post_folder"),
    ("PATCH", "/folders/{id}", "taxonomy", "patch_folder"),
    ("DELETE", "/folders/{id}", "taxonomy", "delete_folder"),
    ("POST", "/folders/reorder", "taxonomy", "post_folders_reorder"),
    ("GET", "/tags", "taxonomy", "get_tags"),
    ("POST", "/tags", "taxonomy", "post_tag"),
    ("PATCH", "/tags/{id}", "taxonomy", "patch_tag"),
    ("DELETE", "/tags/{id}", "taxonomy", "delete_tag"),
    ("GET", "/tabs", "tabs", "get_tabs"),
    ("POST", "/tabs", "tabs", "post_tab"),
    ("PATCH", "/tabs/{id}", "tabs", "patch_tab"),
    ("DELETE", "/tabs/{id}", "tabs", "delete_tab"),
    ("POST", "/tabs/reorder", "tabs", "post_tabs_reorder"),
    ("POST", "/tabs/from-channels", "tabs", "post_tab_from_channels"),
    ("POST", "/pair/start", "pair", "post_pair_start"),
    ("GET", "/devices", "pair", "get_devices"),
    ("POST", "/devices/{id}/revoke", "pair", "post_device_revoke"),
    ("GET", "/extension/setup", "extension", "get_extension_setup"),
    ("POST", "/extension/setup", "extension", "post_extension_setup"),
    ("GET", "/demo", "data", "get_demo"),
    ("POST", "/demo/load", "data", "post_demo_load"),
    ("POST", "/demo/clear", "data", "post_demo_clear"),
    ("POST", "/import/mytube", "data", "post_import_mytube"),
    ("GET", "/export", "data", "get_export"),
    ("POST", "/import", "data", "post_import"),
    ("GET", "/jobs/{id}", "jobs", "get_job"),
    ("GET", "/jobs", "jobs", "get_jobs"),
    ("GET", "/ai/status", "ai", "get_ai_status"),
    ("GET", "/suggestions", "organize", "get_suggestions"),
    ("GET", "/cleanup", "cleanup", "get_cleanup"),
    ("POST", "/cleanup/dismiss", "cleanup", "post_cleanup_dismiss"),
    ("GET", "/queue", "cleanup", "get_queue"),
    ("POST", "/queue/undo", "cleanup", "post_queue_undo"),
    ("GET", "/themes", "themes", "get_themes"),
    ("GET", "/themes/{id}", "themes", "get_theme"),
    ("GET", "/extras", "extras", "get_extras"),
    ("POST", "/extras", "extras", "post_extras"),
    ("POST", "/extras/hn/download", "extras", "post_extras_hn_download"),
    ("GET", "/extras/hn/channels", "extras", "get_extras_hn_channels"),
    ("GET", "/playlists", "playlists", "get_playlists"),
    ("POST", "/playlists", "playlists", "post_playlist"),
    ("GET", "/playlists/{id}", "playlists", "get_playlist"),
    ("PATCH", "/playlists/{id}", "playlists", "patch_playlist"),
    ("DELETE", "/playlists/{id}", "playlists", "delete_playlist"),
    ("POST", "/playlists/{id}/items", "playlists", "post_playlist_items"),
    ("POST", "/playlists/{id}/items/remove", "playlists", "post_playlist_items_remove"),
    ("POST", "/playlists/{id}/reorder", "playlists", "post_playlist_reorder"),
)

FIRST_VERSION_EXT_ROUTES: tuple[tuple[str, str], ...] = (
    # ext/_mount.py ROUTES of the first version (``GET /health`` is served before them)
    ("POST", "/pair/complete"),
    ("POST", "/ext/unpair"),
    ("GET", "/ext/state"),
    ("POST", "/ext/sync/subscriptions"),
    ("POST", "/ext/sync/watch"),
    ("GET", "/ext/feed"),
    ("POST", "/ext/videos/state"),
    ("POST", "/ext/read"),
    ("GET", "/ext/queue"),
    ("POST", "/ext/queue/{id}/result"),
    ("GET", "/ext/search-jobs"),
    ("POST", "/ext/search-jobs/{id}/result"),
)

TEXTS_FALLBACK = ("GET", "/status")
"""``GET /status?texts=<locale>``: the Desktop texts through a route the first version mounts."""

AFTER_FIRST_VERSION: dict[tuple[str, str], tuple[str, str]] = {
    # every REST route added after the first version → how a screen gets through while Hermes
    # still runs the first version's router:
    #   ("route", "<METHOD> <path>")  another route that version mounts carries the same data;
    #   ("restart", "<desktop file>") the screen shows the restart notice (``update_restart``)
    #                                 for a missing route and does not read it again by itself
    ("GET", "/texts"): ("route", "GET /status"),
    ("GET", "/prefs/browser"): ("restart", "desktop-src/dialogs/onboarding/browser-prefs.tsx"),
    ("PATCH", "/prefs/browser"): ("restart", "desktop-src/dialogs/onboarding/browser-prefs.tsx"),
    ("GET", "/network"): ("restart", "desktop-src/dialogs/onboarding/network.tsx"),
    ("POST", "/network"): ("restart", "desktop-src/dialogs/onboarding/network.tsx"),
    ("GET", "/extension/download"): ("restart", "desktop-src/dialogs/onboarding/download.tsx"),
}

# The first version's dashboard/plugin_api.py, verbatim.
FIRST_VERSION_PLUGIN_API = '''\
"""The plugin's REST backend (``/api/plugins/<PLUGIN_ID>/…``), loaded by Hermes **by path**
(no package) — in the local Desktop, in a *plugin host* separate from the gateway.

Mounts every route of ``contract/api.yaml`` (``x-transport: rest``) from ``wiring.REST_ROUTES``
(generated by ``scripts/gen_stubs.py``): the handler is the ``<operationId in snake_case>``
function of the ``x-module`` (signature in ``plugin/api/_common.py``), imported on the first call
and looked up on every request (the real one replaces the stub without touching this file).

Rules: **always HTTP 200 + envelope** — a domain error becomes ``{"ok": false, "error": …}``, an
unexpected exception becomes ``internal`` (without the exception text), a body that is not a
JSON object becomes ``invalid``. The handler runs in a thread (``run_in_threadpool``): plain
``def`` routes, < 2 s, no AI and no events. The gateway strips ``Authorization``/cookies before
the host: no route receives an identity or ``ctx`` (settings through ``wiring.get_settings()``).
"""

from __future__ import annotations

import importlib
import importlib.util
import logging
from pathlib import Path
from typing import Any

from fastapi import APIRouter, Request
from fastapi.responses import JSONResponse
from starlette.concurrency import run_in_threadpool

# loaded by path: registers the tube_pkg alias and checks the code generation
_boot_path = Path(__file__).resolve().parent.parent / "_bootstrap.py"
_spec = importlib.util.spec_from_file_location("_tube_pkg_bootstrap_api", _boot_path)
if _spec is None or _spec.loader is None:
    raise ImportError(f"cannot load {_boot_path}")
_boot = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(_boot)
_boot.ensure()
_boot.refresh(force=True)

from tube_pkg import wiring  # noqa: E402
from tube_pkg._id import PLUGIN_ID  # noqa: E402

logger = logging.getLogger(__name__)

router = APIRouter()


def _endpoint(route: wiring.RestRoute) -> Any:
    async def endpoint(request: Request) -> JSONResponse:
        # Hermes loads this file once per process: nothing from ``tube_pkg`` is pinned here —
        # the current generation is resolved on every request
        _boot.refresh()
        common = importlib.import_module("tube_pkg.api._common")
        try:
            raw = await request.body()
            body = common.parse_json_body(raw, method=request.method)
        except Exception as exc:  # noqa: BLE001 — bad body → invalid, never FastAPI's 422
            return JSONResponse(common.error_envelope(exc))
        query = dict(request.query_params)
        query.update({k: str(v) for k, v in request.path_params.items()})
        try:
            current = importlib.import_module("tube_pkg.wiring")
            fn = current.resolve_handler(route.module, route.handler)
        except Exception as exc:  # noqa: BLE001 — one broken module does not bring the rest down
            logger.exception(
                "%s: handler %s.%s unavailable", PLUGIN_ID, route.module, route.handler
            )
            return JSONResponse(common.error_envelope(exc))
        env = await run_in_threadpool(common.call_rest, fn, body, query)
        return JSONResponse(env)

    endpoint.__name__ = route.handler
    return endpoint


def _route_order(route: wiring.RestRoute) -> tuple[int, str]:
    # fixed paths before parameterized ones (/channels/batch before /channels/{id})
    return (route.path.count("{"), route.path)


for _route in sorted(wiring.REST_ROUTES, key=_route_order):
    router.add_api_route(
        _route.path,
        _endpoint(_route),
        methods=[_route.method],
        name=_route.operation_id,
        include_in_schema=False,
    )

__all__ = ["router"]
'''


def _first_keys() -> set[tuple[str, str]]:
    return {(m, p) for m, p, _mod, _fn in FIRST_VERSION_REST_ROUTES}


def _current_routes() -> dict[tuple[str, str], tuple[str, str]]:
    from tube_pkg import wiring

    return {(r.method, r.path): (r.module, r.handler) for r in wiring.REST_ROUTES}


def _shipped_texts(locale: str) -> dict[str, Any]:
    folder = ROOT / "plugin" / "locales" / locale
    return {
        p.stem: json.loads(p.read_text(encoding="utf-8")) for p in sorted(folder.glob("*.json"))
    }


# ----------------------------------------------------------------- the route tables


def test_every_first_version_route_still_has_its_handler() -> None:
    """The first version's router calls ``(module, handler)`` by name on the current code: a
    renamed or moved handler would break that route for everybody who updated with Hermes open."""
    current = _current_routes()
    for method, path, module, handler in FIRST_VERSION_REST_ROUTES:
        assert current.get((method, path)) == (f"tube_pkg.api.{module}", handler), (method, path)


def test_every_rest_route_added_since_has_a_way_through_the_first_version_router() -> None:
    added = set(_current_routes()) - _first_keys()
    unregistered = sorted(added - set(AFTER_FIRST_VERSION))
    assert not unregistered, (
        "REST route(s) added after the first version with no way through its router (a Hermes "
        f"left open across the update answers them with a bare 404): {unregistered}"
    )
    assert sorted(set(AFTER_FIRST_VERSION) - added) == [], "stale entry"
    for route, (kind, how) in AFTER_FIRST_VERSION.items():
        if kind == "route":
            method, path = how.split(" ", 1)
            assert (method, path) in _first_keys(), (route, how)
        else:
            assert kind == "restart", route
            source = (ROOT / how).read_text(encoding="utf-8")
            assert "isMissingRoute" in source and "update_restart" in source, (route, how)


def test_texts_fallback_is_a_first_version_route() -> None:
    assert TEXTS_FALLBACK in _first_keys()
    assert AFTER_FIRST_VERSION[("GET", "/texts")] == ("route", " ".join(TEXTS_FALLBACK))


# ----------------------------------------------------------------- GET /status?texts=


@pytest.fixture
def quiet_status(monkeypatch: pytest.MonkeyPatch) -> Iterator[Any]:
    """``GET /status`` with no Refresher, no settings and no extension server: every field at
    its default, nothing started."""
    from tube_pkg import wiring
    from tube_pkg.api import status as api_status

    monkeypatch.setattr(wiring, "get_refresher", lambda: None)
    monkeypatch.setattr(wiring, "get_settings", lambda: None)
    monkeypatch.setattr(wiring, "ensure_ext_server", lambda **_k: None)
    api_status.reset()
    yield api_status
    api_status.reset()


@pytest.mark.parametrize("locale", ["en", "pt-BR"])
def test_status_with_texts_carries_the_same_texts_as_get_texts(
    quiet_status: Any, locale: str
) -> None:
    env = quiet_status.get_status(None, {"texts": locale})
    assert env["ok"] is True, env
    texts = env["data"]["texts"]
    assert texts == quiet_status.get_texts(None, {"locale": locale})["data"]
    assert texts["locale"] == locale and texts["namespaces"] == _shipped_texts(locale)


def test_status_texts_locale_is_matched_without_case(quiet_status: Any) -> None:
    env = quiet_status.get_status(None, {"texts": "PT-br"})
    assert env["ok"] is True and env["data"]["texts"]["locale"] == "pt-BR"


@pytest.mark.parametrize("value", ["", "fr", "../../plugin.yaml", "en/../pt-BR", "/etc/passwd"])
def test_status_with_an_unknown_texts_locale_is_invalid(quiet_status: Any, value: str) -> None:
    env = quiet_status.get_status(None, {"texts": value})
    assert env["ok"] is False
    assert env["error"]["code"] == "invalid"
    assert env["error"]["details"]["field"] == "texts"


def test_status_without_texts_is_unchanged(quiet_status: Any) -> None:
    plain = quiet_status.get_status(None, {})
    assert plain["ok"] is True and "texts" not in plain["data"]
    # ``desktop_build``: the build of the Desktop half on disk, there whenever that file carries one
    assert set(plain["data"]) - {"desktop_build"} == set(quiet_status.DEFAULTS)
    with_texts = quiet_status.get_status(None, {"texts": "en"})
    rest = {k: v for k, v in with_texts["data"].items() if k != "texts"}
    assert json.dumps(rest, sort_keys=True) == json.dumps(plain["data"], sort_keys=True)


def _gen_types() -> Any:
    name = "_gen_types_first_version"
    if name in sys.modules:
        return sys.modules[name]
    spec = importlib.util.spec_from_file_location(name, ROOT / "scripts" / "gen_types.py")
    assert spec is not None and spec.loader is not None
    module = importlib.util.module_from_spec(spec)
    sys.modules[name] = module
    spec.loader.exec_module(module)
    return module


def test_status_texts_is_in_the_contract(quiet_status: Any) -> None:
    gen = _gen_types()
    contract = gen.load_contract(ROOT)
    op = gen.get_operation(contract, "getStatus")
    params = {p["name"]: p for p in op.raw.get("parameters", [])}
    assert params["texts"]["in"] == "query" and params["texts"]["required"] is False
    assert params["texts"]["schema"]["enum"] == ["en", "pt-BR"]
    assert "invalid" in op.raw["x-errors"]
    for query in ({}, {"texts": "pt-BR"}):
        data = quiet_status.get_status(None, query)["data"]
        gen.validate_instance(op.data_schema, data, ROOT, current=op.doc, strict=True)


# ----------------------------------------------------------------- the first version's router


def _first_version_router(monkeypatch: pytest.MonkeyPatch) -> types.ModuleType:
    """The first version's ``plugin_api.py`` loaded over the current code, the way a Hermes
    left open across the update holds it: built from the first version's ``REST_ROUTES``."""
    from tube_pkg import wiring

    first = tuple(
        wiring.RestRoute(m, p, f"tube_pkg.api.{mod}", fn, fn)
        for m, p, mod, fn in FIRST_VERSION_REST_ROUTES
    )
    name = "_tube_first_version_plugin_api"
    module = types.ModuleType(name)
    module.__file__ = str(ROOT / "plugin" / "dashboard" / "plugin_api.py")
    with monkeypatch.context() as m:
        m.setattr(wiring, "REST_ROUTES", first)  # the table in use when Hermes started
        exec(compile(FIRST_VERSION_PLUGIN_API, module.__file__, "exec"), module.__dict__)  # noqa: S102
    return module


@pytest.fixture
def first_version_client(monkeypatch: pytest.MonkeyPatch, quiet_status: Any) -> Iterator[Any]:
    from fastapi import FastAPI
    from fastapi.testclient import TestClient

    api = _first_version_router(monkeypatch)
    app = FastAPI()
    app.include_router(api.router, prefix=PREFIX)
    with TestClient(app) as c:
        yield c


def test_first_version_router_answers_get_texts_with_fastapis_bare_404(
    first_version_client: Any,
) -> None:
    """The defect as users meet it: the route is not in the router Hermes holds."""
    res = first_version_client.get(f"{PREFIX}/texts", params={"locale": "en"})
    assert res.status_code == 404
    assert res.json() == {"detail": "Not Found"}


@pytest.mark.parametrize("locale", ["en", "pt-BR"])
def test_first_version_router_serves_the_texts_through_status(
    first_version_client: Any, locale: str
) -> None:
    res = first_version_client.get(f"{PREFIX}/status", params={"texts": locale})
    assert res.status_code == 200
    body = res.json()
    assert body["ok"] is True, body
    assert body["data"]["texts"]["locale"] == locale
    assert body["data"]["texts"]["namespaces"] == _shipped_texts(locale)
    plain = first_version_client.get(f"{PREFIX}/status").json()
    assert plain["ok"] is True and "texts" not in plain["data"]


# ----------------------------------------------------------------- the whole update, in a process

SCENARIO = r"""
import importlib, importlib.util, json, sys, time, urllib.error, urllib.request
from pathlib import Path

PLUGIN = Path(sys.argv[1])
PREFIX = sys.argv[2]
NEW_EXT = [tuple(r) for r in json.loads(sys.argv[3])]
CURRENT = json.loads(sys.argv[4])  # relative path -> text of the current version
out = {}

API_PY = PLUGIN / "dashboard" / "plugin_api.py"
spec = importlib.util.spec_from_file_location("hermes_dashboard_first", API_PY)
api = importlib.util.module_from_spec(spec)
sys.modules["hermes_dashboard_first"] = api
spec.loader.exec_module(api)  # once, like Hermes
api._boot.CHECK_EVERY_S = 0.0

from fastapi import FastAPI
from fastapi.testclient import TestClient

app = FastAPI()
app.include_router(api.router, prefix=PREFIX)
c = TestClient(app)


def status(**params):
    body = c.get(PREFIX + "/status", params=params).json()
    assert body["ok"], body
    return body["data"]


def ext_port():
    # the extension server starts off the answer path: poll like the Desktop does
    end = time.monotonic() + 20
    while time.monotonic() < end:
        port = status().get("ext_port")
        if port:
            return port
        time.sleep(0.1)
    raise AssertionError("the extension server did not start")


def ext(port, method, path, headers=None):
    req = urllib.request.Request(
        f"http://127.0.0.1:{port}{path}", method=method, headers=headers or {},
        data=b"{}" if method in ("POST", "PATCH") else None,
    )
    if method in ("POST", "PATCH"):
        req.add_header("Content-Type", "application/json")
    try:
        with urllib.request.urlopen(req, timeout=5) as r:
            return r.status, json.loads(r.read() or b"null")
    except urllib.error.HTTPError as e:
        raw = e.read()
        try:
            return e.code, json.loads(raw)
        except ValueError:
            return e.code, None


def unknown(answer):
    _code, body = answer
    err = (body or {}).get("error") or {}
    return err.get("code") == "not_found" and err.get("message") == "unknown route"


def probe(port):
    return {f"{m} {p}": unknown(ext(port, m, p.replace("{id}", "x"))) for m, p in NEW_EXT}


HELLO = {"Origin": "chrome-extension://abcdefghijklmnopabcdefghijklmnop"}


def hello(port):
    pair = c.post(PREFIX + "/pair/start").json()
    assert pair["ok"], pair
    code, body = ext(port, "GET", "/health?seen=pairing", HELLO)
    assert code == 200 and body["ok"], body
    server = importlib.import_module("tube_pkg.ext._server")
    return server.pairing_seen_at(importlib.import_module("tube_pkg.wiring").get_db())


# --- first version running
port = ext_port()
out["first_port"] = port
out["first_unknown"] = probe(port)
out["first_seen"] = hello(port)
gen1 = sys.modules["tube_pkg"]

# --- the update lands on disk; Hermes stays open (the router above is never loaded again)
for rel, text in CURRENT.items():
    (PLUGIN / rel).write_text(text, encoding="utf-8")

port = ext_port()
out["swapped"] = sys.modules["tube_pkg"] is not gen1
out["port"] = port
out["unknown"] = probe(port)
out["seen"] = hello(port)
res = c.get(PREFIX + "/texts", params={"locale": "en"})
out["texts_route"] = [res.status_code, res.json()]
data = status(texts="en")
out["status_texts_locale"] = data.get("texts", {}).get("locale")
out["status_texts_namespaces"] = sorted(data.get("texts", {}).get("namespaces", {}))
print(json.dumps(out))
"""


def _ext_routes_now() -> list[tuple[str, str]]:
    from tube_pkg.ext import _mount

    return [(r.method, r.path) for r in _mount.ROUTES]


def test_update_with_hermes_open_serves_new_ext_routes_and_texts_without_a_restart(
    tmp_path: Path,
) -> None:
    """In a process of its own (code reload on, like Hermes): the first version's router and an
    extension server that lacks the routes added since; the update lands on disk; the next
    request swaps the generation. The extension server is the new code's (its new routes and the
    pairing hello answer) and the texts come through ``GET /status`` while ``GET /texts`` is
    still the bare 404 of the router Hermes holds."""
    plugin = tmp_path / "plugin"
    shutil.copytree(
        ROOT / "plugin", plugin, ignore=shutil.ignore_patterns("__pycache__", "desktop", "*.pyc")
    )
    first_ext = set(FIRST_VERSION_EXT_ROUTES)
    new_ext = [r for r in _ext_routes_now() if r not in first_ext]
    assert ("POST", "/ext/uninstall-key") in new_ext and ("GET", "/ext/uninstalled") in new_ext

    current: dict[str, str] = {}

    def first_version(rel: str, text: str) -> None:
        path = plugin / rel
        current[rel] = path.read_text(encoding="utf-8")
        path.write_text(text, encoding="utf-8")

    first_version("dashboard/plugin_api.py", FIRST_VERSION_PLUGIN_API)
    first_rest = sorted(_first_keys())
    first_version(
        "wiring.py",
        (plugin / "wiring.py").read_text(encoding="utf-8")
        + f"\nREST_ROUTES = tuple(r for r in REST_ROUTES if (r.method, r.path) in {first_rest!r})"
        + "\n",
    )
    first_version(
        "ext/_mount.py",
        (plugin / "ext" / "_mount.py").read_text(encoding="utf-8")
        + f"\nROUTES = tuple(r for r in ROUTES if (r.method, r.path) in {sorted(first_ext)!r})\n",
    )
    first_version(
        "ext/_server.py",
        (plugin / "ext" / "_server.py").read_text(encoding="utf-8")
        + "\n\ndef _pairing_hello(query, headers):  # the first version had no pairing hello\n"
        "    return False\n",
    )
    script = tmp_path / "scenario.py"
    script.write_text(_isolation.with_detach(textwrap.dedent(SCENARIO)), encoding="utf-8")
    env = {k: v for k, v in os.environ.items() if k != "TUBE_NO_RELOAD"}
    env["TUBE_DB_PATH"] = str(tmp_path / "data" / "tube.db")
    proc = subprocess.run(
        [
            sys.executable,
            str(script),
            str(plugin),
            PREFIX,
            json.dumps(new_ext),
            json.dumps(current),
        ],
        capture_output=True,
        text=True,
        timeout=120,
        env=env,
        cwd=str(tmp_path),
    )
    assert proc.returncode == 0, proc.stderr[-4000:]
    out = json.loads(proc.stdout.strip().splitlines()[-1])
    # before: the first version's extension server, without the routes added since
    assert out["first_port"] and all(out["first_unknown"].values()), out["first_unknown"]
    assert out["first_seen"] is None
    # after: a new generation and its own extension server, every new route mounted
    assert out["swapped"] is True
    assert out["port"], out
    assert not any(out["unknown"].values()), out["unknown"]
    assert isinstance(out["seen"], int)
    # the router Hermes holds still has no /texts; the texts come through /status
    assert out["texts_route"] == [404, {"detail": "Not Found"}]
    assert out["status_texts_locale"] == "en"
    assert out["status_texts_namespaces"] == sorted(_shipped_texts("en"))
