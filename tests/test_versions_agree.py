"""Every place that states the plugin's version states the same one.

``plugin/plugin.yaml`` is the source. ``pyproject.toml`` (the workspace), ``package.json`` (the
builds) and the three manifests (the Desktop page, the extension's source and the copy shipped in
the plugin) follow it. ``contract/api.yaml`` has its own version (the contract's, raised when a
route or a transport is added) and its examples do not cite the release that was never published.
"""

from __future__ import annotations

import json
import re
import tomllib
from pathlib import Path

import yaml

ROOT = Path(__file__).resolve().parents[1]
MANIFESTS = (
    "plugin/dashboard/manifest.json",
    "extension/manifest.json",
    "plugin/extension/manifest.json",
)
UNPUBLISHED = "0.2.1"
"""Built and withdrawn before the catalog took it: no example names it."""


def _plugin_version() -> str:
    data = yaml.safe_load((ROOT / "plugin/plugin.yaml").read_text(encoding="utf-8"))
    return str(data["version"])


def stated_versions() -> dict[str, str]:
    out = {
        "pyproject.toml": tomllib.loads((ROOT / "pyproject.toml").read_text(encoding="utf-8"))[
            "project"
        ]["version"],
        "package.json": json.loads((ROOT / "package.json").read_text(encoding="utf-8"))["version"],
    }
    for rel in MANIFESTS:
        out[rel] = json.loads((ROOT / rel).read_text(encoding="utf-8"))["version"]
    return out


def test_every_file_states_the_plugin_version() -> None:
    want = _plugin_version()
    wrong = {rel: v for rel, v in stated_versions().items() if v != want}
    assert not wrong, f"plugin/plugin.yaml says {want}; these differ: {wrong}"


def test_contract_examples_do_not_cite_the_unpublished_release() -> None:
    text = (ROOT / "contract/api.yaml").read_text(encoding="utf-8")
    lines = [
        n
        for n, line in enumerate(text.splitlines(), 1)
        if re.search(r"(?<![\d.])" + re.escape(UNPUBLISHED) + r"(?![\d.])", line)
    ]
    assert not lines, f"contract/api.yaml cites {UNPUBLISHED} on lines {lines}"


def test_contract_version_moved_past_the_first_release() -> None:
    # 1.0.0 was the contract of 0.1.0; this release adds a route and the sealed channel
    info = yaml.safe_load((ROOT / "contract/api.yaml").read_text(encoding="utf-8"))["info"]
    major, minor, _patch = (int(p) for p in str(info["version"]).split("."))
    assert (major, minor) >= (1, 1), info["version"]
