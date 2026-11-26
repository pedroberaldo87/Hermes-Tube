"""Guard: the product never names a network program or the feature that used one (project rule R1).

HermesTube manages a person's YouTube. The plugin does not install, run, configure or name any
network program, and no product text discusses how to reach it from outside the local network.

This test reads every file tracked by git under the product folders (built artifacts included) and
the public texts, and fails on any of ``FORBIDDEN`` (case-insensitive), in the content or in the
file's path. The prose (Markdown, locale files, the catalog entry and the PR texts) is also
searched for ``PROSE_FORBIDDEN``, whole words only: code may still read the system's own network
settings, but no text for people names them. There is no allowlist: a hit is removed, not excused.
The only file left out is the host's own SDK typing, which this repository does not write.
``PENDING_TEXT`` lists the lines another task rewrites; each one is an expected failure that turns
red when the text is fixed and the entry is left behind.

The words are built from pieces so that this file, which is published with the tests, does not
contain them.
"""

from __future__ import annotations

import re
import subprocess
from pathlib import Path

import pytest

from tube_pkg._id import PLUGIN_ID

ROOT = Path(__file__).resolve().parents[1]
CATALOG_ENTRY = f"docs/catalog/{PLUGIN_ID}.yaml"

SCOPE_DIRS = ("plugin/", "desktop-src/", "extension/", "shared/", "contract/", "docs/user/")
"""Tracked files under these folders are checked (``plugin/desktop``, ``plugin/extension`` and
``plugin/locales`` included: the built artifacts ship too)."""

SCOPE_FILES = (
    "README.md",
    "README.pt-BR.md",
    "plugin/README.md",
    "SECURITY.md",
    "CONTRIBUTING.md",
    CATALOG_ENTRY,
)
"""Single public files checked as well."""

PR_TEXT = re.compile(r"docs/catalog/PR[^/]*\.md")
"""The PR texts for the catalog (tracked in the working repository only)."""

EXCLUDED = ("desktop-src/types/hermes-plugin-sdk.d.ts",)
"""Exact paths left out: the host's SDK typing, not ours."""

FORBIDDEN = (
    "tail" + "scale",
    "tail" + "net",
    "ts" + ".net",
    "wire" + "guard",
    "ng" + "rok",
    "cloud" + "flared",
    "zero" + "tier",
    "remote" + " access",
    "remote" + " mode",
    "acesso" + " remoto",
    "modo" + " remoto",
    # setting up the person's computer or naming a kind of network program is not the plugin's
    # subject either (R1): texts point to Hermes's own guide and to the plugin's own settings
    "v" + "pn",
    "fire" + "wall",
    "mirrored" + " networking",
    "networking" + "mode",
    "localhost" + "forwarding",
    "localhost" + " forwarding",
    "encaminhamento" + " de localhost",
    "miho" + "mo",
    "tun" + " proxy",
    "proxy" + " tun",
)
"""Lowercase needles; text is lowercased before the search."""

PROSE_FORBIDDEN = (
    ("prox" + "y", re.compile(r"\bprox(?:y|ies)\b")),
    ("tun" + "nel", re.compile(r"\btun" + r"nels?\b")),
    ("port " + "forward", re.compile(r"port.for" + r"ward")),
    ("tú" + "nel", re.compile(r"tú" + r"nel")),
    ("encaminhamento" + " de porta", re.compile(r"encaminhamento" + r" de porta")),
)
"""``(label, pattern)`` searched only in prose (lowercased), with word boundaries, so that code
identifiers such as the system settings the HTTP client reads do not count."""

PENDING_TEXT: tuple[tuple[str, str, str], ...] = ()
"""``(path, lowercase fragment of the line, task)``: known hits whose text another task rewrites.
A hit on a line holding the fragment is reported by its own expected failure, not by the main
test."""


def _tracked() -> list[str]:
    out = subprocess.run(
        ["git", "ls-files", "-z"],
        cwd=ROOT,
        capture_output=True,
        check=True,
        env={"PATH": "/usr/bin:/bin:/usr/local/bin:/opt/homebrew/bin", "LC_ALL": "C"},
    ).stdout.decode("utf-8")
    return [p for p in out.split("\0") if p]


def _in_scope(path: str) -> bool:
    if path in EXCLUDED:
        return False
    return path in SCOPE_FILES or path.startswith(SCOPE_DIRS) or bool(PR_TEXT.fullmatch(path))


