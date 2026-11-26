"""``GET /extension/download`` (``plugin/api/extension.py``): the extension as a zip for a browser
on another computer, inside the usual JSON envelope ``{file_name, size, sha256, zip_b64}``.

The zip holds the build shipped inside the plugin plus the folder's marker (the copy unpacked on
the other computer can update itself), never the invitation. It is a normal REST route of the
Hermes (behind its login), registered in ``wiring.REST_ROUTES`` and in the contract.
"""

from __future__ import annotations

import base64
import hashlib
import importlib
import io
import json
import zipfile
from pathlib import Path

import pytest

from tube_pkg import wiring
from tube_pkg.core.ext_invite import INVITE_NAME

setup_mod = importlib.import_module("tube_pkg.core.extension_setup")
api = importlib.import_module("tube_pkg.api.extension")

ROOT = Path(__file__).resolve().parent.parent


def _bundle(root: Path, version: str = "0.2.2") -> Path:
    files = {
        "manifest.json": json.dumps(
            {"manifest_version": 3, "name": "HermesTube", "version": version}
        ),
        "background.js": "// background\n",
        "popup/index.html": "<!doctype html><title>x</title>\n",
        "icons/icon-16.png": "png",
    }
    for rel, text in files.items():
        path = root / rel
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(text, encoding="utf-8")
    return root


@pytest.fixture
def bundle(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Path:
    root = _bundle(tmp_path / "bundle")
    monkeypatch.setattr(setup_mod, "bundle_root", lambda: root)
    return root


def _zip_of(env: dict) -> tuple[dict, zipfile.ZipFile]:
    assert env["ok"] is True, env
    data = env["data"]
    raw = base64.b64decode(data["zip_b64"])
    return data, zipfile.ZipFile(io.BytesIO(raw))


def test_download_is_a_zip_of_the_build_with_the_marker_and_no_invitation(bundle: Path) -> None:
    data, zf = _zip_of(api.get_extension_download(None, {}))
    names = set(zf.namelist())
    assert "manifest.json" in names
    assert setup_mod.MARKER_NAME in names
    assert INVITE_NAME not in names
    assert not any(n.endswith("-invite.json") for n in names)
    assert {"background.js", "popup/index.html", "icons/icon-16.png"} <= names
    assert zf.read("background.js") == (bundle / "background.js").read_bytes()
    assert zf.read("manifest.json") == (bundle / "manifest.json").read_bytes()
    assert all(not n.startswith("/") and ".." not in n.split("/") for n in names)


def test_download_envelope_names_size_and_hash(bundle: Path) -> None:
    data, _ = _zip_of(api.get_extension_download(None, {}))
    raw = base64.b64decode(data["zip_b64"])
    assert data["file_name"] == "HermesTube-extension-0.2.2.zip"
    assert data["size"] == len(raw)
    assert data["sha256"] == hashlib.sha256(raw).hexdigest()
    assert set(data) == {"file_name", "size", "sha256", "zip_b64"}


def test_the_same_build_gives_the_same_zip(bundle: Path) -> None:
    a = api.get_extension_download(None, {})["data"]["sha256"]
    b = api.get_extension_download(None, {})["data"]["sha256"]
    assert a == b


def test_the_marker_in_the_zip_matches_what_the_extension_updates_from(bundle: Path) -> None:
    _, zf = _zip_of(api.get_extension_download(None, {}))
    files = setup_mod.update_files(setup_mod.load_bundle(bundle))
    by_path = {f["path"]: f for f in files["files"]}
    for name in zf.namelist():
        assert hashlib.sha256(zf.read(name)).hexdigest() == by_path[name]["sha256"], name
    assert set(zf.namelist()) == set(by_path)


def test_without_a_bundled_extension_the_download_is_refused(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(setup_mod, "bundle_root", lambda: tmp_path / "missing")
    env = api.get_extension_download(None, {})
    assert env["ok"] is False
    assert env["error"]["code"] == "conflict"
    assert env["error"]["reason"] == "no_bundle"


def test_download_is_a_rest_route_of_the_hermes_and_of_the_contract() -> None:
    routes = {(r.method, r.path): r for r in wiring.REST_ROUTES}
    route = routes[("GET", "/extension/download")]
    assert route.module == "tube_pkg.api.extension"
    assert route.handler == "get_extension_download"
    assert route.operation_id == "getExtensionDownload"
    text = (ROOT / "contract" / "api.yaml").read_text(encoding="utf-8")
    assert "operationId: getExtensionDownload" in text
