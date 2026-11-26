"""Child processes get a minimal environment (plan A1, finding U01-F1).

The browser and ``xdg-open``/``explorer`` are programs the plugin does not own. They must not
receive the gateway's environment (provider keys, bot tokens). Covers:

- ``SystemLauncher.run`` / ``.spawn`` (``core/extension_setup.py``) pass ``env=``, with ``PATH``
  and without any secret;
- ``core/child_env.minimal_env``: the allowlist per platform, copied only when set, never the
  secrets, the caller's mapping left as it was.

The real programs never run here: ``subprocess.run`` / ``Popen`` are replaced by recorders.
"""

from __future__ import annotations

import importlib
import os
from collections.abc import Mapping
from types import ModuleType
from typing import Any

import pytest

from tube_pkg.core import extension_setup as setup_mod

SENTINEL = "sentinel-provider-key-A1"
SECRETS = {
    "OPENAI_API_KEY": SENTINEL,
    "OPENROUTER_API_KEY": SENTINEL + "-or",
    "ANTHROPIC_API_KEY": SENTINEL + "-an",
    "TELEGRAM_BOT_TOKEN": SENTINEL + "-tg",
}

# Every name any platform may keep (the union). Written here on its own, not read from the module
# under test, so a wider allowlist there fails this test.
SAFE_NAMES = {
    "PATH",
    "HOME",
    "USER",
    "LOGNAME",
    "LANG",
    "TMPDIR",
    "TZ",
    # Linux desktop session
    "DISPLAY",
    "WAYLAND_DISPLAY",
    "XAUTHORITY",
    "XDG_RUNTIME_DIR",
    "XDG_DATA_DIRS",
    "XDG_CONFIG_DIRS",
    "XDG_CONFIG_HOME",
    "XDG_DATA_HOME",
    "XDG_CACHE_HOME",
    "XDG_CURRENT_DESKTOP",
    "XDG_SESSION_TYPE",
    "DESKTOP_SESSION",
    "DBUS_SESSION_BUS_ADDRESS",
    # WSL interop
    "WSL_DISTRO_NAME",
    "WSL_INTEROP",
    "WSLENV",
    # Windows
    "SYSTEMROOT",
    "SYSTEMDRIVE",
    "WINDIR",
    "TEMP",
    "TMP",
    "USERPROFILE",
    "HOMEDRIVE",
    "HOMEPATH",
    "APPDATA",
    "LOCALAPPDATA",
    "PATHEXT",
    "COMSPEC",
}


def _safe(name: str) -> bool:
    up = name.upper()
    return up in SAFE_NAMES or up.startswith("LC_") or up.startswith("PROGRAMFILES")


def _child_env_module() -> ModuleType:
    return importlib.import_module("tube_pkg.core.child_env")


@pytest.fixture
def leaky_environ(monkeypatch: pytest.MonkeyPatch) -> None:
    """The gateway's environment as it often is: secrets next to the ordinary variables."""
    for name, value in SECRETS.items():
        monkeypatch.setenv(name, value)
    monkeypatch.setenv("PATH", "/usr/bin:/bin")
    monkeypatch.setenv("HOME", "/opt/someone")
    monkeypatch.setenv("LANG", "en_US.UTF-8")


def _assert_minimal(kwargs: Mapping[str, Any]) -> None:
    assert "env" in kwargs, "child started without env=: it inherits the whole gateway environment"
    env = kwargs["env"]
    assert isinstance(env, dict)
    assert env.get("PATH") == "/usr/bin:/bin"
    assert env.get("HOME") == "/opt/someone"
    assert SENTINEL not in " ".join(env.values())
    assert not set(SECRETS) & set(env)
    outside = sorted(k for k in env if not _safe(k))
    assert outside == [], f"names outside the allowlist: {outside}"


# =========================================================================== the runners


def test_launcher_children_get_no_provider_keys(
    monkeypatch: pytest.MonkeyPatch, leaky_environ: None
) -> None:
    seen: list[dict[str, Any]] = []

    class Done:
        returncode = 0

    class Proc:
        def wait(self, timeout: float) -> int:
            raise setup_mod.subprocess.TimeoutExpired("x", timeout)

    def fake_run(argv: Any, **kw: Any) -> Any:
        seen.append(kw)
        return Done()

    def fake_popen(argv: Any, **kw: Any) -> Any:
        seen.append(kw)
        return Proc()

    monkeypatch.setattr(setup_mod.subprocess, "run", fake_run)
    monkeypatch.setattr(setup_mod.subprocess, "Popen", fake_popen)
    launcher = setup_mod.SystemLauncher()
    assert launcher.run(["/usr/bin/open", "-R", "/x"], timeout=2.5) == 0
    assert launcher.spawn(["/usr/bin/chromium", "chrome://extensions"], 0.5) is True
    assert len(seen) == 2
    for kw in seen:
        _assert_minimal(kw)
        assert kw.get("shell", False) is False