def is_prose(path: str) -> bool:
    """Text for people: Markdown, locale files, the catalog entry and the PR texts."""
    return (
        path.endswith(".md")
        or "/locales/" in f"/{path}"
        or path == CATALOG_ENTRY
        or bool(PR_TEXT.fullmatch(path))
    )


def line_hits(rel: str, line: str) -> list[str]:
    """Labels of the forbidden words in one lowercased line of ``rel``."""
    found = [w for w in FORBIDDEN if w in line]
    if is_prose(rel):
        found.extend(label for label, rx in PROSE_FORBIDDEN if rx.search(line))
    return found


def _pending(rel: str, line: str) -> str | None:
    return next((task for p, frag, task in PENDING_TEXT if p == rel and frag in line), None)


def scan(paths: list[str] | None = None) -> list[tuple[str, int, str, str | None]]:
    """``(path, line, word, pending task)`` for every hit in the checked files (``line`` 0 = the
    path)."""
    out: list[tuple[str, int, str, str | None]] = []
    for rel in _tracked() if paths is None else paths:
        if not _in_scope(rel):
            continue
        out.extend((rel, 0, w, None) for w in FORBIDDEN if w in rel.lower())
        path = ROOT / rel
        if not path.is_file():
            continue
        text = path.read_bytes().decode("utf-8", errors="replace").lower()
        for n, line in enumerate(text.splitlines(), start=1):
            out.extend((rel, n, w, _pending(rel, line)) for w in line_hits(rel, line))
    return out


def findings() -> list[str]:
    """``path:line: word`` for every forbidden word outside ``PENDING_TEXT``."""
    return [f"{rel}:{n}: {w}" for rel, n, w, task in scan() if task is None]


def test_scope_is_not_empty() -> None:
    files = [p for p in _tracked() if _in_scope(p)]
    assert any(p.startswith("plugin/desktop/") for p in files)
    assert any(p.startswith("plugin/extension/") for p in files)
    assert any(p.startswith("extension/src/") for p in files)
    # the catalog entry draft is not part of the published tree: where the tree carries it, it is
    # read
    assert CATALOG_ENTRY not in _tracked() or CATALOG_ENTRY in files


def test_detector_sees_every_word() -> None:
    for word in FORBIDDEN:
        line = "x " + word.upper() + " y"
        assert word in line.lower()


def test_scope_reads_the_security_and_pr_texts() -> None:
    for rel in ("SECURITY.md", "CONTRIBUTING.md", "docs/catalog/PR-0.2.2.md", "docs/catalog/PR.md"):
        assert _in_scope(rel), rel
        assert is_prose(rel), rel
    assert is_prose("extension/src/locales/en/popup.json")
    assert is_prose("plugin/locales/pt/manage.json")
    assert not is_prose("plugin/core/http.py")


def test_prose_words_match_whole_words_only() -> None:
    words = [label for label, _rx in PROSE_FORBIDDEN]
    hit = "behind a fake-ip tun " + "proxies"
    assert line_hits("SECURITY.md", hit) == [words[0]]
    assert line_hits("docs/catalog/PR-0.2.2.md", "no port" + "-forwarding here") == [words[2]]
    assert line_hits("README.pt-BR.md", "sem " + "túnel") == [words[3]]
    assert line_hits("README.md", "a " + "tunnel") == [words[1]]
    # identifiers and code are not prose: the HTTP client reads the system's own settings
    assert line_hits("plugin/core/http.py", "getprox" + "ies() and a " + "proxy") == []
    assert line_hits("README.md", "approximate " + "proxyless") == []


@pytest.mark.parametrize(
    ("rel", "fragment", "task"),
    [
        pytest.param(
            rel,
            frag,
            task,
            id=f"{rel}-{task}",
            marks=pytest.mark.xfail(strict=True, reason=f"text rewritten by {task}"),
        )
        for rel, frag, task in PENDING_TEXT
    ],
)
def test_pending_text_is_clean(rel: str, fragment: str, task: str) -> None:
    hits = [h for h in scan([rel]) if h[3] == task]
    assert not hits, f"{task}: " + ", ".join(f"{p}:{n}: {w}" for p, n, w, _t in hits)


def test_no_network_tool_or_remote_feature_in_the_product() -> None:
    hits = findings()
    assert not hits, f"{len(hits)} forbidden mention(s) (project rule R1):\n" + "\n".join(hits)
