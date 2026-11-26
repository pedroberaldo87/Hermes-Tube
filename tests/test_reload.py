"""Code reload inside the same process.

Hermes keeps the process that hosts the plugin alive: it loads ``dashboard/plugin_api.py`` once and,
when reloading the plugin, only forgets ``hermes_plugins.<id>``. These tests copy ``plugin/`` to a
temporary folder and, **in a separate process** (without ``TUBE_NO_RELOAD``), load the code the way
Hermes does, change a file and check that the next request already runs the new code.
"""

from __future__ import annotations

import json
import os
import shutil
import subprocess
import sys
import textwrap
from pathlib import Path

import _isolation
import pytest

ROOT = Path(__file__).resolve().parents[1]

PRELUDE = r"""
import importlib, importlib.util, json, os, sys
from pathlib import Path

PLUGIN = Path(sys.argv[1])

def load(name, path):
    spec = importlib.util.spec_from_file_location(name, path, submodule_search_locations=None)
    mod = importlib.util.module_from_spec(spec)
    sys.modules[name] = mod
    spec.loader.exec_module(mod)
    return mod

def patch_status(marker):
    # "update": the /status handler now returns a recognizable number
    path = PLUGIN / "api" / "status.py"
    text = path.read_text(encoding="utf-8").split("# --- reload test ---")[0]
    text += (
        "# --- reload test ---\n_orig_get_status = get_status\n\n\n"
        "def get_status(body, query):\n    env = _orig_get_status(body, query)\n"
        f"    env['data']['new_total'] = {marker}\n    return env\n"
    )
    path.write_text(text, encoding="utf-8")

def client():
    from fastapi import FastAPI
    from fastapi.testclient import TestClient
    api = load("hermes_dashboard_plugin_x", PLUGIN / "dashboard" / "plugin_api.py")  # only once
    app = FastAPI()
    app.include_router(api.router)
    return api, TestClient(app)

def status(c):
    body = c.get("/status").json()
    assert body["ok"], body
    return body["data"]["new_total"]

out = {}
"""


def _run(tmp_path: Path, body: str, **env: str) -> dict:
    plugin = tmp_path / "plugin"
    shutil.copytree(
        ROOT / "plugin", plugin, ignore=shutil.ignore_patterns("__pycache__", "desktop", "*.pyc")
    )
    script = tmp_path / "scenario.py"
    script.write_text(
        _isolation.with_detach(PRELUDE + textwrap.dedent(body) + "\nprint(json.dumps(out))\n"),
        "utf-8",
    )
    full_env = {k: v for k, v in os.environ.items() if k != "TUBE_NO_RELOAD"}
    full_env.update({"TUBE_DB_PATH": str(tmp_path / "data" / "tube.db"), **env})
    proc = subprocess.run(
        [sys.executable, str(script), str(plugin)],
        capture_output=True,
        text=True,
        timeout=120,
        env=full_env,
        cwd=str(tmp_path),
    )
    assert proc.returncode == 0, proc.stderr[-3000:]
    return json.loads(proc.stdout.strip().splitlines()[-1])


def test_wiring_reads_no_db_path_variable() -> None:
    """Plan B4: the scenarios detach the child in code (``_isolation.with_detach``); the plugin
    itself has no database-path variable anymore."""
    from tube_pkg import wiring

    assert not hasattr(wiring, "ENV_DB_PATH")


def test_rest_serves_new_code_after_files_change(tmp_path: Path) -> None:
    out = _run(
        tmp_path,
        """
        api, c = client()
        api._boot.CHECK_EVERY_S = 0.0
        out["before"] = status(c)
        gen1 = sys.modules["tube_pkg"]
        w1 = sys.modules["tube_pkg.wiring"]
        w1.bind_ctx("ctx-do-hermes")
        key = w1.home_key()
        db1 = w1.get_db()
        patch_status(4242)
        out["after"] = status(c)
        w2 = sys.modules["tube_pkg.wiring"]
        out["new_generation"] = sys.modules["tube_pkg"] is not gen1 and w2 is not w1
        out["ctx_carried"] = w2._CTX.get(key) == "ctx-do-hermes"
        out["old_state_cleared"] = not w1._DBS and not w1._GRAPHS and not w1._CTX
        try:
            db1.read("SELECT 1")
            out["old_db_closed"] = False
        except Exception:
            out["old_db_closed"] = True
        patch_status(77)
        out["again"] = status(c)
        """,
    )
    assert out["before"] != 4242
    assert out["after"] == 4242 and out["again"] == 77
    assert out["new_generation"] and out["ctx_carried"]
    assert out["old_state_cleared"] and out["old_db_closed"]


