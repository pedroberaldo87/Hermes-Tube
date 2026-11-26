"""The extension's manifest ships byte for byte as built.

The folder Hermes writes (``POST /extension/setup``) and the files a paired extension writes into
its own folder to update itself (``GET /ext/package``, ``core/extension_setup.update_files``) both
carry ``manifest.json`` exactly as the build made it: Hermes never adds a host to it. A query
parameter an older extension may still send (``origin``) changes nothing.
"""

from __future__ import annotations

import base64
import hashlib
import json
from pathlib import Path
from typing import Any

import pytest

from tube_pkg.core import extension_setup as ES
from tube_pkg.core import types as T
from tube_pkg.ext import package as ext_package

MANIFEST = {
    "manifest_version": 3,
    "name": "HermesTube",
    "version": "0.3.1",
    "permissions": ["storage"],
    "host_permissions": ["http://127.0.0.1/*", "https://www.youtube.com/*"],
}


def _bundle(tmp_path: Path) -> ES.Bundle:
    root = tmp_path / "bundle"
    files = {
        "manifest.json": json.dumps(MANIFEST, indent=2).encode(),
        "background.js": b"// bg",
        "icons/icon-16.png": bytes(range(16)),
    }
    for rel, data in files.items():
        p = root / rel
        p.parent.mkdir(parents=True, exist_ok=True)
        p.write_bytes(data)
    bundle = ES.load_bundle(root)
    assert bundle is not None
    return bundle


def _listed_manifest(out: dict[str, Any]) -> bytes:
    entry = next(f for f in out["files"] if f["path"] == "manifest.json")
    data = base64.b64decode(entry["data"])
    assert hashlib.sha256(data).hexdigest() == entry["sha256"] and len(data) == entry["size"]
    return data


def test_the_folder_keeps_the_manifest_as_built(tmp_path: Path) -> None:
    bundle = _bundle(tmp_path)
    home = tmp_path / "home"
    home.mkdir()
    ES.install(home=home, bundle=bundle, invite=b"{}")
    assert (ES.destination(home) / "manifest.json").read_bytes() == bundle.read("manifest.json")


def test_the_update_list_keeps_the_manifest_as_built(tmp_path: Path) -> None:
    bundle = _bundle(tmp_path)
    assert _listed_manifest(ES.update_files(bundle)) == bundle.read("manifest.json")


def test_ext_package_ignores_an_origin_sent_by_an_older_extension(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    bundle = _bundle(tmp_path)
    monkeypatch.setattr(ES, "bundle_root", lambda: bundle.root)
    device = T.Device(id="dev_1", name="Chrome", created_at=1)
    plain = ext_package.get_package(device, None, {})
    assert plain["ok"] is True, plain
    with_origin = ext_package.get_package(
        device, None, {"origin": "https://hermes.example.net:8443"}
    )
    assert with_origin["ok"] is True, with_origin
    assert _listed_manifest(with_origin["data"]) == bundle.read("manifest.json")
    assert with_origin["data"] == plain["data"]


def test_no_function_rewrites_the_manifest() -> None:
    for name in ("package", "origin_pattern", "_manifest_bytes", "_bundle_bytes", "ZIP_NAME"):
        assert not hasattr(ES, name), name
