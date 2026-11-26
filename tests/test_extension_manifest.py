"""Guard for the extension manifest's host permissions.

The extension talks only to Hermes on the same computer (``http://127.0.0.1``) and to YouTube.
Its manifest asks for exactly those two hosts at install and for nothing optional: no
``optional_host_permissions``, no ``optional_permissions``, no wildcard host such as
``https://*/*`` or ``<all_urls>``.

Copies checked:
- ``extension/manifest.json``, the source the build copies verbatim;
- the built manifest: ``TUBE_EXT_MANIFEST=<path>`` or ``EXT_DIST_DIR=<dir>`` (the folder
  ``npm run build:ext`` wrote, e.g. a scratch folder) when given; without either, the committed
  ``plugin/extension/manifest.json``, the copy that ships inside the plugin (``scripts/check``,
  artifacts step, also compares it with a rebuild).
"""

from __future__ import annotations

import json
import os
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parent.parent
SOURCE = ROOT / "extension" / "manifest.json"
SHIPPED = ROOT / "plugin" / "extension" / "manifest.json"
HOSTS = ["http://127.0.0.1/*", "https://www.youtube.com/*"]
BROAD = ("<all_urls>", "*://*/*", "http://*/*", "https://*/*")


def _built_manifest() -> Path:
    explicit = os.environ.get("TUBE_EXT_MANIFEST")
    if explicit:
        return Path(explicit)
    dist = os.environ.get("EXT_DIST_DIR")
    return Path(dist) / "manifest.json" if dist else SHIPPED


def _copies() -> list[pytest.param]:
    return [pytest.param(SOURCE, id="source"), pytest.param(_built_manifest(), id="built")]


def test_built_copy_defaults_to_the_shipped_manifest(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.delenv("TUBE_EXT_MANIFEST", raising=False)
    monkeypatch.delenv("EXT_DIST_DIR", raising=False)
    assert _built_manifest() == SHIPPED
    assert SHIPPED.is_file()


def _load(path: Path) -> dict:
    assert path.is_file(), f"manifest not found: {path}"
    return json.loads(path.read_text(encoding="utf-8"))


@pytest.mark.parametrize("path", _copies())
def test_hosts_are_this_computer_and_youtube_only(path: Path) -> None:
    manifest = _load(path)
    assert manifest.get("host_permissions") == HOSTS
    assert "optional_host_permissions" not in manifest
    assert manifest.get("optional_permissions", []) == []


@pytest.mark.parametrize("path", _copies())
def test_no_broad_host_anywhere(path: Path) -> None:
    manifest = _load(path)
    declared = [*manifest.get("permissions", []), *manifest.get("host_permissions", [])]
    for entry in declared:
        assert entry not in BROAD, f"{path}: broad host permission {entry!r}"
        assert not entry.startswith(("https://*", "http://*")), f"{path}: wildcard host {entry!r}"
