"""Hermes Desktop runs a copy of the plugin's Desktop half (``<root>/desktop-plugins/<name>/``),
made by Hermes when the app opens; ``hermes plugins update`` does not renew it. ``GET /status``
tells the build of the half on disk (``desktop_build``), read from this package's own
``desktop/plugin.js``, so a screen older than the code on disk can say so and offer a reload.

The plugin does not publish the Desktop half itself: that would take Hermes modules outside its
public plugin API (``hermes_cli/data/plugin_api.json``).
"""

from __future__ import annotations

import hashlib
import os
import shutil
import subprocess
import sys
from collections.abc import Iterator
from pathlib import Path
from typing import Any

import pytest

from tube_pkg._id import PLUGIN_ID

ROOT = Path(__file__).resolve().parents[1]

V1 = "// HermesTube v0.2.0\nexport default {id: 'x', build: 'tube-build:" + "a" * 64 + "'}\n"
V2 = "// HermesTube v0.2.0\nexport default {id: 'x', build: 'tube-build:" + "b" * 64 + "'}\n"
NO_MARK = "// HermesTube v0.1.0\nexport default {id: 'x'}\n"


def _write(path: Path, text: str, *, later_s: float = 0.0) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(text, encoding="utf-8")
    if later_s:
        st = path.stat()
        os.utime(path, ns=(st.st_atime_ns, st.st_mtime_ns + int(later_s * 1e9)))


def _package(parent: Path, desktop: str, version: str = "0.2.0") -> Path:
    pkg = parent / PLUGIN_ID
    _write(pkg / "plugin.yaml", f"name: {PLUGIN_ID}\nversion: {version}\n")
    _write(pkg / "desktop" / "plugin.js", desktop)
    return pkg


# ----------------------------------------------------------------- public Hermes surfaces only


def test_the_plugin_imports_only_the_public_hermes_api() -> None:
    """Every Hermes module the plugin imports is in Hermes' published plugin API (the same rule
    ``hermes plugins validate`` applies)."""
    rule = pytest.importorskip("hermes_cli.plugin_validate_private_imports")
    findings = rule.private_import_findings(ROOT / "plugin")
    assert findings == []


def test_nothing_in_the_plugin_publishes_the_desktop_half() -> None:
    for path in (ROOT / "plugin").rglob("*.py"):
        text = path.read_text("utf-8")
        for name in ("desktop_plugin_halves", "desktop_plugin_install", "publish_once"):
            assert name not in text, f"{path.relative_to(ROOT)} mentions {name}"
    assert not (ROOT / "plugin" / "adapters" / "desktop_half.py").exists()


# ----------------------------------------------------------------- the build on disk


def test_disk_build_reads_the_fingerprint_the_bundle_carries(tmp_path: Path) -> None:
    from tube_pkg.adapters import desktop_build

    pkg = _package(tmp_path, V1)
    assert desktop_build.disk_build(plugin_dir=pkg) == {"version": "0.2.0", "build": "a" * 64}
    _write(pkg / "desktop" / "plugin.js", V2, later_s=10)
    assert desktop_build.disk_build(plugin_dir=pkg) == {"version": "0.2.0", "build": "b" * 64}
    _write(pkg / "desktop" / "plugin.js", NO_MARK, later_s=20)
    assert desktop_build.disk_build(plugin_dir=pkg) is None


def test_disk_build_is_this_package_own_file(tmp_path: Path) -> None:
    from tube_pkg.adapters import desktop_build

    pkg = _package(tmp_path / "checkout", V2, version="0.3.0")
    assert desktop_build.disk_build(plugin_dir=pkg) == {"version": "0.3.0", "build": "b" * 64}
    assert desktop_build.disk_build(plugin_dir=tmp_path / "nowhere") is None
    # an unstamped bundle (the build's placeholder) has no identity
    _write(pkg / "desktop" / "plugin.js", "x('tube-build:" + "0" * 64 + "')\n", later_s=10)
    assert desktop_build.disk_build(plugin_dir=pkg) is None


