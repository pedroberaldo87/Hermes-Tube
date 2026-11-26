"""The extension reports the build stamp it runs next to its version; the Desktop sees it per
device and compares it with the stamp of the copy the plugin ships.

- ``GET /ext/state?v=N.N.N&b=<64 hex>``: ``b`` is the stamp compiled into the extension's service
  worker. It is stored with the version, per device, in the same ``meta`` record and with the same
  lifetime (cleared on revoke). A malformed ``b`` is ignored like an absent one, never an error; an
  extension that sends none keeps working;
- ``GET /devices`` answers ``ext_build`` on every item (``null`` when never reported);
- ``GET /extension/setup`` answers ``bundled_build`` next to ``bundled_version``; the write
  (``POST /extension/setup``) answers the ``build`` it wrote next to the ``version``.
"""

from __future__ import annotations

import importlib
import json
from pathlib import Path
from typing import Any

import pytest
from _browser_env import BrowserEnv, Settings, make_env

from tube_pkg import wiring
from tube_pkg.api import pair as api_pair
from tube_pkg.core import devices as core_devices
from tube_pkg.core import types as T
from tube_pkg.ext import state as ext_state

setup_mod = importlib.import_module("tube_pkg.core.extension_setup")
api_extension = importlib.import_module("tube_pkg.api.extension")

STAMP_A = "a" * 64
STAMP_B = "0123456789abcdef" * 4


class _Sync:
    def __init__(self, clock: Any) -> None:
        self.clock = clock

    def ext_state(self, device_id: str | None = None) -> T.ExtState:
        return T.ExtState(
            0, (), (), 0, 0, True, False, False, False, False,
            device_id=device_id, server_time=self.clock.now(),
        )  # fmt: skip


@pytest.fixture
def env(tmp_path: Path):
    e = make_env(tmp_path)
    yield e
    e.db.close()


@pytest.fixture
def auth(env: BrowserEnv, monkeypatch: pytest.MonkeyPatch) -> core_devices.DeviceAuthImpl:
    real = core_devices.DeviceAuthImpl(db=env.db, settings=Settings(), clock=env.clock)
    monkeypatch.setattr(wiring, "get_devices", lambda: real)
    return real


def _pair(auth: core_devices.DeviceAuthImpl, name: str) -> T.Device:
    code = auth.start_pairing()
    return auth.complete_pairing(code.code, name).device


def _state(env: BrowserEnv, device: T.Device, query: dict[str, str]) -> dict[str, Any]:
    out = ext_state.get_state(
        device, None, query, sync=_Sync(env.clock), taxonomy=env.taxonomy, db=env.db
    )
    return T.to_jsonable(out)


def _listed(auth: core_devices.DeviceAuthImpl) -> dict[str, Any]:
    out = T.to_jsonable(api_pair.get_devices(None, {}))
    assert out["ok"] is True, out
    return {d["id"]: d for d in out["data"]["items"]}


def _stored(env: BrowserEnv) -> Any:
    row = env.db.query_one(
        "SELECT value FROM meta WHERE key = ?", (core_devices.META_EXT_VERSIONS,)
    )
    return None if row is None else json.loads(row["value"])


# ----------------------------------------------------------------- GET /ext/state?b= → GET /devices


def test_the_reported_stamp_shows_up_per_device(
    env: BrowserEnv, auth: core_devices.DeviceAuthImpl
) -> None:
    chrome = _pair(auth, "Chrome")
    edge = _pair(auth, "Edge")
    assert _state(env, chrome, {"v": "0.2.1", "b": STAMP_A})["ok"] is True
    listed = _listed(auth)
    assert listed[chrome.id]["ext_version"] == "0.2.1"
    assert listed[chrome.id]["ext_build"] == STAMP_A
    assert "ext_build" in listed[edge.id] and listed[edge.id]["ext_build"] is None
    assert auth.list()[0].ext_build == STAMP_A


def test_the_stamp_is_stored_with_the_version(
    env: BrowserEnv, auth: core_devices.DeviceAuthImpl
) -> None:
    chrome = _pair(auth, "Chrome")
    _state(env, chrome, {"v": "0.2.1", "b": STAMP_A})
    assert _stored(env) == {
        chrome.id: {"version": "0.2.1", "at": env.clock.now(), "build": STAMP_A}
    }


