"""What the extension setup panel needs to tell "a newer version" from "restore the folder's files".

``GET /extension/setup`` answers ``update_available`` in both cases; the screen compares
``installed_version`` with ``bundled_version``. These tests pin that both fields are filled in
each case (same version after a changed or missing file; different version for a newer bundle).
"""

from __future__ import annotations

import importlib
import os
import sys
import threading
from pathlib import Path

import pytest
from test_extension_setup import FakeLauncher, dest_of, make_bundle, run_setup

setup_mod = importlib.import_module("tube_pkg.core.extension_setup")


def _inspect(home: Path, bundle_dir: Path) -> dict[str, object]:
    bundle = setup_mod.load_bundle(bundle_dir)
    assert bundle is not None
    return setup_mod.inspect(home=home, bundle=bundle, platform="macos")


def test_a_changed_file_reports_the_same_version_on_both_sides(tmp_path: Path) -> None:
    home = tmp_path / "home"
    home.mkdir()
    bundle_dir = make_bundle(tmp_path / "bundle", "0.1.0")
    run_setup(home, bundle_dir, FakeLauncher())
    (dest_of(home) / "background.js").write_text("// edited by hand\n", encoding="utf-8")
    st = _inspect(home, bundle_dir)
    assert st["state"] == "update_available"
    assert st["installed_version"] == st["bundled_version"] == "0.1.0"


def test_a_missing_file_reports_the_same_version_on_both_sides(tmp_path: Path) -> None:
    home = tmp_path / "home"
    home.mkdir()
    bundle_dir = make_bundle(tmp_path / "bundle", "0.1.0")
    run_setup(home, bundle_dir, FakeLauncher())
    (dest_of(home) / "assets" / "popup.js").unlink()
    st = _inspect(home, bundle_dir)
    assert st["state"] == "update_available"
    assert st["installed_version"] == st["bundled_version"] == "0.1.0"


def test_a_newer_bundle_reports_two_different_versions(tmp_path: Path) -> None:
    home = tmp_path / "home"
    home.mkdir()
    run_setup(home, make_bundle(tmp_path / "old", "0.1.0"), FakeLauncher())
    st = _inspect(home, make_bundle(tmp_path / "new", "0.2.0"))
    assert st["state"] == "update_available"
    assert (st["installed_version"], st["bundled_version"]) == ("0.1.0", "0.2.0")


# R3SYS (plan C1, U01-F11): a FIFO (or any non-regular file) in the folder is skipped, never opened


def _inspect_or_unblock(home: Path, bundle_dir: Path, fifos: list[Path]) -> dict[str, object]:
    """``inspect`` in a thread; if it is still stuck after 2 s (blocked in ``open`` of a FIFO),
    a writer is opened on every FIFO so the thread can end, and the test fails."""
    out: dict[str, object] = {}

    def run() -> None:
        out.update(_inspect(home, bundle_dir))

    worker = threading.Thread(target=run, daemon=True)
    worker.start()
    worker.join(2.0)
    if worker.is_alive():
        for fifo in fifos:
            try:
                os.close(os.open(fifo, os.O_WRONLY | os.O_NONBLOCK))
            except OSError:
                pass
        worker.join(2.0)
        pytest.fail("inspect() blocked on a FIFO in the extension folder")
    return out


@pytest.mark.skipif(sys.platform == "win32" or not hasattr(os, "mkfifo"), reason="POSIX FIFOs")
@pytest.mark.parametrize("rel", ["background.js", "assets"], ids=["file", "folder_on_the_way"])
def test_fifo_ignored(tmp_path: Path, rel: str) -> None:
    home = tmp_path / "home"
    home.mkdir()
    bundle_dir = make_bundle(tmp_path / "bundle", "0.1.0")
    run_setup(home, bundle_dir, FakeLauncher())
    target = dest_of(home) / rel
    if target.is_dir():
        for child in target.iterdir():
            child.unlink()
        target.rmdir()
    else:
        target.unlink()
    os.mkfifo(target)
    st = _inspect_or_unblock(home, bundle_dir, [target])
    assert st["state"] == "update_available"
    assert st["installed_version"] == st["bundled_version"] == "0.1.0"