def test_runners_read_the_environment_at_call_time(
    monkeypatch: pytest.MonkeyPatch, leaky_environ: None
) -> None:
    """A variable set after import (a new ``PATH``) reaches the next child."""
    seen: list[dict[str, Any]] = []

    class Done:
        returncode = 0

    def fake_run(argv: Any, **kw: Any) -> Any:
        seen.append(kw)
        return Done()

    monkeypatch.setattr(setup_mod.subprocess, "run", fake_run)
    monkeypatch.setenv("PATH", "/opt/new/bin")
    setup_mod.SystemLauncher().run(["/usr/bin/open", "-R", "/x"], timeout=2.5)
    assert seen[0]["env"]["PATH"] == "/opt/new/bin"


# =========================================================================== minimal_env


BASE = {
    "PATH": "/usr/bin",
    "HOME": "/opt/a",
    "USER": "a",
    "LOGNAME": "a",
    "LANG": "C.UTF-8",
    "LC_ALL": "C.UTF-8",
    "LC_CTYPE": "C.UTF-8",
    "TMPDIR": "/tmp/a",
    "TZ": "UTC",
    "DISPLAY": ":0",
    "WAYLAND_DISPLAY": "wayland-0",
    "XAUTHORITY": "/opt/a/.Xauthority",
    "XDG_RUNTIME_DIR": "/run/user/1000",
    "XDG_CURRENT_DESKTOP": "GNOME",
    "DBUS_SESSION_BUS_ADDRESS": "unix:path=/run/user/1000/bus",
    "WSL_DISTRO_NAME": "Ubuntu",
    "WSL_INTEROP": "/run/WSL/1_interop",
    "WSLENV": "WT_SESSION:WT_PROFILE_ID",
    "SYSTEMROOT": "C:\\Windows",
    "COMSPEC": "C:\\Windows\\system32\\cmd.exe",
    "PROGRAMFILES": "C:\\Program Files",
    "PROGRAMFILES(X86)": "C:\\Program Files (x86)",
    "LCX": "not a locale",
    "LC": "not a locale",
    "PYTHONPATH": "/somewhere",
    "LD_PRELOAD": "/evil.so",
    "HERMES_HOME": "/opt/a/.hermes",
    **SECRETS,
}


def test_minimal_env_drops_secrets_on_every_platform() -> None:
    ce = _child_env_module()
    for system in ("linux", "darwin", "win32"):
        env = ce.minimal_env(environ=BASE, system=system)
        assert not set(SECRETS) & set(env), system
        assert SENTINEL not in " ".join(env.values()), system
        for name in ("PYTHONPATH", "LD_PRELOAD", "HERMES_HOME", "LCX", "LC"):
            assert name not in env, (system, name)
        assert env["PATH"] == "/usr/bin"
        assert all(_safe(k) for k in env), system


def test_minimal_env_macos_keeps_only_the_common_list() -> None:
    env = _child_env_module().minimal_env(environ=BASE, system="darwin")
    assert set(env) == {
        "PATH",
        "HOME",
        "USER",
        "LOGNAME",
        "LANG",
        "LC_ALL",
        "LC_CTYPE",
        "TMPDIR",
        "TZ",
    }


def test_minimal_env_linux_keeps_the_desktop_session_and_wsl_interop() -> None:
    env = _child_env_module().minimal_env(environ=BASE, system="linux")
    for name in (
        "DISPLAY",
        "WAYLAND_DISPLAY",
        "XAUTHORITY",
        "XDG_RUNTIME_DIR",
        "XDG_CURRENT_DESKTOP",
        "DBUS_SESSION_BUS_ADDRESS",
        "WSL_DISTRO_NAME",
        "WSL_INTEROP",
        "WSLENV",
    ):
        assert env[name] == BASE[name], name
    assert "SYSTEMROOT" not in env
    assert "COMSPEC" not in env


def test_minimal_env_windows_keeps_the_system_folders_case_insensitively() -> None:
    windows = {
        "Path": "C:\\Windows\\system32",
        "SystemRoot": "C:\\Windows",
        "windir": "C:\\Windows",
        "ComSpec": "C:\\Windows\\system32\\cmd.exe",
        "PATHEXT": ".COM;.EXE",
        "ProgramFiles": "C:\\Program Files",
        "ProgramFiles(x86)": "C:\\Program Files (x86)",
        "USERPROFILE": "C:\\Users\\a",
        "APPDATA": "C:\\Users\\a\\AppData\\Roaming",
        "LOCALAPPDATA": "C:\\Users\\a\\AppData\\Local",
        "TEMP": "C:\\Temp",
        "TMP": "C:\\Temp",
        "DISPLAY": ":0",
        "OpenAI_Api_Key": SENTINEL,
    }
    env = _child_env_module().minimal_env(environ=windows, system="win32")
    assert env == {k: v for k, v in windows.items() if k not in ("DISPLAY", "OpenAI_Api_Key")}


def test_minimal_env_copies_only_what_is_set_and_leaves_the_input_alone() -> None:
    src = {"PATH": "/usr/bin", "OPENAI_API_KEY": SENTINEL}
    before = dict(src)
    env = _child_env_module().minimal_env(environ=src, system="linux")
    assert env == {"PATH": "/usr/bin"}
    assert src == before
    env["PATH"] = "changed"
    assert src["PATH"] == "/usr/bin"


def test_minimal_env_defaults_to_the_process_environment(
    monkeypatch: pytest.MonkeyPatch, leaky_environ: None
) -> None:
    env = _child_env_module().minimal_env()
    assert env["PATH"] == os.environ["PATH"]
    assert not set(SECRETS) & set(env)
