"""The environment a child process gets: an allowlist, never the gateway's whole environment.

The plugin starts programs it does not own: the browser and ``open``/``xdg-open``/
``explorer.exe``. The gateway's environment holds provider keys and bot tokens, so a child gets
only the variables it needs to run and to reach the person's desktop session.

Contract of ``minimal_env``:

- every platform: ``PATH``, ``HOME``, ``USER``, ``LOGNAME``, ``LANG``, ``LC_*``, ``TMPDIR``, ``TZ``;
- Linux, also the desktop session, so the browser and ``xdg-open`` still open a window and pick
  the person's profile and default applications: ``DISPLAY``, ``WAYLAND_DISPLAY``, ``XAUTHORITY``,
  ``XDG_RUNTIME_DIR``, ``XDG_*_DIRS``/``XDG_*_HOME``, ``XDG_CURRENT_DESKTOP``,
  ``XDG_SESSION_TYPE``, ``DESKTOP_SESSION``, ``DBUS_SESSION_BUS_ADDRESS``; and WSL interop, so a
  Windows ``.exe`` can still be started from WSL: ``WSL_INTEROP`` (the interop socket),
  ``WSL_DISTRO_NAME``, ``WSLENV``;
- Windows, also the system folders a Windows program expects: ``SYSTEMROOT``, ``SYSTEMDRIVE``,
  ``WINDIR``, ``TEMP``, ``TMP``, ``USERPROFILE``, ``HOMEDRIVE``, ``HOMEPATH``, ``APPDATA``,
  ``LOCALAPPDATA``, ``PATHEXT``, ``COMSPEC``, ``PROGRAMFILES*``. Names match without regard to
  case there, as Windows does, and keep the spelling they came with.

A variable is copied only when it is set. The result is a new ``dict``; the source is not changed.
*environ* (default: ``os.environ``, read at call time) and *system* (default: ``sys.platform``)
exist so tests can pass their own; nothing reads a test-only variable.
"""

from __future__ import annotations

import os
import sys
from collections.abc import Mapping

COMMON: tuple[str, ...] = ("PATH", "HOME", "USER", "LOGNAME", "LANG", "TMPDIR", "TZ")
COMMON_PREFIXES: tuple[str, ...] = ("LC_",)

LINUX: tuple[str, ...] = (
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
    # WSL: WSL_INTEROP is the socket the interop launcher talks to; without it a Windows .exe
    # started from Linux may fail. WSLENV only names variables to pass on; anything it names that
    # is not in this list is absent here anyway.
    "WSL_INTEROP",
    "WSL_DISTRO_NAME",
    "WSLENV",
)

WINDOWS: tuple[str, ...] = (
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
    "PROGRAMFILES",
)
WINDOWS_PREFIXES: tuple[str, ...] = ("PROGRAMFILES",)
"""``PROGRAMFILES(X86)``, ``PROGRAMFILES(ARM)``: where per-machine browsers are installed."""


def _family(system: str) -> str:
    if system.startswith("linux"):
        return "linux"
    if system in ("win32", "cygwin"):
        return "windows"
    return "other"


def _allowlist(family: str) -> tuple[frozenset[str], tuple[str, ...]]:
    names: set[str] = set(COMMON)
    prefixes: list[str] = list(COMMON_PREFIXES)
    if family == "linux":
        names.update(LINUX)
    elif family == "windows":
        names.update(WINDOWS)
        prefixes.extend(WINDOWS_PREFIXES)
    return frozenset(names), tuple(prefixes)


def minimal_env(
    *, environ: Mapping[str, str] | None = None, system: str | None = None
) -> dict[str, str]:
    """The allowlisted subset of *environ* for a child process (see the module docstring)."""
    source = os.environ if environ is None else environ
    family = _family(sys.platform if system is None else system)
    names, prefixes = _allowlist(family)
    fold = family == "windows"
    out: dict[str, str] = {}
    for key, value in source.items():
        if not isinstance(key, str) or not isinstance(value, str):
            continue
        name = key.upper() if fold else key
        if name in names or any(name.startswith(p) and len(name) > len(p) for p in prefixes):
            out[key] = value
    return out


__all__ = ["minimal_env"]
