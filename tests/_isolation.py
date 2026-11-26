"""Keeps the test session out of the person's real Hermes folder.

``start_session()`` (called by ``conftest.py`` when it loads, before any plugin code is imported):

- remembers the real folders: ``~/.hermes`` and the ``HERMES_HOME`` the session started with;
- points ``HERMES_HOME`` at a sandbox of the session (in the temporary folder), so every way
  Hermes finds its folder (``hermes_constants.get_hermes_home()``, ``plugins.plugin_storage``,
  subprocesses that inherit the environment) lands there;
- ``detach_session()`` (called by ``conftest.py`` once ``tube_pkg`` exists, and around every
  test) detaches the plugin onto a database inside the sandbox through
  ``adapters/storage.detach``: in code, because the plugin never reads a test variable from the
  environment (plan B4). ``TUBE_DB_PATH`` still holds that path, only as a value for tests and
  for subprocesses, which call ``detach_child_code()`` (or ``storage.detach``) themselves;
- installs a ``Guard``: an audit hook (``sys.addaudithook``) that records every write that lands
  in a real folder, outside the temporary folder and the sandbox — ``open`` for writing, ``mkdir``,
  ``rename``/``replace``, ``remove``, ``rmdir``, ``rmtree``, links, ``chmod``, ``truncate`` and
  ``sqlite3.connect`` (opening a database there creates its side files). Reads are not recorded,
  nor Python's own bytecode cache (``__pycache__``).

``conftest.py`` checks the guard after every test (the test that wrote fails at teardown, with the
path) and at the end of the session (a write outside any test fails the run).
"""

from __future__ import annotations

import os
import shutil
import sys
import tempfile
import threading
from collections.abc import Iterable, Sequence
from pathlib import Path
from typing import Any

import pytest

_WRITE_FLAGS = os.O_WRONLY | os.O_RDWR | os.O_CREAT | os.O_TRUNC | os.O_APPEND
_PATH_EVENTS: dict[str, tuple[int, ...]] = {
    # event → positions of the path arguments
    "os.mkdir": (0,),
    "os.rename": (0, 1),
    "os.replace": (0, 1),
    "os.remove": (0,),
    "os.rmdir": (0,),
    "os.symlink": (1,),
    "os.link": (1,),
    "os.truncate": (0,),
    "os.chmod": (0,),
    "os.chown": (0,),
    "os.utime": (0,),
    "shutil.rmtree": (0,),
    "shutil.copyfile": (1,),
    "shutil.copytree": (1,),
    "shutil.move": (1,),
    "sqlite3.connect": (0,),
}
_DIR_FD_ARG = {"os.mkdir": 2, "os.remove": 1, "os.rmdir": 1, "os.chmod": 2, "os.rename": 2}

SESSION: Guard | None = None


def temp_root() -> str:
    return os.path.realpath(tempfile.gettempdir())


def _real(path: Any) -> str | None:
    if isinstance(path, bytes):
        try:
            path = os.fsdecode(path)
        except (TypeError, ValueError):
            return None
    elif isinstance(path, os.PathLike):
        path = os.fspath(path)
    if not isinstance(path, str) or not path or path == ":memory:" or path.startswith("file:"):
        return None
    if not os.path.isabs(path):
        path = os.path.abspath(path)
    return os.path.realpath(path)


def _under(path: str, root: str) -> bool:
    return path == root or path.startswith(root.rstrip(os.sep) + os.sep)


def _writes(args: Sequence[Any]) -> bool:
    mode = args[1] if len(args) > 1 else None
    flags = args[2] if len(args) > 2 else 0
    if isinstance(mode, str):
        return any(c in mode for c in "wax+")
    return isinstance(flags, int) and bool(flags & _WRITE_FLAGS)


class Guard:
    """Records writes into *protected* folders that are not inside *allowed* ones."""

    def __init__(
        self, *, protected: Iterable[Path | str], allowed: Iterable[Path | str], sandbox: Path | str
    ) -> None:
        self.protected = [p for p in (_real(x) for x in protected) if p]
        self.sandbox = _real(sandbox) or str(sandbox)
        self.allowed = [p for p in (_real(x) for x in [*allowed, sandbox]) if p]
        self.violations: list[tuple[str, str]] = []
        self.active = False
        self._installed = False
        self._busy = threading.local()

    def install(self) -> None:
        if not self._installed:
            sys.addaudithook(self._hook)
            self._installed = True

    def is_violation(self, event: str, args: Sequence[Any]) -> str | None:
        """The real path of a write this guard refuses, or ``None``."""
        if event == "open":
            if not args or not _writes(args):
                return None
            paths: tuple[Any, ...] = (args[0],)
        else:
            where = _PATH_EVENTS.get(event)
            if where is None:
                return None
            fd_at = _DIR_FD_ARG.get(event)
            # CPython reports "no dir_fd" as -1
            if fd_at is not None and len(args) > fd_at and args[fd_at] not in (None, -1):
                return None  # relative to a folder already opened by path: that open was checked
            paths = tuple(args[i] for i in where if i < len(args))
        for raw in paths:
            if isinstance(raw, int):
                continue
            path = _real(raw)
            if path is None or "__pycache__" in path.split(os.sep):
                continue
            if any(_under(path, root) for root in self.protected) and not any(
                _under(path, ok) for ok in self.allowed
            ):
                return path
        return None

    def _hook(self, event: str, args: tuple[Any, ...]) -> None:
        if not self.active or (event != "open" and event not in _PATH_EVENTS):
            return
        if getattr(self._busy, "on", False):  # the checks below must never recurse
            return
        self._busy.on = True
        try:
            path = self.is_violation(event, args)
            if path is not None:
                self.violations.append((event, path))
        except Exception:  # noqa: BLE001 — an audit hook must never break the code it watches
            pass
        finally:
            self._busy.on = False

    def check_since(self, start: int, where: str) -> None:
        """Fail (``pytest.fail``) when something was written into a real folder since *start*."""
        new = self.violations[start:]
        if new:
            lines = "\n".join(f"  {event}: {path}" for event, path in new[:20])
            pytest.fail(f"{where} wrote into the real Hermes folder:\n{lines}", pytrace=False)


