"""The public texts say what the extension's server, the channel and the entry really do (review
E-02, E-04, E-07, E-11, E-13, E-15, E-16, E-17, B-02, B-03).

Each test reads the code's own constants where it can, so a text that falls behind the code fails
here instead of in a review.
"""

from __future__ import annotations

import re
from pathlib import Path

import pytest
import yaml

from tube_pkg._id import PLUGIN_ID
from tube_pkg.ext import _server
from tube_pkg.ext import channel as channel_mod

ROOT = Path(__file__).resolve().parents[1]
PLUGIN_README = ROOT / "plugin" / "README.md"
ENTRY = ROOT / "docs" / "catalog" / f"{PLUGIN_ID}.yaml"


def _read(rel: str) -> str:
    return (ROOT / rel).read_text(encoding="utf-8")


def _section(text: str, start: str) -> str:
    """The text from the bold heading *start* to the next bold heading, section or fold."""
    at = text.index(start)
    nxt = re.search(r"\n\*\*[^*\n]+\*\*|\n## |\n</details>", text[at + len(start) :])
    return text[at : at + len(start) + (nxt.start() if nxt else len(text))]


# ----------------------------------------------------------------------------------- L6.1


LOOPBACK_ONLY = (
    re.compile(r"`127\.0\.0\.1` only"),
    re.compile(r"only ever listens"),
    re.compile(r"bound to `127\.0\.0\.1`"),
    re.compile(r"starts on demand on `127\.0\.0\.1`"),
    re.compile(r"somente em `127\.0\.0\.1`|só ouve em `127\.0\.0\.1`"),
)


def _public_docs() -> list[Path]:
    docs = [ROOT / "README.md", ROOT / "README.pt-BR.md", PLUGIN_README, ROOT / "SECURITY.md"]
    return docs + sorted((ROOT / "docs" / "user").glob("*.md"))


def test_no_text_says_loopback_only_while_the_wide_bind_exists() -> None:
    assert _server.LISTEN_ANY == "0.0.0.0"
    hits = [
        f"{p.relative_to(ROOT)}:{n}: {rx.pattern}"
        for p in _public_docs()
        for n, line in enumerate(p.read_text(encoding="utf-8").splitlines(), start=1)
        for rx in LOOPBACK_ONLY
        if rx.search(line)
    ]
    assert hits == []


def test_plugin_readme_describes_the_server_as_it_is() -> None:
    part = _section(
        PLUGIN_README.read_text(encoding="utf-8"), "**Local server for the extension.**"
    )
    for must in (
        f"`{_server.HOST}`",
        f"`{_server.LISTEN_ANY}`",
        "Another computer",
        "cryptography",
        "private IPv4 addresses on this computer's own subnets; IPv6 and link-local are not served",
        "`Host`",
        "`Origin`",
        "Bearer",
        "`/health`",
        "`service`",
        "`instance`",
        "`pairing_open`",
        "`GET /network`",
        "`POST /network`",
        "`GET /extension/download`",
        "sign-in",
        "macOS",
    ):
        assert must in part, must
    for header in (
        channel_mod.DEVICE_HEADER,
        channel_mod.SESSION_HEADER,
        channel_mod.COUNTER_HEADER,
        channel_mod.TAG_HEADER,
        channel_mod.SEALED_HEADER,
    ):
        assert header in part, header
    assert "token is never sent" not in part  # the token is issued to the browser, sealed (E-04)


# ----------------------------------------------------------------------------------- L6.2


def test_security_describes_the_channel_v2_and_its_limits() -> None:
    text = _read("SECURITY.md")
    for must in (
        "v2",
        "sealed_token",
        "Bearer",
        "loopback",
        "cryptography",
        "private IPv4 addresses on this computer's own subnets",
        "security.fake_ip_ranges",
        "`GET /extension/download`",
    ):
        assert must in text, must
    # E-13: without the package nothing falls back to an older path; E-04: the token is issued
    for stale in ("keeps the 0.2.1 path", "stops being sent at all", "its host name"):
        assert stale not in text, stale


# ----------------------------------------------------------------------------------- L6.3


@pytest.mark.parametrize(
    ("rel", "section", "requirement"),
    [
        ("README.md", "**In 0.2.2**", "One computer, or two on the same local network"),
        ("README.pt-BR.md", "**Na 0.2.2**", "Um computador, ou dois na mesma rede local"),
    ],
)
def test_readmes_speak_of_this_version(rel: str, section: str, requirement: str) -> None:
    text = _read(rel)
    assert section in text
    assert requirement in text
    assert "in this version, the browser with the extension and the Hermes" not in text
    assert "New in 0.2.1" not in text and "Novo na 0.2.1" not in text
    ran = (
        "**What has been run end to end**"
        if rel == "README.md"
        else "**O que rodou de ponta a ponta**"
    )
    assert "0.2.2" in _section(text, ran)


# ----------------------------------------------------------------------------------- L6.4


def _private(path: Path) -> Path:
    # docs/catalog/ and AGENTS.md stay out of the public cut (export-public);
    # its suite must still pass there
    if not path.is_file():
        pytest.skip(f"{path.name} not in this checkout")
    return path


def _entry() -> dict:
    return yaml.safe_load(_private(ENTRY).read_text(encoding="utf-8"))


def test_private_file_tests_skip_where_the_file_is_absent(tmp_path: Path) -> None:
    with pytest.raises(pytest.skip.Exception):
        _private(tmp_path / "missing.yaml")


def test_entry_description_carries_the_whole_disclosure() -> None:
    raw = _private(ENTRY).read_text(encoding="utf-8")
    entry = _entry()
    description = str(entry["description"])
    for must in (
        "127.0.0.1",
        "0.0.0.0",
        "local network",
        "/health",
        "/network",
        "/extension/download",
        "sealed",
        "Bearer",
        "pairings",
        "blueprint",
        "cron",
        "every profile",
    ):
        assert must in description, must
    assert "since 0.2.1" not in description
    assert "optional_host_permissions" not in description  # the manifest asks for nothing new
    assert not raw.lstrip().startswith("#")  # no draft comments
    assert entry["repo"] == f"https://github.com/pedroberaldo87/{PLUGIN_ID}"
    assert "Hermes-Tube" not in raw


# ----------------------------------------------------------------------------------- L6.6


def test_sample_data_readme_matches_the_playlists_screenshot() -> None:
    text = _read("docs/sample-data/README.md")
    assert "Weekend watchlist" in text
    assert "docs/screenshots/playlists.png" in text


# ----------------------------------------------------------------------------------- L6.7


def test_agents_md_states_this_version() -> None:
    _private(ROOT / "AGENTS.md")
    text = " ".join(_read("AGENTS.md").split())
    assert (
        "Version 0.2.2 serves the same computer and another computer of the same local network"
        in text
    )
    assert "0.2.1 serves the same computer only" not in text
