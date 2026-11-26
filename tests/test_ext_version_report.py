"""The extension reports the version it is running; the Desktop sees it per device.

- ``GET /ext/state?v=N.N.N`` (the ``version`` of the extension's ``manifest.json``) stores, per
  device, the last version reported and when (``meta``, JSON); a malformed ``v`` is ignored, never
  an error, and an extension that sends nothing keeps working;
- ``GET /devices`` answers ``ext_version`` for every item (``null`` when the browser never told);
- revoking a device clears what it reported;
- ``GET /extension/setup`` keeps answering ``bundled_version``, the version the plugin ships, so the
  Desktop can tell when the browser runs an older copy than the one Hermes just wrote.
"""

from __future__ import annotations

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


def test_the_reported_version_shows_up_per_device(
    env: BrowserEnv, auth: core_devices.DeviceAuthImpl
) -> None:
    chrome = _pair(auth, "Chrome")
    edge = _pair(auth, "Edge")
    assert _state(env, chrome, {"v": "0.2.0"})["ok"] is True
    listed = _listed(auth)
    assert listed[chrome.id]["ext_version"] == "0.2.0"
    assert "ext_version" in listed[edge.id] and listed[edge.id]["ext_version"] is None
    assert auth.list()[0].ext_version == "0.2.0"


def test_what_is_stored_and_when(env: BrowserEnv, auth: core_devices.DeviceAuthImpl) -> None:
    chrome = _pair(auth, "Chrome")
    _state(env, chrome, {"v": "0.2.0"})
    row = env.db.query_one(
        "SELECT value FROM meta WHERE key = ?", (core_devices.META_EXT_VERSIONS,)
    )
    assert json.loads(row["value"]) == {chrome.id: {"version": "0.2.0", "at": env.clock.now()}}


def test_a_newer_version_replaces_the_old_one(
    env: BrowserEnv, auth: core_devices.DeviceAuthImpl
) -> None:
    chrome = _pair(auth, "Chrome")
    _state(env, chrome, {"v": "0.2.0"})
    env.clock.tick(30)
    _state(env, chrome, {"v": "0.2.1"})
    assert _listed(auth)[chrome.id]["ext_version"] == "0.2.1"
    stored = core_devices.ext_versions(env.db)[chrome.id]
    assert stored == {"version": "0.2.1", "at": env.clock.now()}


def test_the_same_version_is_not_rewritten_on_every_read(
    env: BrowserEnv, auth: core_devices.DeviceAuthImpl
) -> None:
    chrome = _pair(auth, "Chrome")
    _state(env, chrome, {"v": "0.2.0"})
    first = env.clock.now()
    env.clock.tick(30)
    _state(env, chrome, {"v": "0.2.0"})
    assert core_devices.ext_versions(env.db)[chrome.id]["at"] == first
    env.clock.tick(core_devices.EXT_VERSION_REFRESH_S)
    _state(env, chrome, {"v": "0.2.0"})
    assert core_devices.ext_versions(env.db)[chrome.id]["at"] == env.clock.now()


@pytest.mark.parametrize(
    "bad",
    ["", "abc", "0.2", "0.2.0.1", "v0.2.0", "0.2.0-beta", " 0.2.0", "1.2.3; x", "9" * 30 + ".0.0"],
)
def test_a_malformed_version_is_ignored(
    env: BrowserEnv, auth: core_devices.DeviceAuthImpl, bad: str
) -> None:
    chrome = _pair(auth, "Chrome")
    _state(env, chrome, {"v": "0.2.0"})
    out = _state(env, chrome, {"v": bad})
    assert out["ok"] is True, out
    assert _listed(auth)[chrome.id]["ext_version"] == "0.2.0"


def test_an_extension_that_sends_nothing_still_reads_the_state(
    env: BrowserEnv, auth: core_devices.DeviceAuthImpl
) -> None:
    chrome = _pair(auth, "Chrome")
    assert _state(env, chrome, {})["ok"] is True
    assert _listed(auth)[chrome.id]["ext_version"] is None
    assert (
        env.db.query_one("SELECT value FROM meta WHERE key = ?", (core_devices.META_EXT_VERSIONS,))
        is None
    )


def test_a_broken_record_never_fails_the_state(
    env: BrowserEnv, auth: core_devices.DeviceAuthImpl
) -> None:
    chrome = _pair(auth, "Chrome")
    env.db.execute(
        "INSERT INTO meta (key, value) VALUES (?, ?)", (core_devices.META_EXT_VERSIONS, "{nope")
    )
    assert _state(env, chrome, {"v": "0.2.0"})["ok"] is True
    assert _listed(auth)[chrome.id]["ext_version"] == "0.2.0"


def test_revoking_a_device_clears_its_version(
    env: BrowserEnv, auth: core_devices.DeviceAuthImpl
) -> None:
    chrome = _pair(auth, "Chrome")
    edge = _pair(auth, "Edge")
    _state(env, chrome, {"v": "0.2.0"})
    _state(env, edge, {"v": "0.2.1"})
    assert auth.revoke(chrome.id) is True
    assert set(core_devices.ext_versions(env.db)) == {edge.id}
    assert _listed(auth)[edge.id]["ext_version"] == "0.2.1"


def test_a_revoked_device_reporting_late_stores_nothing(
    env: BrowserEnv, auth: core_devices.DeviceAuthImpl
) -> None:
    chrome = _pair(auth, "Chrome")
    auth.revoke(chrome.id)
    _state(env, chrome, {"v": "0.2.0"})  # a request already past the token check
    assert core_devices.ext_versions(env.db) == {}