def start_session() -> Guard:
    """Redirect Hermes to a sandbox and start the guard (idempotent)."""
    global SESSION
    if SESSION is not None:
        return SESSION
    protected: list[Path | str] = [Path.home() / ".hermes"]
    started_with = os.environ.get("HERMES_HOME", "").strip()
    tmp = temp_root()
    if started_with and not _under(_real(started_with) or "", tmp):
        protected.append(started_with)
    sandbox = Path(tempfile.mkdtemp(prefix="tube-test-hermes-"))
    (sandbox / "home").mkdir()
    os.environ["HERMES_HOME"] = str(sandbox / "home")
    os.environ["TUBE_DB_PATH"] = str(sandbox / "db" / "tube.db")
    (sandbox / "db").mkdir()
    guard = Guard(protected=protected, allowed=[tmp], sandbox=sandbox)
    guard.install()
    guard.active = True
    SESSION = guard
    return guard


def session_db_path() -> str:
    """The session's sandbox database (``start_session`` must have run)."""
    return os.environ["TUBE_DB_PATH"]


def detach_session() -> None:
    """Detach the plugin onto the session's sandbox database (``adapters/storage.detach``)."""
    from tube_pkg.adapters import storage

    storage.detach(session_db_path())


def detach_child_code(env_var: str = "TUBE_DB_PATH") -> str:
    """Python source a child process runs first: detach the plugin onto the database named by
    its *env_var* (the test sets it in the child's environment). It only fills the
    ``_tube_pkg_detached`` holder module that ``adapters/storage.detach`` uses, so it works
    before ``tube_pkg`` is importable and survives the code reloads the scenarios exercise."""
    return (
        "import os as _os, sys as _sys, types as _types\n"
        f"if _os.environ.get({env_var!r}):\n"
        "    _holder = _types.ModuleType('_tube_pkg_detached')\n"
        f"    _holder.path = _os.path.realpath(_os.path.expanduser(_os.environ[{env_var!r}]))\n"
        "    _sys.modules['_tube_pkg_detached'] = _holder\n"
    )


def detach_for_test(monkeypatch: pytest.MonkeyPatch, path: str | os.PathLike[str] | None) -> None:
    """For one test: the plugin uses the database at *path* (``None`` = follow Hermes, as in a
    real install). ``monkeypatch`` restores the session's detached path at teardown."""
    from tube_pkg.adapters import storage

    storage.detach(storage.detached_db_path())  # make sure the holder module exists
    holder = sys.modules[storage._DETACHED_HOLDER]
    value = None if path is None else str(Path(os.fspath(path)).expanduser().resolve())
    monkeypatch.setattr(holder, "path", value)


def with_detach(script: str, env_var: str = "TUBE_DB_PATH") -> str:
    """*script* (a child's Python source) with ``detach_child_code`` run first (after any
    ``from __future__`` lines, which must stay at the top)."""
    lines = script.splitlines(keepends=True)
    cut = 0
    for i, line in enumerate(lines):
        if line.startswith("from __future__"):
            cut = i + 1
    return "".join(lines[:cut]) + detach_child_code(env_var) + "".join(lines[cut:])


def end_session() -> None:
    """Stop recording and remove the sandbox (it lives in the temporary folder)."""
    if SESSION is None:
        return
    SESSION.active = False
    if _under(SESSION.sandbox, temp_root()) and os.path.basename(SESSION.sandbox).startswith(
        "tube-test-hermes-"
    ):
        shutil.rmtree(SESSION.sandbox, ignore_errors=True)


__all__ = [
    "SESSION",
    "Guard",
    "detach_child_code",
    "detach_for_test",
    "detach_session",
    "end_session",
    "session_db_path",
    "start_session",
    "temp_root",
    "with_detach",
]
