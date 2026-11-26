"""The READMEs describe the language support and the settings as they are now."""

from __future__ import annotations

import json
import re
from pathlib import Path

import yaml

ROOT = Path(__file__).resolve().parents[1]
PLUGIN_README = (ROOT / "plugin" / "README.md").read_text(encoding="utf-8")
ROOT_README = (ROOT / "README.md").read_text(encoding="utf-8")
SKILL = ROOT / "plugin" / "skills"
CATALOG = ROOT / "docs" / "catalog"


def _section(text: str, title: str) -> str:
    match = re.search(rf"^## {re.escape(title)}\n(.*?)(?=^## |\Z)", text, re.S | re.M)
    assert match, title
    return match.group(1)


def test_limitations_no_longer_list_fixed_language_gaps() -> None:
    limits = _section(PLUGIN_README, "Known limitations")
    for gone in (
        "answer in Portuguese",
        "in Portuguese for now",
        "show up in the plugin settings but do nothing",
    ):
        assert gone not in limits, gone


def test_language_rule_is_documented() -> None:
    text = PLUGIN_README
    assert "display.language" in text and "plugin/core/lang.py" in text
    lang = re.search(r"^- Language:.*$", text, re.M)
    assert lang, "line about the language"
    line = lang.group(0)
    assert "English" in line and "Brazilian Portuguese" in line and "auto" in line
    assert "English and Brazilian Portuguese" in ROOT_README


def test_settings_form_is_described_honestly() -> None:
    limits = _section(PLUGIN_README, "Known limitations")
    assert "Topic tabs refresh" in limits
    assert "Extras" not in limits or "not in the settings" in limits


def _labels(path: Path) -> dict:
    return json.loads(path.read_text(encoding="utf-8"))


def test_the_three_places_name_the_bar_positions_alike_in_both_languages() -> None:
    """The guide says the bar, the popup and Hermes share one setting: same words in all three."""
    for lang in ("en", "pt-BR"):
        bar = _labels(ROOT / "extension" / "src" / "locales" / lang / "sidebar.json")
        popup = _labels(ROOT / "extension" / "src" / "locales" / lang / "popup.json")
        desk = _labels(ROOT / "desktop-src" / "locales" / lang / "onboarding.json")["browser"]
        for pos in ("left", "right", "off"):
            assert bar[f"pos_{pos}"] == popup[f"bar_{pos}"] == desk[f"position_{pos}"], (lang, pos)


def test_both_readmes_point_to_the_browser_guide() -> None:
    pt = (ROOT / "README.pt-BR.md").read_text(encoding="utf-8")
    for text in (ROOT_README, pt):
        assert "](docs/user/browser.md)" in text
    assert "](../docs/user/browser.md)" in PLUGIN_README
    # the Portuguese README keeps the screen names in English, like the guide it points to
    for label in ("Only favorites", "In the browser", "Export backup"):
        assert label in pt, label


def test_the_english_skill_is_not_listed_as_portuguese() -> None:
    skills = list(SKILL.rglob("SKILL.md"))
    assert skills
    accents = re.compile("[ãõçáéíóúâêô]")
    if any(accents.search(p.read_text(encoding="utf-8")) for p in skills):
        return  # a skill went back to Portuguese: the docs may say so
    limits = _section(PLUGIN_README, "Known limitations")
    assert not re.search(r"skill[^.]*Portuguese", limits)
    for entry in CATALOG.glob("*.yaml"):  # the catalog draft is not part of the public cut
        issues = yaml.safe_load(entry.read_text(encoding="utf-8")).get("known_issues") or []
        assert not any(re.search(r"skill[^.]*Portuguese", str(i)) for i in issues), issues
