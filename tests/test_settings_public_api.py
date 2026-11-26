"""Plugin settings go through the public ``ctx.get_config`` / ``ctx.set_config`` (plan A7, A8).

- writing a setting calls ``ctx.set_config(key, value)`` once and nothing in
  ``hermes_cli.config`` (no ``save_config``, ``read_user_config_raw``, ``is_managed``);
- reading uses ``ctx.get_config`` while the calling profile is the stored one;
- the plugin never sets core's ``HERMES_HOME`` override (``hermes_constants``);
- two profiles in one process: each ``Settings`` reads and writes its own profile, even when a
  thread runs under the other (launch) profile. Hermes resolves the profile of
  ``ctx.get_config``/``ctx.set_config`` from ``get_hermes_home()`` at call time
  (``hermes_cli/plugins_context.py`` at v0.23.1), so the real ``PluginContext`` is used here.
"""

from __future__ import annotations

import importlib
import json
import logging
import threading
from pathlib import Path
from typing import Any

import pytest
import yaml

from tube_pkg._id import PLUGIN_ID
from tube_pkg.core.types import SETTINGS_DEFAULTS

settings_mod = importlib.import_module("tube_pkg.adapters.settings")


class RecordingCtx:
    """``ctx`` with only the config pair, recording every call."""

    def __init__(self, config: dict[str, Any] | None = None) -> None:
        self.config = dict(config or {})
        self.sets: list[tuple[str, Any]] = []
        self.gets: list[str] = []

    def get_config(self, key: str, default: Any = None) -> Any:
        self.gets.append(key)
        return self.config.get(key, default)

    def set_config(self, key: str, value: Any) -> None:
        self.sets.append((key, value))
        self.config[key] = value


def _profile(root: Path, name: str, settings: dict[str, Any]) -> Path:
    home = root / name
    home.mkdir(parents=True)
    cfg = {"plugins": {"entries": {PLUGIN_ID: {"settings": settings}}}}
    (home / "config.yaml").write_text(yaml.safe_dump(cfg), encoding="utf-8")
    return home


def _file_settings(home: Path) -> dict[str, Any]:
    data = yaml.safe_load((home / "config.yaml").read_text(encoding="utf-8")) or {}
    return data["plugins"]["entries"][PLUGIN_ID]["settings"]


@pytest.fixture
def no_core_config_writer(monkeypatch: pytest.MonkeyPatch) -> list[str]:
    """Every ``hermes_cli.config`` function the old writer used explodes when called."""
    config = pytest.importorskip("hermes_cli.config")
    called: list[str] = []
    for name in ("save_config", "read_user_config_raw", "is_managed", "load_config_readonly"):

        def boom(*args: Any, _name: str = name, **kwargs: Any) -> Any:
            called.append(_name)
            raise AssertionError(f"hermes_cli.config.{_name} called by the plugin")

        monkeypatch.setattr(config, name, boom)
    return called


@pytest.fixture
def no_home_override(monkeypatch: pytest.MonkeyPatch) -> list[str]:
    """``set_hermes_home_override`` / ``reset_hermes_home_override`` explode when called."""
    constants = pytest.importorskip("hermes_constants")
    called: list[str] = []
    for name in ("set_hermes_home_override", "reset_hermes_home_override"):

        def boom(*args: Any, _name: str = name, **kwargs: Any) -> Any:
            called.append(_name)
            raise AssertionError(f"hermes_constants.{_name} called by the plugin")

        monkeypatch.setattr(constants, name, boom)
    return called


def test_save_goes_through_ctx_set_config(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, no_core_config_writer: list[str]
) -> None:
    home = _profile(tmp_path, "p", {"language": "pt-BR"})
    monkeypatch.setenv("HERMES_HOME", str(home))  # the calling profile is the stored one
    ctx = RecordingCtx()
    settings = settings_mod.build(ctx=ctx, home=home)
    settings.set("language", "en")
    assert ctx.sets == [("language", "en")]
    assert no_core_config_writer == []
    assert settings.get("language") == "en"


def test_read_goes_through_ctx_get_config(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, no_core_config_writer: list[str]
) -> None:
    home = _profile(tmp_path, "p", {"rss_interval_min": 15})
    monkeypatch.setenv("HERMES_HOME", str(home))
    ctx = RecordingCtx({"rss_interval_min": 45})
    settings = settings_mod.build(ctx=ctx, home=home)
    assert settings.get("rss_interval_min") == 45  # ctx is the source, not the file
    assert "rss_interval_min" in ctx.gets
    assert no_core_config_writer == []