def test_other_files_under_the_same_number_are_stored_at_once(
    env: BrowserEnv, auth: core_devices.DeviceAuthImpl
) -> None:
    """The same version with another stamp is a new report (the browser reloaded other files): it
    is not held back by the pause that keeps the same report from being rewritten every 30 s."""
    chrome = _pair(auth, "Chrome")
    _state(env, chrome, {"v": "0.2.1", "b": STAMP_A})
    env.clock.tick(30)
    _state(env, chrome, {"v": "0.2.1", "b": STAMP_B})
    assert _listed(auth)[chrome.id]["ext_build"] == STAMP_B
    first = env.clock.now()
    env.clock.tick(30)
    _state(env, chrome, {"v": "0.2.1", "b": STAMP_B})
    assert core_devices.ext_versions(env.db)[chrome.id]["at"] == first


@pytest.mark.parametrize(
    "bad",
    [
        "",
        "A" * 64,
        "a" * 63,
        "a" * 65,
        "g" * 64,
        " " + "a" * 63,
        "a" * 64 + "\n",
        "0" * 64,
        "tube-ext-build:" + "a" * 64,
    ],
)
def test_a_malformed_stamp_is_ignored(
    env: BrowserEnv, auth: core_devices.DeviceAuthImpl, bad: str
) -> None:
    chrome = _pair(auth, "Chrome")
    out = _state(env, chrome, {"v": "0.2.1", "b": bad})
    assert out["ok"] is True, out
    listed = _listed(auth)[chrome.id]
    assert listed["ext_version"] == "0.2.1"
    assert listed["ext_build"] is None
    assert "build" not in _stored(env)[chrome.id]


def test_no_stamp_keeps_ext_build_null(env: BrowserEnv, auth: core_devices.DeviceAuthImpl) -> None:
    chrome = _pair(auth, "Chrome")
    assert _state(env, chrome, {"v": "0.2.1"})["ok"] is True
    assert _listed(auth)[chrome.id]["ext_build"] is None
    assert _stored(env) == {chrome.id: {"version": "0.2.1", "at": env.clock.now()}}
    assert _state(env, chrome, {})["ok"] is True
    assert _listed(auth)[chrome.id]["ext_build"] is None


def test_a_browser_that_stops_sending_a_stamp_has_none(
    env: BrowserEnv, auth: core_devices.DeviceAuthImpl
) -> None:
    """A report says what the browser runs now: one without a stamp (an extension older than the
    stamp, loaded again) does not keep the stamp of the copy it ran before."""
    chrome = _pair(auth, "Chrome")
    _state(env, chrome, {"v": "0.2.1", "b": STAMP_A})
    env.clock.tick(30)
    _state(env, chrome, {"v": "0.2.1"})
    assert _listed(auth)[chrome.id]["ext_build"] is None


def test_a_stamp_without_a_version_is_ignored(
    env: BrowserEnv, auth: core_devices.DeviceAuthImpl
) -> None:
    chrome = _pair(auth, "Chrome")
    assert _state(env, chrome, {"b": STAMP_A})["ok"] is True
    assert _stored(env) is None
    assert _listed(auth)[chrome.id]["ext_build"] is None


def test_a_record_written_before_the_stamp_still_reads(
    env: BrowserEnv, auth: core_devices.DeviceAuthImpl
) -> None:
    chrome = _pair(auth, "Chrome")
    env.db.execute(
        "INSERT INTO meta (key, value) VALUES (?, ?)",
        (
            core_devices.META_EXT_VERSIONS,
            json.dumps({chrome.id: {"version": "0.2.0", "at": 5, "build": "nope"}}),
        ),
    )
    listed = _listed(auth)[chrome.id]
    assert listed["ext_version"] == "0.2.0" and listed["ext_build"] is None


