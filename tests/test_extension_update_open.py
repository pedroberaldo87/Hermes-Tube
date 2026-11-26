"""Updating the extension folder opens only the browser's Extensions page.

The folder already exists and the browser already loads it: showing it in the file manager again
adds a window the person has to close and nothing to do with it. A first copy still shows the
folder (the person drags it into the browser). The body may also say ``open_folder: false`` (the
"open the Extensions page again" link of the update notice): then the file manager never opens,
whatever the folder's state. Anything but a boolean there is refused before anything is written.

Fake home (``tmp_path``) and a fake launcher: no real folder, no real program.
"""

from __future__ import annotations

import importlib
import json
from collections.abc import Sequence
from pathlib import Path

import pytest

setup_mod = importlib.import_module("tube_pkg.core.extension_setup")
api = importlib.import_module("tube_pkg.api.extension")

OPEN = "/usr/bin/open"


def make_bundle(root: Path, version: str) -> Path:
    files = {
        "manifest.json": json.dumps(
            {"manifest_version": 3, "name": "HermesTube", "version": version}
        ),
        "background.js": f"// background {version}\n",
    }
    for rel, text in files.items():
        path = root / rel
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(text, encoding="utf-8")
    return root


class Launcher:
    """Records every command; every command succeeds; finds nothing on disk."""

    def __init__(self) -> None:
        self.argvs: list[list[str]] = []

    def run(self, argv: Sequence[str], timeout: float) -> int | None:
        self.argvs.append(list(argv))
        return 0

    def spawn(
        self, argv: Sequence[str], grace: float, *, accept_exit: tuple[int, ...] = (0,)
    ) -> bool:
        self.argvs.append(list(argv))
        return True

    def which(self, name: str) -> str | None:
        return {"xdg-open": "/usr/bin/xdg-open"}.get(name)

    def is_file(self, path: str) -> bool:
        return False

    def is_dir(self, path: str) -> bool:
        return False

    def list_dirs(self, path: str) -> list[str]:
        return []

    def bundle_id(self, app: str) -> str | None:
        return None

    def read_text(self, path: str) -> str | None:
        return None

    def realpath(self, path: str) -> str:
        return path


def reveals_folder(argvs: list[list[str]]) -> bool:
    return any(argv[:2] == [OPEN, "-R"] for argv in argvs)


def opens_page(argvs: list[list[str]]) -> bool:
    return any(argv[:2] == [OPEN, "-b"] for argv in argvs)


@pytest.fixture
def home(tmp_path: Path) -> Path:
    h = tmp_path / "home"
    h.mkdir()
    return h


def setup(home: Path, bundle: Path, launcher: Launcher, **kw: object) -> dict:
    return setup_mod.setup(
        home=home,
        bundle=setup_mod.load_bundle(bundle),
        platform="macos",
        launcher=launcher,
        env={},
        **kw,
    )


def test_first_copy_still_shows_the_folder(home: Path, tmp_path: Path) -> None:
    launcher = Launcher()
    out = setup(home, make_bundle(tmp_path / "b1", "0.1.0"), launcher)
    assert out["action"] == "installed"
    assert opens_page(launcher.argvs)
    assert reveals_folder(launcher.argvs)
    assert out["opened"] == {"extensions_page": True, "folder": True}


def test_an_update_opens_only_the_extensions_page(home: Path, tmp_path: Path) -> None:
    setup(home, make_bundle(tmp_path / "b1", "0.1.0"), Launcher())
    launcher = Launcher()
    out = setup(home, make_bundle(tmp_path / "b2", "0.2.0"), launcher)
    assert out["action"] == "updated"
    assert opens_page(launcher.argvs)
    assert not reveals_folder(launcher.argvs)
    assert out["opened"] == {"extensions_page": True, "folder": False}


def test_an_update_on_linux_does_not_open_the_file_manager(home: Path, tmp_path: Path) -> None:
    def linux(bundle: Path, launcher: Launcher) -> dict:
        return setup_mod.setup(
            home=home,
            bundle=setup_mod.load_bundle(bundle),
            platform="linux",
            launcher=launcher,
            env={"DISPLAY": ":0"},
        )

    linux(make_bundle(tmp_path / "b1", "0.1.0"), Launcher())
    launcher = Launcher()
    out = linux(make_bundle(tmp_path / "b2", "0.2.0"), launcher)
    assert out["action"] == "updated"
    assert not any(argv[0] == "/usr/bin/xdg-open" for argv in launcher.argvs)
    assert out["opened"]["folder"] is False


def test_open_folder_false_never_shows_the_folder(home: Path, tmp_path: Path) -> None:
    bundle = make_bundle(tmp_path / "b1", "0.1.0")
    setup(home, bundle, Launcher())
    launcher = Launcher()
    out = setup(home, bundle, launcher, open_folder=False)
    assert out["action"] == "unchanged"
    assert opens_page(launcher.argvs)
    assert not reveals_folder(launcher.argvs)
    assert out["opened"] == {"extensions_page": True, "folder": False}


def test_without_the_flag_an_unchanged_folder_is_shown_again(home: Path, tmp_path: Path) -> None:
    # "Show the folder" in the setup dialog falls back to this call when the app cannot reveal it
    bundle = make_bundle(tmp_path / "b1", "0.1.0")
    setup(home, bundle, Launcher())
    launcher = Launcher()
    out = setup(home, bundle, launcher)
    assert out["action"] == "unchanged"
    assert reveals_folder(launcher.argvs)


# --------------------------------------------------------------------------- REST


@pytest.fixture
def wired(monkeypatch: pytest.MonkeyPatch, home: Path, tmp_path: Path) -> Launcher:
    launcher = Launcher()
    bundle = make_bundle(tmp_path / "bundle", "0.1.0")
    monkeypatch.setattr(setup_mod, "default_home", lambda: home)
    monkeypatch.setattr(setup_mod, "bundle_root", lambda: bundle)
    monkeypatch.setattr(setup_mod, "current_platform", lambda: "macos")
    monkeypatch.setattr(setup_mod, "default_launcher", lambda: launcher)
    monkeypatch.setattr(setup_mod, "apps_allowed", lambda: True)
    monkeypatch.setattr(setup_mod, "apps_home", lambda: home)
    return launcher


def test_rest_accepts_open_folder_false(wired: Launcher, home: Path) -> None:
    env = api.post_extension_setup({"browser": "chrome", "open_folder": False}, {})
    assert env["ok"] is True, env
    assert opens_page(wired.argvs)
    assert not reveals_folder(wired.argvs)
    assert env["data"]["opened"]["folder"] is False


def test_rest_open_folder_true_is_the_default(wired: Launcher, home: Path) -> None:
    env = api.post_extension_setup({"open_folder": True}, {})
    assert env["ok"] is True, env
    assert reveals_folder(wired.argvs)


@pytest.mark.parametrize("value", ["false", 0, 1, None, [], {}])
def test_rest_refuses_open_folder_that_is_not_a_boolean(
    wired: Launcher, home: Path, value: object
) -> None:
    env = api.post_extension_setup({"open_folder": value}, {})
    assert env["ok"] is False
    assert env["error"]["code"] == "invalid"
    assert env["error"]["details"] == {"field": "open_folder"}
    assert wired.argvs == []
    assert not (home / setup_mod.FOLDER_NAME).exists()