def test_managed_refusal_comes_from_core(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    """Core's ``save_plugin_setting`` refuses managed installs; the refusal reaches the caller."""
    home = _profile(tmp_path, "p", {})
    monkeypatch.setenv("HERMES_HOME", str(home))

    class ManagedCtx(RecordingCtx):
        def set_config(self, key: str, value: Any) -> None:
            raise PermissionError("Plugin settings cannot be changed in a managed install")

    settings = settings_mod.build(ctx=ManagedCtx(), home=home)
    with pytest.raises(PermissionError):
        settings.set("language", "en")
    assert settings.get("language") == "auto"  # nothing kept as if it had been saved


def test_no_hermes_home_override(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, no_home_override: list[str]
) -> None:
    home = _profile(tmp_path, "p", {"rss_interval_min": 15})
    monkeypatch.setenv("HERMES_HOME", str(home))
    ctx = RecordingCtx({"rss_interval_min": 20})
    settings = settings_mod.build(ctx=ctx, home=home)
    assert settings.get("rss_interval_min") == 20
    settings.set("rss_interval_min", 25)
    assert settings.snapshot().rss_interval_min == 25
    # a thread under another profile falls back to the stored profile's own file, read-only
    other = _profile(tmp_path, "other", {})
    monkeypatch.setenv("HERMES_HOME", str(other))
    assert settings.get("rss_interval_min") == 15
    assert no_home_override == []


def test_hermes_language_without_home_override(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, no_home_override: list[str]
) -> None:
    """``core/lang`` reads ``display.language`` of the given profile without pinning core's
    profile: through ``load_config_readonly`` when it is the calling one, else its own file."""
    lang = importlib.import_module("tube_pkg.core.lang")
    a = tmp_path / "a"
    a.mkdir()
    (a / "config.yaml").write_text("display:\n  language: pt-BR\n", encoding="utf-8")
    other = tmp_path / "other"
    other.mkdir()
    (other / "config.yaml").write_text("display:\n  language: en\n", encoding="utf-8")
    monkeypatch.setenv("HERMES_HOME", str(a))
    assert lang.hermes_language(a) == "pt-BR"
    monkeypatch.setenv("HERMES_HOME", str(other))  # a thread under another profile
    assert lang.hermes_language(a) == "pt-BR"
    assert lang.hermes_language(other) == "en"
    assert no_home_override == []


def test_settings_follow_calling_profile(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, no_home_override: list[str]
) -> None:
    """Two profiles in one process, each with its own ``ctx`` (one per ``register(ctx)``)."""
    plugins = pytest.importorskip("hermes_cli.plugins")
    manifest_mod = pytest.importorskip("hermes_cli.plugins_manifest")
    a = _profile(tmp_path, "a", {"language": "pt-BR", "rss_interval_min": 10})
    b = _profile(tmp_path, "b", {"language": "en", "rss_interval_min": 20})
    ctx_a = plugins.PluginContext(manifest_mod.PluginManifest(name=PLUGIN_ID), None)
    ctx_b = plugins.PluginContext(manifest_mod.PluginManifest(name=PLUGIN_ID), None)
    sa = settings_mod.build(ctx=ctx_a, home=a)
    sb = settings_mod.build(ctx=ctx_b, home=b)

    # a request of profile A
    monkeypatch.setenv("HERMES_HOME", str(a))
    assert sa.get("language") == "pt-BR"
    sa.set("rss_interval_min", 45)
    # a request of profile B
    monkeypatch.setenv("HERMES_HOME", str(b))
    assert sb.get("language") == "en"
    sb.set("rss_interval_min", 15)
    assert _file_settings(a)["rss_interval_min"] == 45
    assert _file_settings(b)["rss_interval_min"] == 15

    # a bare thread of a multiplexed gateway runs under the launch profile (A)
    monkeypatch.setenv("HERMES_HOME", str(a))
    seen: dict[str, Any] = {}

    def worker() -> None:
        seen["b"] = sb.get("rss_interval_min")
        seen["a"] = sa.get("rss_interval_min")
        try:
            sb.set("rss_interval_min", 99)
        except PermissionError as exc:
            seen["refused"] = str(exc)

    t = threading.Thread(target=worker)
    t.start()
    t.join(10)
    assert seen["b"] == 15 and seen["a"] == 45
    assert "refused" in seen  # never written into the wrong profile
    assert _file_settings(a)["rss_interval_min"] == 45
    assert _file_settings(b)["rss_interval_min"] == 15
    assert no_home_override == []


class WireCtx:
    """``ctx.get_config`` as the plugin host serves it: the arguments and the result cross Hermes'
    own wire codec (``hermes_cli.plugin_host_wire``; ``plugin_host_child._send_call`` encodes the
    arguments, the parent decodes them, and its answer comes back through ``encode``/``decode``)."""

    def __init__(self, wire: Any, config: dict[str, Any] | None = None) -> None:
        self.wire = wire
        self.config = dict(config or {})
        self.calls = 0

    def _parent_get_config(self, key: str, default: Any = None) -> Any:
        return self.config.get(key, default)

    def get_config(self, *args: Any, **kwargs: Any) -> Any:
        self.calls += 1
        w = self.wire
        sent = w.encode([list(args), dict(kwargs)], lambda _obj: None)  # child → parent
        p_args, p_kwargs = w.decode(json.loads(json.dumps(sent)))
        answer = self._parent_get_config(*p_args, **p_kwargs)
        back = json.loads(json.dumps(w.encode(answer)))  # parent → child
        return w.decode(back, lambda _ref: w.Opaque("object"))


def test_host_rpc_round_trip_keeps_defaults_quiet(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, caplog: pytest.LogCaptureFixture
) -> None:
    """V01-F2: an ``object()`` default does not survive the plugin-host wire (it comes back as a
    fresh ``Opaque``), so an unset key must be read with no default and ``None`` taken as unset."""
    wire = pytest.importorskip("hermes_cli.plugin_host_wire")
    home = _profile(tmp_path, "p", {})
    monkeypatch.setenv("HERMES_HOME", str(home))
    ctx = WireCtx(wire, {"rss_interval_min": 45})
    settings = settings_mod.build(ctx=ctx, home=home)
    with caplog.at_level(logging.WARNING):
        snap = settings.snapshot()
    expected = dict(SETTINGS_DEFAULTS, rss_interval_min=45)
    assert {k: getattr(snap, k) for k in SETTINGS_DEFAULTS} == expected
    assert [r.getMessage() for r in caplog.records if r.levelno >= logging.WARNING] == []