def test_a_route_added_by_an_update_answers_without_a_restart(tmp_path: Path) -> None:
    """The update brings a new REST route (new module + a new line in ``wiring.REST_ROUTES``):
    the router loaded before the update serves it on the next request, with its path params."""
    out = _run(
        tmp_path,
        """
        api, c = client()
        api._boot.CHECK_EVERY_S = 0.0
        status(c)
        out["before"] = c.get("/probe/abc").json()
        (PLUGIN / "api" / "probe.py").write_text(
            "def get_probe(body, query):\\n"
            "    return {'ok': True, 'data': {'name': query.get('name')}}\\n",
            encoding="utf-8",
        )
        wiring_py = PLUGIN / "wiring.py"
        wiring_py.write_text(
            wiring_py.read_text(encoding="utf-8")
            + "\\nREST_ROUTES = (*REST_ROUTES, RestRoute("
            "'GET', '/probe/{name}', 'tube_pkg.api.probe', 'get_probe', 'getProbe'))\\n",
            encoding="utf-8",
        )
        resp = c.get("/probe/abc")
        out["after_status"] = resp.status_code
        out["after"] = resp.json()
        out["old_routes_still_answer"] = c.get("/status").json()["ok"]
        """,
    )
    assert out["before"]["ok"] is False and out["before"]["error"]["code"] == "not_found"
    assert out["after_status"] == 200
    assert out["after"] == {"ok": True, "data": {"name": "abc"}}
    assert out["old_routes_still_answer"] is True


def test_unchanged_code_keeps_the_generation(tmp_path: Path) -> None:
    out = _run(
        tmp_path,
        """
        api, c = client()
        api._boot.CHECK_EVERY_S = 0.0
        status(c)
        gen1, w1 = sys.modules["tube_pkg"], sys.modules["tube_pkg.wiring"]
        for _ in range(5):
            status(c)
        out["same"] = sys.modules["tube_pkg"] is gen1 and sys.modules["tube_pkg.wiring"] is w1
        """,
    )
    assert out["same"]


def test_check_is_throttled_and_can_be_disabled(tmp_path: Path) -> None:
    out = _run(
        tmp_path,
        """
        api, c = client()
        # the window is set, not waited for: a slow machine must not walk out of it
        api._boot.CHECK_EVERY_S = 3600.0
        status(c)
        patch_status(4242)
        out["throttled"] = status(c)          # inside the window: still the old code
        out["forced"] = api._boot.refresh(force=True)
        out["after_force"] = status(c)
        os.environ["TUBE_NO_RELOAD"] = "1"
        patch_status(77)
        out["disabled"] = api._boot.refresh(force=True)
        out["after_disabled"] = status(c)
        """,
    )
    assert out["throttled"] != 4242
    assert out["forced"] is True and out["after_force"] == 4242
    assert out["disabled"] is False and out["after_disabled"] == 4242


def test_hermes_reexecuting_the_plugin_swaps_generation_for_old_closures(tmp_path: Path) -> None:
    """The gateway re-runs ``__init__.py`` when reloading the plugin; closures registered earlier
    (RPC, tools) and the ``plugin_api`` loaded earlier start using the new code."""
    out = _run(
        tmp_path,
        """
        api, c = client()                       # REST loaded first, never reloaded
        init1 = load("hermes_plugins.x", PLUGIN / "__init__.py")
        out["shared"] = init1._module("tube_pkg.wiring") is sys.modules["tube_pkg.wiring"]
        status(c)
        patch_status(4242)
        sys.modules.pop("hermes_plugins.x")     # what Hermes does on unload
        init2 = load("hermes_plugins.x", PLUGIN / "__init__.py")
        out["rest_after"] = status(c)           # no window wait: __init__ already swapped
        fn = init1._module("tube_pkg.api.status").get_status
        out["old_closure_sees_new"] = fn.__module__ == "tube_pkg.api.status" and (
            fn is sys.modules["tube_pkg.api.status"].get_status
        )
        out["one_wiring"] = init2._module("tube_pkg.wiring") is sys.modules["tube_pkg.wiring"]
        """,
    )
    assert out["shared"] and out["one_wiring"] and out["old_closure_sees_new"]
    assert out["rest_after"] == 4242


def test_generation_from_an_old_bootstrap_is_replaced(tmp_path: Path) -> None:
    """A process that already had ``tube_pkg`` from a version without reload (no fingerprint)."""
    out = _run(
        tmp_path,
        """
        import types
        legacy = types.ModuleType("tube_pkg")
        legacy.__path__ = [str(PLUGIN)]
        sys.modules["tube_pkg"] = legacy
        import tube_pkg.wiring as w1
        boot = load("_b", PLUGIN / "_bootstrap.py")
        out["replaced"] = boot.refresh(force=True)
        import tube_pkg.wiring as w2
        out["fresh"] = w2 is not w1 and hasattr(sys.modules["tube_pkg"], "__tube_fp__")
        out["stable"] = boot.refresh(force=True) is False
        """,
    )
    assert out["replaced"] and out["fresh"] and out["stable"]


