"""The test session never creates or changes anything in the person's real Hermes folder.

``conftest.py`` points ``HERMES_HOME`` at a sandbox of the session and detaches the plugin onto a
database inside it (``adapters/storage.detach``) before any
plugin code is imported, and installs ``tests/_isolation.Guard``: an audit hook that records every
write (``open`` for writing, ``mkdir``, ``rename``, ``remove``, ``sqlite3.connect``…) that lands
in the real folder (``~/.hermes`` and the ``HERMES_HOME`` the session started with), outside the
temporary folder and the sandbox. A test that writes there fails at teardown with the path; a
write outside any test fails the session.

These tests prove the redirection and that the guard catches a write (on a stand-in folder: the
real one is never touched here).
"""

from __future__ import annotations

import os
import sqlite3
from pathlib import Path

import _isolation
import pytest


def _inside(path: str | Path, root: str | Path) -> bool:
    a = os.path.realpath(path)
    b = os.path.realpath(root)
    return a == b or a.startswith(b.rstrip(os.sep) + os.sep)


def test_the_session_points_hermes_at_a_sandbox() -> None:
    guard = _isolation.SESSION
    assert guard is not None and guard.active
    home = os.environ.get("HERMES_HOME", "")
    assert home and _inside(home, guard.sandbox)
    for real in guard.protected:
        assert not _inside(home, real) or _inside(home, _isolation.temp_root())
    real_default = os.path.realpath(Path.home() / ".hermes")
    assert real_default in {os.path.realpath(p) for p in guard.protected}
    from tube_pkg.adapters import storage

    db = storage.detached_db_path() or ""
    assert db and _inside(db, guard.sandbox)


def test_hermes_resolves_the_sandbox(monkeypatch: pytest.MonkeyPatch) -> None:
    """Not detached (the path a stray test took to the real database), the plugin's
    folder and database still land in the sandbox."""
    from tube_pkg import wiring
    from tube_pkg.adapters import storage

    guard = _isolation.SESSION
    assert guard is not None
    _isolation.detach_for_test(monkeypatch, None)
    try:
        import hermes_constants
    except ImportError:
        pytest.skip("Hermes is not importable here")
    assert _inside(hermes_constants.get_hermes_home(), guard.sandbox)
    db_path = storage.hermes_db_path()
    if db_path is not None:
        assert _inside(db_path, guard.sandbox)
        assert _inside(wiring.db_path(), guard.sandbox)


def test_the_guard_catches_a_write_into_a_protected_folder(tmp_path: Path) -> None:
    protected = tmp_path / "real-hermes"
    allowed = protected / "cache" / "scratch"
    allowed.mkdir(parents=True)
    guard = _isolation.Guard(protected=[protected], allowed=[allowed], sandbox=tmp_path / "sb")
    guard.install()
    try:
        guard.active = True
        target = protected / "plugin-data" / "x"
        target.mkdir(parents=True)  # mkdir
        (target / "tube.db.txt").write_text("written")  # open for writing
        sqlite3.connect(str(target / "tube.db")).close()  # a database opened there
        (target / "tube.db.txt").read_text()  # a read is fine
        (allowed / "ok.txt").write_text("fine")  # the temporary folder is fine
        os.rename(target / "tube.db.txt", target / "renamed.txt")
        os.remove(target / "renamed.txt")
    finally:
        guard.active = False
    seen = [(event, os.path.basename(path)) for event, path in guard.violations]
    assert ("os.mkdir", "x") in seen or ("os.mkdir", "plugin-data") in seen
    assert ("open", "tube.db.txt") in seen
    assert ("sqlite3.connect", "tube.db") in seen
    assert ("os.rename", "tube.db.txt") in seen
    assert ("os.remove", "renamed.txt") in seen
    assert not any(name == "ok.txt" for _e, name in seen)
    assert all(_inside(path, protected) for _e, path in guard.violations)


def test_a_violation_fails_the_test_that_made_it(tmp_path: Path) -> None:
    """The teardown check: what a test wrote into the protected folder becomes its failure."""
    guard = _isolation.Guard(protected=[tmp_path / "real"], allowed=[], sandbox=tmp_path / "sb")
    guard.violations.append(("open", str(tmp_path / "real" / "plugin-data" / "tube.db")))
    with pytest.raises(pytest.fail.Exception, match="real Hermes folder"):
        guard.check_since(0, "tests/test_example.py::test_leak")


def test_bytecode_and_reads_are_not_writes(tmp_path: Path) -> None:
    protected = tmp_path / "real"
    (protected / "hermes-agent" / "__pycache__").mkdir(parents=True)
    guard = _isolation.Guard(protected=[protected], allowed=[], sandbox=tmp_path / "sb")
    assert guard.is_violation("open", (str(protected / "hermes-agent" / "x.py"), "r", 0)) is None
    pyc = str(protected / "hermes-agent" / "__pycache__" / "x.cpython-311.pyc")
    assert guard.is_violation("open", (pyc, "wb", 0)) is None
    assert guard.is_violation("open", (str(protected / "config.yaml"), "w", 0)) is not None
    flags = os.O_WRONLY | os.O_CREAT
    assert guard.is_violation("open", (str(protected / "a.lock"), None, flags)) is not None
    assert guard.is_violation("open", (str(protected / "a.lock"), None, os.O_RDONLY)) is None
