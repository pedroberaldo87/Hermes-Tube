"""Guard: the product never touches Hermes's sign-in gate (project rule R4).

The extension talks to the plugin's own server on ``127.0.0.1`` and nowhere else. The plugin
registers no provider at Hermes's sign-in gate and no route at Hermes's web address that answers
without Hermes's sign-in.

This test reads the same files as ``test_guard_no_network_tools.py`` (the product folders, built
artifacts included, and the public texts) and fails on any of ``FORBIDDEN`` (case-insensitive).
There is no allowlist: a hit is removed, not excused.

The names are built from pieces so that this file, which is published with the tests, does not
contain them.
"""

from __future__ import annotations

from test_guard_no_network_tools import ROOT, _in_scope, _tracked

FORBIDDEN = (
    "register_dashboard" + "_auth_provider",
    "register_token" + "_route",
    "dashboard" + "_auth",
    "dashboard" + "authprovider",
    "hermes_dashboard" + "_session_token",
    "auth/" + "native",
)
"""Lowercase needles; text is lowercased before the search."""


def findings() -> list[str]:
    """``path:line: name`` for every forbidden name in the checked files."""
    hits: list[str] = []
    for rel in _tracked():
        if not _in_scope(rel):
            continue
        path = ROOT / rel
        if not path.is_file():
            continue
        text = path.read_bytes().decode("utf-8", errors="replace").lower()
        for n, line in enumerate(text.splitlines(), start=1):
            hits.extend(f"{rel}:{n}: {w}" for w in FORBIDDEN if w in line)
    return hits


def test_built_artifacts_are_read_too() -> None:
    files = [p for p in _tracked() if _in_scope(p)]
    assert any(p.startswith("plugin/desktop/") for p in files)
    assert any(p.startswith("plugin/extension/") for p in files)
    assert any(p.startswith("plugin/") and p.endswith(".py") for p in files)


def test_needles_are_built_from_pieces() -> None:
    own = (ROOT / "tests" / "test_guard_hermes_gate.py").read_text(encoding="utf-8").lower()
    assert not [w for w in FORBIDDEN if w in own]


def test_product_never_registers_at_the_sign_in_gate() -> None:
    hits = findings()
    assert not hits, (
        f"{len(hits)} mention(s) of Hermes's sign-in gate (project rule R4):\n" + "\n".join(hits)
    )