@pytest.mark.parametrize("broken", ["shutdown", "fingerprint"])
def test_refresh_never_raises(tmp_path: Path, broken: str) -> None:
    out = _run(
        tmp_path,
        f"""
        api, c = client()
        api._boot.CHECK_EVERY_S = 0.0
        status(c)
        w1 = sys.modules["tube_pkg.wiring"]
        def boom(*a, **k):
            raise RuntimeError("broken")
        if {broken!r} == "shutdown":
            w1.shutdown = boom
            patch_status(4242)
            out["value"] = status(c)            # a broken old generation does not block the new one
        else:
            api._boot.fingerprint = boom
            patch_status(4242)
            out["value"] = status(c)            # no check: keep going with what is in memory
        """,
    )
    assert out["value"] == (4242 if broken == "shutdown" else out["value"])
    if broken == "fingerprint":
        assert out["value"] != 4242


@pytest.mark.skipif(os.name != "posix", reason="POSIX permissions")
def test_reload_refuses_code_writable_by_group_or_others(tmp_path: Path) -> None:
    """A ``.py`` (or a folder) of the plugin that group/others can write is not hot-loaded: the
    code in memory stays, one warning per change; fixing the permission lets the reload happen."""
    out = _run(
        tmp_path,
        """
        import logging, stat
        records = []
        class Grab(logging.Handler):
            def emit(self, r):
                records.append(r)
        logging.getLogger("tube_pkg").addHandler(Grab())
        api, c = client()
        before = status(c)
        target = PLUGIN / "api" / "status.py"
        patch_status(4242)
        os.chmod(target, 0o666)
        out["refused"] = api._boot.refresh(force=True)
        api._boot.refresh(force=True)
        out["value_refused"] = status(c) != 4242
        warn = [r.getMessage() for r in records if r.levelno >= logging.WARNING]
        out["warned_once"] = len([m for m in warn if "reload refused" in m]) == 1
        out["names_file"] = any("status.py" in m for m in warn)
        os.chmod(target, 0o644)
        os.chmod(PLUGIN / "core", 0o777)
        patch_status(77)
        out["dir_refused"] = api._boot.refresh(force=True) is False
        os.chmod(PLUGIN / "core", 0o755)
        out["fixed"] = api._boot.refresh(force=True)
        out["value_fixed"] = status(c)
        """,
    )
    assert out["refused"] is False and out["value_refused"]
    assert out["warned_once"] and out["names_file"]
    assert out["dir_refused"]
    assert out["fixed"] is True and out["value_fixed"] == 77


# R3SYS (plan B14, U06-F6, decision D5): the reload stays, but swaps only a complete, stable tree


def test_half_written_tree_not_swapped(tmp_path: Path) -> None:
    """``hermes plugins update`` is halfway through ``status.py``: calls keep the code in memory
    (no swap, one warning); once the file is whole, the next call swaps, and the log says so."""
    out = _run(
        tmp_path,
        """
        import logging
        records = []
        class Grab(logging.Handler):
            def emit(self, r):
                records.append(r)
        logging.getLogger("tube_pkg").addHandler(Grab())
        logging.getLogger("tube_pkg").setLevel(logging.INFO)
        api, c = client()
        api._boot.CHECK_EVERY_S = 0.0
        out["before"] = status(c)
        gen1 = sys.modules["tube_pkg"]
        target = PLUGIN / "api" / "status.py"
        whole = target.read_text(encoding="utf-8")
        target.write_text(whole + "\\n\\ndef get_status(body, query):\\n    env = _orig(", "utf-8")
        half = c.get("/status").json()
        out["half_ok"] = half.get("ok") is True and half["data"]["new_total"] == out["before"]
        out["half_same_generation"] = sys.modules["tube_pkg"] is gen1
        c.get("/status")
        warn = [r.getMessage() for r in records if r.levelno >= logging.WARNING]
        out["warned_once"] = len([m for m in warn if "status.py" in m]) == 1
        target.write_text(whole, "utf-8")
        patch_status(4242)
        out["after"] = status(c)
        out["swapped"] = sys.modules["tube_pkg"] is not gen1
        info = [r.getMessage() for r in records if r.levelno == logging.INFO]
        out["swap_logged"] = any("reload:" in m and "version" in m for m in info)
        """,
    )
    assert out["half_ok"] and out["half_same_generation"]
    assert out["warned_once"]
    assert out["after"] == 4242 and out["swapped"]
    assert out["swap_logged"]