def test_revoking_a_device_clears_its_stamp(
    env: BrowserEnv, auth: core_devices.DeviceAuthImpl
) -> None:
    chrome = _pair(auth, "Chrome")
    edge = _pair(auth, "Edge")
    _state(env, chrome, {"v": "0.2.1", "b": STAMP_A})
    _state(env, edge, {"v": "0.2.1", "b": STAMP_B})
    assert auth.revoke(chrome.id) is True
    assert set(core_devices.ext_versions(env.db)) == {edge.id}
    assert _listed(auth)[edge.id]["ext_build"] == STAMP_B
    # paired again: nothing of the revoked device comes back
    again = _pair(auth, "Chrome")
    assert _listed(auth)[again.id]["ext_build"] is None


# ----------------------------------------------------------------- GET/POST /extension/setup


def _bundle(root: Path, stamp: str | None) -> Path:
    files = {
        "manifest.json": json.dumps(
            {"manifest_version": 3, "name": "HermesTube", "version": "0.2.1"}
        ),
        "background.js": "// background\n"
        + (f"const b = 'tube-ext-build:{stamp}'\n" if stamp else ""),
        "popup/index.html": "<!doctype html><title>x</title>\n",
    }
    for rel, text in files.items():
        path = root / rel
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(text, encoding="utf-8")
    return root


@pytest.fixture
def wired(monkeypatch: pytest.MonkeyPatch, tmp_path: Path) -> Path:
    from test_extension_setup import FakeLauncher

    home = tmp_path / "home"
    home.mkdir()
    launcher = FakeLauncher()
    monkeypatch.setattr(setup_mod, "default_home", lambda: home)
    monkeypatch.setattr(setup_mod, "current_platform", lambda: "macos")
    monkeypatch.setattr(setup_mod, "default_launcher", lambda: launcher)
    monkeypatch.setattr(setup_mod, "apps_allowed", lambda: False)
    monkeypatch.setattr(setup_mod, "apps_home", lambda: home)
    return home


def test_setup_answers_the_shipped_stamp(
    wired: Path, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    root = _bundle(tmp_path / "shipped", STAMP_B)
    monkeypatch.setattr(setup_mod, "bundle_root", lambda: root)
    data = api_extension.get_extension_setup(None, {})["data"]
    assert data["bundled_version"] == "0.2.1"
    assert data["bundled_build"] == STAMP_B
    written = api_extension.post_extension_setup({}, {})["data"]
    assert written["version"] == "0.2.1" and written["build"] == STAMP_B
    again = api_extension.post_extension_setup({"open_folder": False}, {})["data"]
    assert again["action"] == "unchanged" and again["build"] == STAMP_B


def test_setup_without_a_stamp_answers_null(
    wired: Path, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    root = _bundle(tmp_path / "shipped", None)
    monkeypatch.setattr(setup_mod, "bundle_root", lambda: root)
    data = api_extension.get_extension_setup(None, {})["data"]
    assert data["bundled_version"] == "0.2.1" and data["bundled_build"] is None
    assert api_extension.post_extension_setup({}, {})["data"]["build"] is None
    monkeypatch.setattr(setup_mod, "bundle_root", lambda: tmp_path / "missing")
    data = api_extension.get_extension_setup(None, {})["data"]
    assert data["bundled_version"] is None and data["bundled_build"] is None


def test_a_folder_with_a_newer_version_answers_no_stamp(
    wired: Path, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    """The plugin never downgrades the folder, so it holds files the plugin does not ship: the
    write answers their version and no stamp (the bundle's stamp would be a claim about other
    files, and the Reload step would wait for a stamp that browser never reports)."""
    newer = _bundle(tmp_path / "newer", STAMP_A)
    (newer / "manifest.json").write_text(
        json.dumps({"manifest_version": 3, "name": "HermesTube", "version": "0.3.0"}),
        encoding="utf-8",
    )
    monkeypatch.setattr(setup_mod, "bundle_root", lambda: newer)
    assert api_extension.post_extension_setup({}, {})["data"]["version"] == "0.3.0"
    shipped = _bundle(tmp_path / "shipped", STAMP_B)
    monkeypatch.setattr(setup_mod, "bundle_root", lambda: shipped)
    out = api_extension.post_extension_setup({"open_folder": False}, {})["data"]
    assert out["action"] == "unchanged"
    assert out["version"] == "0.3.0"
    assert out["build"] is None
