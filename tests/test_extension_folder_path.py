"""The folder's marker says where the folder is, when Hermes wrote it on its own computer.

The extension's update page reads that marker from its own package (no network) to name the real
folder instead of Downloads. Only the folder Hermes writes (``install``/``setup``) carries the
path, as the person sees it on that system (``display_path``); the files of an in-place update
never do.
"""

from __future__ import annotations

import base64
import importlib
import json
from pathlib import Path

ES = importlib.import_module("tube_pkg.core.extension_setup")


def _bundle(root: Path, version: str = "0.2.0") -> object:
    files = {
        "manifest.json": json.dumps(
            {"manifest_version": 3, "name": "HermesTube", "version": version}
        ),
        "background.js": f"// {version}\n",
    }
    for rel, text in files.items():
        (root / rel).parent.mkdir(parents=True, exist_ok=True)
        (root / rel).write_text(text, encoding="utf-8")
    bundle = ES.load_bundle(root)
    assert bundle is not None
    return bundle


def _marker(dest: Path) -> dict:
    return json.loads((dest / ES.MARKER_NAME).read_text(encoding="utf-8"))


def test_the_folder_hermes_writes_names_its_own_path(tmp_path: Path) -> None:
    home = tmp_path / "home"
    home.mkdir()
    bundle = _bundle(tmp_path / "b1")
    ES.install(home=home, bundle=bundle, path="/home-folder/ana/HermesTube Extension")
    assert _marker(ES.destination(home))["path"] == "/home-folder/ana/HermesTube Extension"


def test_setup_writes_the_path_as_shown_on_that_system(tmp_path: Path) -> None:
    home = tmp_path / "home"
    home.mkdir()
    bundle = _bundle(tmp_path / "b1")

    class _NoApps:
        """Finds no browser and starts nothing."""

        def __getattr__(self, name: str) -> object:
            return lambda *args, **kwargs: None

    ES.setup(
        home=home, bundle=bundle, platform="windows", launcher=_NoApps(), env={}, open_apps=False
    )
    dest = ES.destination(home)
    shown = ES.display_path(dest, "windows")
    assert "\\" in shown  # backslashes, as Windows writes it
    assert _marker(dest)["path"] == shown


def test_an_older_marker_without_the_path_gets_it_without_rewriting_the_files(
    tmp_path: Path,
) -> None:
    home = tmp_path / "home"
    home.mkdir()
    bundle = _bundle(tmp_path / "b1")
    ES.install(home=home, bundle=bundle)  # as 0.2.0 wrote it: no path
    dest = ES.destination(home)
    assert "path" not in _marker(dest)
    before = (dest / "background.js").stat().st_mtime_ns
    action, _ = ES.install(home=home, bundle=bundle, path="/home-folder/ana/HermesTube Extension")
    assert action == "unchanged"
    marker = _marker(dest)
    assert marker["path"] == "/home-folder/ana/HermesTube Extension"
    assert marker["version"] == "0.2.0"
    assert (dest / "background.js").stat().st_mtime_ns == before


def test_an_update_keeps_the_path(tmp_path: Path) -> None:
    home = tmp_path / "home"
    home.mkdir()
    ES.install(
        home=home, bundle=_bundle(tmp_path / "b1"), path="/home-folder/ana/HermesTube Extension"
    )
    action, _ = ES.install(
        home=home,
        bundle=_bundle(tmp_path / "b2", "0.2.1"),
        path="/home-folder/ana/HermesTube Extension",
    )
    assert action == "updated"
    assert _marker(ES.destination(home))["path"] == "/home-folder/ana/HermesTube Extension"


def test_the_update_files_never_carry_a_path(tmp_path: Path) -> None:
    bundle = _bundle(tmp_path / "b1")
    files = ES.update_files(bundle)["files"]
    entry = next(f for f in files if f["path"] == ES.MARKER_NAME)
    assert "path" not in json.loads(base64.b64decode(entry["data"]))