def test_tree_still_changing_is_not_swapped(tmp_path: Path) -> None:
    """The fingerprint differs between the two reads (files still being written): no swap; the
    next check, once the tree is quiet, swaps."""
    out = _run(
        tmp_path,
        """
        api, c = client()
        api._boot.CHECK_EVERY_S = 0.0
        status(c)
        gen1 = sys.modules["tube_pkg"]
        real = api._boot.fingerprint
        ticks = iter(range(1000))
        api._boot.fingerprint = lambda: (*real(), next(ticks))  # never the same twice
        patch_status(4242)
        out["refused"] = api._boot.refresh(force=True)
        out["same_generation"] = sys.modules["tube_pkg"] is gen1
        api._boot.fingerprint = real
        out["quiet"] = api._boot.refresh(force=True)
        out["after"] = status(c)
        """,
    )
    assert out["refused"] is False and out["same_generation"]
    assert out["quiet"] is True and out["after"] == 4242


# V01-F6: the hot-reload race. A caller whose ``refresh()`` already returned (shortcut) must not
# import while another thread is between retiring the old generation and registering the new one,
# and the ``pre_llm_call`` hook never sleeps the settle pause itself.


def test_import_during_a_swap_waits_for_the_new_generation(tmp_path: Path) -> None:
    """Thread A passes ``refresh()`` (the shortcut), then is preempted; thread B swaps and stops
    right after ``tube_pkg*`` left ``sys.modules``. A's import must wait for the new generation,
    not fail with ``ModuleNotFoundError`` nor see a mix of generations."""
    out = _run(
        tmp_path,
        """
        import threading, time
        init1 = load("hermes_plugins.x", PLUGIN / "__init__.py")
        boot = init1._BOOT
        init1._module("tube_pkg.tools.catalog")
        gen1 = sys.modules["tube_pkg"]
        boot.CHECK_EVERY_S = 3600.0
        gen1.__tube_checked__ = time.monotonic()          # A takes the shortcut
        real_refresh, real_ensure = boot.refresh, boot.ensure
        popped, go = threading.Event(), threading.Event()

        def ensure_paused():
            if threading.current_thread().name == "B" and not popped.is_set():
                popped.set()                                # old generation gone, new not yet in
                go.wait(10)
            return real_ensure()

        def refresh_then_preempted(*a, **k):
            result = real_refresh(*a, **k)
            if threading.current_thread().name == "A":
                popped.wait(10)                             # preempted until B has popped
            return result

        boot.ensure = ensure_paused
        boot.refresh = refresh_then_preempted
        result = {}

        def run_a():
            try:
                mod = init1._module("tube_pkg.tools.catalog")
                result["mod"] = mod
            except Exception as exc:
                result["error"] = type(exc).__name__ + ": " + str(exc)

        a = threading.Thread(target=run_a, name="A")
        a.start()
        time.sleep(0.1)
        patch_status(4242)
        b = threading.Thread(target=lambda: real_refresh(force=True), name="B")
        b.start()
        popped.wait(10)
        time.sleep(0.3)                                     # A runs now, during the gap
        go.set()
        a.join(10)
        b.join(10)
        out["error"] = result.get("error")
        mod = result.get("mod")
        out["new_generation"] = sys.modules["tube_pkg"] is not gen1
        out["a_got_current"] = mod is not None and mod is sys.modules.get("tube_pkg.tools.catalog")
        """,
    )
    assert out["error"] is None
    assert out["new_generation"] and out["a_got_current"]


def test_hook_never_waits_for_the_settle_pause(tmp_path: Path) -> None:
    """A changed tree: ``pre_llm_call`` answers with the code in memory without sleeping
    ``SETTLE_S``, whether it is the one that saw the change or another caller is settling it;
    the next ordinary call swaps."""
    out = _run(
        tmp_path,
        """
        import threading, time
        init1 = load("hermes_plugins.x", PLUGIN / "__init__.py")
        boot = init1._BOOT
        hooks = {}

        class Ctx:
            def register_hook(self, name, fn):
                hooks[name] = fn

        init1._register_hook(Ctx())
        hook = hooks["pre_llm_call"]
        hook()
        gen1 = sys.modules["tube_pkg"]
        boot.CHECK_EVERY_S = 0.0
        boot.SETTLE_S = 2.0
        patch_status(4242)
        t0 = time.monotonic()
        hook()
        out["own_check_s"] = time.monotonic() - t0
        out["hook_kept_generation"] = sys.modules["tube_pkg"] is gen1
        settler = threading.Thread(target=lambda: init1._module("tube_pkg.wiring"))
        settler.start()
        time.sleep(0.3)                                     # the settler sleeps SETTLE_S now
        t0 = time.monotonic()
        hook()
        out["other_settling_s"] = time.monotonic() - t0
        settler.join(10)
        out["swapped_by_ordinary_call"] = sys.modules["tube_pkg"] is not gen1
        """,
    )
    assert out["own_check_s"] < 1.0 and out["hook_kept_generation"]
    assert out["other_settling_s"] < 1.0
    assert out["swapped_by_ordinary_call"]