def test_the_fingerprint_of_a_real_desktop_build(tmp_path: Path) -> None:
    """``build_of`` reads what ``desktop-src/esbuild.config.mjs`` stamps: the SHA-256 of the bundle
    with the placeholder in its place (the same value the screen embeds)."""
    from tube_pkg.adapters import desktop_build

    node = shutil.which("node") or (
        "/opt/homebrew/bin/node" if Path("/opt/homebrew/bin/node").exists() else None
    )
    if node is None or not (ROOT / "node_modules" / "esbuild").exists():
        pytest.skip("no node/esbuild to build the Desktop half")
    subprocess.run(
        [node, str(ROOT / "desktop-src" / "esbuild.config.mjs"), "--outdir", str(tmp_path)],
        cwd=str(ROOT),
        check=True,
        capture_output=True,
        timeout=120,
    )
    built = tmp_path / "plugin.js"
    build = desktop_build.build_of(built)
    assert build is not None and len(build) == 64
    data = built.read_bytes()
    unstamped = data.replace(f"tube-build:{build}".encode(), b"tube-build:" + b"0" * 64)
    assert hashlib.sha256(unstamped).hexdigest() == build
    _write(built, unstamped.decode("utf-8"), later_s=5)
    assert desktop_build.build_of(built) is None


# ----------------------------------------------------------------- GET /status


@pytest.fixture
def quiet_status(monkeypatch: pytest.MonkeyPatch) -> Iterator[Any]:
    from tube_pkg import wiring
    from tube_pkg.api import status as api_status

    monkeypatch.setattr(wiring, "get_refresher", lambda: None)
    monkeypatch.setattr(wiring, "get_settings", lambda: None)
    monkeypatch.setattr(wiring, "ensure_ext_server", lambda **_k: None)
    api_status.reset()
    yield api_status
    api_status.reset()


def _gen_types() -> Any:
    import importlib.util

    name = "_gen_types_desktop_build"
    if name in sys.modules:
        return sys.modules[name]
    spec = importlib.util.spec_from_file_location(name, ROOT / "scripts" / "gen_types.py")
    assert spec is not None and spec.loader is not None
    module = importlib.util.module_from_spec(spec)
    sys.modules[name] = module
    spec.loader.exec_module(module)
    return module


def test_status_says_the_build_on_disk(quiet_status: Any, monkeypatch: pytest.MonkeyPatch) -> None:
    from tube_pkg.adapters import desktop_build

    monkeypatch.setattr(
        desktop_build, "disk_build", lambda **_k: {"version": "0.2.0", "build": "b" * 64}
    )
    data = quiet_status.get_status(None, {})["data"]
    assert data["desktop_build"] == {"version": "0.2.0", "build": "b" * 64}
    monkeypatch.setattr(desktop_build, "disk_build", lambda **_k: None)
    assert "desktop_build" not in quiet_status.get_status(None, {})["data"]


def test_status_has_no_publication(quiet_status: Any, monkeypatch: pytest.MonkeyPatch) -> None:
    from tube_pkg.adapters import desktop_build

    monkeypatch.setattr(
        desktop_build, "disk_build", lambda **_k: {"version": "0.2.0", "build": "c" * 64}
    )
    gen = _gen_types()
    contract = gen.load_contract(ROOT)
    op = gen.get_operation(contract, "getStatus")
    assert "desktop" not in {p["name"] for p in op.raw.get("parameters", [])}
    schema = gen.deref(contract, {"$ref": "#/components/schemas/StatusResponse"}, op.doc)
    props: dict[str, Any] = {}
    for part in schema.get("allOf", []):
        props.update(part.get("properties", {}))
    assert "desktop_build" in props and "desktop_publish" not in props
    data = quiet_status.get_status(None, {})["data"]
    gen.validate_instance(op.data_schema, data, ROOT, current=op.doc, strict=True)
    assert "desktop_publish" not in data
