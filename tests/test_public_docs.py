"""Public docs: README layout in both languages, cited paths, Hermes floor, images, notices.

Runs the checks of ``docs/catalog/check_docs.py``. That script is not part of the public cut, so in
the published repository these tests are skipped.
"""

from __future__ import annotations

import importlib.util
import sys
from pathlib import Path

import pytest

from tube_pkg._id import PLUGIN_ID

ROOT = Path(__file__).resolve().parents[1]
CHECKER = ROOT / "docs" / "catalog" / "check_docs.py"

pytestmark = pytest.mark.skipif(not CHECKER.is_file(), reason="docs checker not in this checkout")


def _checker():
    spec = importlib.util.spec_from_file_location("_check_docs", CHECKER)
    assert spec and spec.loader
    mod = importlib.util.module_from_spec(spec)
    sys.modules[spec.name] = mod
    spec.loader.exec_module(mod)
    return mod


@pytest.fixture(scope="module")
def cd():
    return _checker()


def _run(fn, *args, **kwargs) -> list[str]:
    problems: list[str] = []
    fn(ROOT, problems, *args, **kwargs)
    return problems


def test_both_root_readmes_follow_the_shared_layout(cd) -> None:
    assert _run(cd.check_root_layout) == []


def test_plugin_readme_keeps_its_catalog_sections(cd) -> None:
    assert _run(cd.check_plugin_readme) == []


def test_public_text_has_no_internal_names_or_machine_paths(cd) -> None:
    assert _run(cd.check_public_text) == []


def test_every_cited_path_and_link_is_in_the_public_cut(cd) -> None:
    assert _run(cd.check_links) == []


def test_images_live_in_screenshots_or_assets(cd) -> None:
    problems = _run(cd.check_links)
    assert [p for p in problems if "image" in p] == []


def test_minimum_hermes_version_matches_the_manifest(cd) -> None:
    assert _run(cd.check_versions) == []


def test_third_party_notices_and_export_list(cd) -> None:
    assert _run(cd.check_notices) == []


def test_pending_author_blocks_are_the_drafts_word_for_word(cd) -> None:
    assert _run(cd.check_pending) == []


def test_public_text_uses_the_current_interface_words(cd) -> None:
    assert _run(cd.check_wording) == []


def test_security_disclosure_is_in_both_documents(cd) -> None:
    assert _run(cd.check_disclosure) == []


def test_pending_code_blocks_are_well_formed(cd) -> None:
    assert _run(cd.check_pending_code) == []


def test_catalog_entry_points_at_the_cover_and_the_screenshots(cd) -> None:
    assert _run(cd.check_catalog_media) == []


def test_browser_writes_shortcut_and_permissions_match_the_extension(cd) -> None:
    assert _run(cd.check_extension_docs) == []


def test_browser_guide_uses_the_labels_of_the_screens(cd) -> None:
    assert _run(cd.check_guide_labels) == []


def test_pending_e2e_marks_are_well_formed(cd) -> None:
    assert _run(cd.check_pending_e2e) == []


# --- the checker itself catches what it should --------------------------------------------


def _mini_repo(tmp: Path, readme: str, pt: str | None = None) -> Path:
    (tmp / "plugin").mkdir(parents=True)
    (tmp / "plugin" / "plugin.yaml").write_text('requires_hermes: ">=0.23.1"\n', encoding="utf-8")
    (tmp / "README.md").write_text(readme, encoding="utf-8")
    (tmp / "README.pt-BR.md").write_text(pt if pt is not None else readme, encoding="utf-8")
    return tmp


def test_checker_flags_a_wrong_hermes_floor(cd, tmp_path: Path) -> None:
    root = _mini_repo(tmp_path, "# X\n\nNeeds Hermes Agent 0.23.0 or newer.\n")
    problems: list[str] = []
    cd.check_versions(root, problems)
    assert any("0.23.0 differs" in p for p in problems)


def test_checker_flags_images_outside_the_allowed_folders(cd, tmp_path: Path) -> None:
    root = _mini_repo(
        tmp_path, "# X\n\n![a](docs/design/shots/a.png)\n![b](https://example.com/b.png)\n"
    )
    (root / "docs" / "design" / "shots").mkdir(parents=True)
    (root / "docs" / "design" / "shots" / "a.png").write_bytes(b"png")
    problems: list[str] = []
    cd.check_links(root, problems)
    assert any("image outside" in p for p in problems)
    assert any("remote image" in p for p in problems)


def test_checker_flags_sections_out_of_order(cd, tmp_path: Path) -> None:
    body = (
        "# X\n\nWhat it is.\n\n**English** · [Português](README.pt-BR.md)\n\n"
        "![l](https://img.shields.io/badge/a-b-c)\n\n![s](assets/a.jpg)\n\n"
        "## Installation\n\n## Features\n"
    )
    root = _mini_repo(tmp_path, body)
    problems: list[str] = []
    cd.check_root_layout(root, problems)
    assert any("out of order: ## Installation" in p or "out of order" in p for p in problems)
    assert any("section missing: ## Usage" in p for p in problems)


def test_missing_screenshot_is_a_note_in_draft_and_a_problem_in_final(cd, tmp_path: Path) -> None:
    root = _mini_repo(tmp_path, "# X\n\n![s](docs/screenshots/home.png)\n")
    problems: list[str] = []
    pending = cd.check_links(root, problems)
    assert problems == [] and pending == ["docs/screenshots/home.png"]
    cd.check_links(root, problems, final=True)
    assert any("not captured yet" in p for p in problems)


def test_checker_flags_stale_interface_words_outside_author_blocks(cd, tmp_path: Path) -> None:
    readme = (
        "# X\n\n"
        "<!-- PENDING AUTHOR APPROVAL: description -->\n"
        "A Home with theme tabs.\n"
        "<!-- /PENDING -->\n\n"
        "Press the Approve button. Videos open in a Watching tab. Make a theme tab.\n"
        "Open the Home. Manage and Cleanup are pages of the plugin. Each call is started by you.\n"
        "Fine: `tube_theme_create`, ![t](docs/screenshots/theme-tab-preview.png), $HOME, "
        "the Home on youtube.com.\n"
    )
    root = _mini_repo(tmp_path, readme)
    problems: list[str] = []
    cd.check_wording(root, problems)
    en = [p for p in problems if p.startswith("README.md:")]
    assert all(":4:" not in p for p in en), en  # inside the author block: not flagged
    for why in ("Approve", "Watch section", "topic tab", "Subscriptions", "sections", "nobody"):
        assert any(why in p for p in en), (why, en)
    assert all(":9:" not in p for p in en), en  # code, image file names, $HOME, youtube.com


def test_pending_code_is_allowed_in_draft_and_refused_in_final(cd, tmp_path: Path) -> None:
    root = _mini_repo(tmp_path, "# X\n")
    (root / "SECURITY.md").write_text(
        "# S\n\n<!-- PENDING CODE: run-now (replaces the sentence above once it ships) -->\n"
        "- After the fix.\n<!-- /PENDING CODE -->\n",
        encoding="utf-8",
    )
    problems: list[str] = []
    cd.check_pending_code(root, problems)
    assert problems == []
    cd.check_pending_code(root, problems, final=True)
    assert any("PENDING CODE" in p and "SECURITY.md" in p for p in problems)


def test_checker_flags_an_unclosed_or_unexplained_pending_code_block(cd, tmp_path: Path) -> None:
    root = _mini_repo(tmp_path, "# X\n\n<!-- PENDING CODE: -->\nText.\n<!-- /PENDING CODE -->\n")
    (root / "SECURITY.md").write_text("<!-- PENDING CODE: x (why) -->\nText.\n", encoding="utf-8")
    problems: list[str] = []
    cd.check_pending_code(root, problems)
    assert any("README.md" in p and "reason" in p for p in problems), problems
    assert any("SECURITY.md" in p and "not closed" in p for p in problems), problems


def test_checker_flags_text_that_is_no_longer_true(cd, tmp_path: Path) -> None:
    readme = (
        "# X\n\n"
        "This is the first version. There is no history page in this version.\n"
        "The Desktop pages in this version have no button that calls them.\n"
        "Fine: the first run, version 0.2.0.\n"
    )
    pt = "# X\n\nEsta é a primeira versão.\n"
    root = _mini_repo(tmp_path, readme, pt)
    problems: list[str] = []
    cd.check_wording(root, problems)
    en = [p for p in problems if p.startswith("README.md:")]
    assert any(":3:" in p and "first version" in p for p in en), en
    assert any(":3:" in p and "History" in p for p in en), en
    assert any(":4:" in p and "Import backup" in p for p in en), en
    assert all(":5:" not in p for p in en), en
    assert any(p.startswith("README.pt-BR.md:3:") for p in problems), problems


def test_pending_e2e_is_allowed_in_draft_and_refused_in_final(cd, tmp_path: Path) -> None:
    root = _mini_repo(
        tmp_path, "# X\n\n<!-- PENDING E2E: confirm against the final run -->\nRan.\n"
    )
    problems: list[str] = []
    cd.check_pending_e2e(root, problems)
    assert problems == []
    cd.check_pending_e2e(root, problems, final=True)
    assert any("PENDING E2E" in p and "README.md:3" in p for p in problems), problems


def test_checker_flags_a_pending_e2e_mark_without_a_reason(cd, tmp_path: Path) -> None:
    root = _mini_repo(tmp_path, "# X\n\n<!-- PENDING E2E: -->\nRan.\n")
    problems: list[str] = []
    cd.check_pending_e2e(root, problems)
    assert any("README.md:3" in p and "reason" in p for p in problems), problems


def _ext_repo(tmp: Path, security: str, guide: str, disclosure: str) -> Path:
    root = _mini_repo(tmp, "# X\n")
    (root / "extension").mkdir()
    (root / "extension" / "manifest.json").write_text(
        '{"permissions": ["storage", "tabs"], "host_permissions": ["http://127.0.0.1/*"],'
        ' "commands": {"toggle-bar": {"suggested_key": {"default": "Alt+Shift+Y",'
        ' "mac": "MacCtrl+Shift+Y"}}}}',
        encoding="utf-8",
    )
    (root / "SECURITY.md").write_text(security, encoding="utf-8")
    (root / "docs" / "user").mkdir(parents=True)
    (root / "docs" / "user" / "browser.md").write_text(guide, encoding="utf-8")
    (root / "plugin" / "README.md").write_text(
        f"# P\n\n## Disclosure\n\n{disclosure}\n\n## Known limitations\n", encoding="utf-8"
    )
    return root


def test_checker_wants_the_shortcut_and_the_permissions_of_the_manifest(cd, tmp_path: Path) -> None:
    root = _ext_repo(
        tmp_path,
        security="Ctrl+Shift+Y opens the bar.",
        guide="Press Alt+Shift+Y.",
        disclosure="Permissions: `storage`.",
    )
    problems: list[str] = []
    cd.check_extension_docs(root, problems)
    text = "\n".join(problems)
    assert "SECURITY.md" in text and "Alt+Shift+Y" in text
    assert "docs/user/browser.md" in text and "Control+Shift+Y" in text
    assert "SECURITY.md" in text and "`commands`" in text
    assert "plugin/README.md" in text and "`tabs`" in text and "`http://127.0.0.1/*`" in text
    assert any("browser writes" in p for p in problems), problems


def test_checker_wants_the_real_labels_in_the_browser_guide(cd, tmp_path: Path) -> None:
    root = _mini_repo(tmp_path, "# X\n")
    loc = root / "extension" / "src" / "locales" / "en"
    loc.mkdir(parents=True)
    (loc / "sidebar.json").write_text('{"pos_right": "Dock on the right"}', encoding="utf-8")
    (root / "docs" / "user").mkdir(parents=True)
    (root / "docs" / "user" / "browser.md").write_text("Pick Docked on the right.\n", "utf-8")
    problems: list[str] = []
    cd.check_guide_labels(root, problems, labels=(("extension", "sidebar", "pos_right"),))
    assert any("Dock on the right" in p for p in problems), problems
    (root / "docs" / "user" / "browser.md").write_text('Pick "Dock on the right".\n', "utf-8")
    problems = []
    cd.check_guide_labels(root, problems, labels=(("extension", "sidebar", "pos_right"),))
    assert problems == []


def test_checker_wants_the_same_install_commands_in_both_readmes(cd, tmp_path: Path) -> None:
    def readme(selector: str, section: str, cmd: str) -> str:
        return (
            f"# X\n\nWhat it is.\n\n{selector}\n\n![l](https://img.shields.io/badge/a-b-c)\n\n"
            f"![c](assets/c.jpg)\n\n{section}\n\n```bash\n{cmd}\n```\n"
        )

    root = _mini_repo(
        tmp_path,
        readme("**English** · [Português](README.pt-BR.md)", "## Installation", "a install"),
        readme("[English](README.md) · **Português**", "## Instalação", "a instalar"),
    )
    problems: list[str] = []
    cd.check_root_layout(root, problems)
    assert any("install commands" in p for p in problems), problems


def test_checker_flags_catalog_media_outside_the_cover_and_screenshots(cd, tmp_path: Path) -> None:
    root = _mini_repo(tmp_path, "# X\n\n![s](docs/screenshots/home.png)\n")
    (root / "plugin" / "README.md").write_text("![s](../docs/screenshots/home.png)\n", "utf-8")
    (root / "docs" / "catalog").mkdir(parents=True)
    base = "https://raw.githubusercontent.com/o/r/TODO(area-96)/"
    (root / "docs" / "catalog" / f"{cd.CATALOG_NAME}.yaml").write_text(
        "sha: TODO(area-96)\n"
        f"image: {base}docs/catalog/banner.png\n"
        "screenshots:\n"
        f"  - {base}docs/design/shots/a.png\n"
        f"  - {base}docs/screenshots/other.png\n"
        + "".join(f"  - {base}docs/screenshots/home.png\n" for _ in range(6)),
        encoding="utf-8",
    )
    problems: list[str] = []
    cd.check_catalog_media(root, problems)
    text = "\n".join(problems)
    assert "image" in text and "assets/" in text
    assert "docs/design/shots/a.png" in text
    assert "other.png" in text
    assert "at most 6" in text


# ------------------------------------------------------------------------------------------
# --final: the entry's pin, its known issues and the PR text (F-13, E-03, E-06, E-12)
# ------------------------------------------------------------------------------------------

SHA_A = "a" * 40
SHA_B = "b" * 40


def _entry_repo(tmp: Path, *, sha: str, issues: list[str], version: str = "0.2.2") -> Path:
    (tmp / "plugin").mkdir(parents=True)
    (tmp / "plugin" / "plugin.yaml").write_text(f"version: {version}\n", encoding="utf-8")
    (tmp / "docs" / "catalog").mkdir(parents=True)
    body = "".join(f"  - {i!r}\n" for i in issues)
    (tmp / "docs" / "catalog" / f"{PLUGIN_ID}.yaml").write_text(
        f'sha: {sha}\nversion: "{version}"\nknown_issues:\n{body}', encoding="utf-8"
    )
    return tmp


def test_final_pin_must_be_the_candidate_in_next_sha(cd, tmp_path: Path) -> None:
    root = _entry_repo(tmp_path / "r", sha=SHA_A, issues=[])
    sha_file = tmp_path / "next-sha.txt"
    sha_file.write_text(SHA_B + "\n", encoding="utf-8")
    problems: list[str] = []
    cd.check_final_entry(root, problems, sha_file=sha_file)
    assert any("next-sha.txt" in p and SHA_B in p for p in problems), problems
    sha_file.write_text(SHA_A + "\n", encoding="utf-8")
    problems = []
    cd.check_final_entry(root, problems, sha_file=sha_file)
    assert problems == []
    # no candidate file on this machine: the pin is not compared, the placeholder still fails
    problems = []
    cd.check_final_entry(root, problems, sha_file=tmp_path / "missing.txt")
    assert problems == []
    root = _entry_repo(tmp_path / "t", sha="TODO(area-96)", issues=[])
    problems = []
    cd.check_final_entry(root, problems, sha_file=tmp_path / "missing.txt")
    assert any("TODO(area-96)" in p for p in problems), problems


def test_final_refuses_measured_placeholders(cd, tmp_path: Path) -> None:
    root = _entry_repo(tmp_path, sha=SHA_A, issues=["Version 0.2.2: none."])
    (root / "README.md").write_text("What has been run: TODO(V4)\n", encoding="utf-8")
    problems: list[str] = []
    cd.check_final_entry(root, problems, sha_file=root / "absent.txt")
    assert any("README.md: TODO(V" in p for p in problems), problems
    (root / "README.md").write_text("What has been run: two computers.\n", encoding="utf-8")
    problems = []
    cd.check_final_entry(root, problems, sha_file=root / "absent.txt")
    assert not any("TODO(V" in p for p in problems), problems


def test_final_known_issues_describe_the_pinned_version(cd, tmp_path: Path) -> None:
    stale = [
        "In version 0.2.1, the extension can only connect on the same computer.",
        "For 0.2.1 (Google Chrome 158): installed. Not yet run in 0.2.1: Telegram.",
    ]
    root = _entry_repo(tmp_path / "old", sha=SHA_A, issues=stale)
    problems: list[str] = []
    cd.check_final_entry(root, problems, sha_file=tmp_path / "missing.txt")
    flagged = [p for p in problems if "known_issues" in p and "0.2.1" in p]
    assert {p.split("known_issues[")[1][0] for p in flagged} == {"1", "2"}, problems
    assert len(flagged) == 3, problems  # "For 0.2.1" and "Not yet run in 0.2.1" both count
    fresh = [
        "In version 0.2.2, pairing from another computer ran outside a browser only.",
        "Earlier versions: reading 877 subscriptions (0.2.0, Chrome 157).",
    ]
    root = _entry_repo(tmp_path / "new", sha=SHA_A, issues=fresh)
    problems = []
    cd.check_final_entry(root, problems, sha_file=tmp_path / "missing.txt")
    assert problems == []


def _pr_repo(tmp: Path, text: str) -> Path:
    root = _entry_repo(tmp, sha=SHA_A, issues=[])
    (root / "docs" / "catalog" / "PR-0.2.2.md").write_text(text, encoding="utf-8")
    return root


GOOD_PR = (
    "# PR text\n\n## What changed since 0.1.0\n\n- one\n\n## What it does\n\n"
    "## Disclosure\n\n- all of it\n"
)


def test_pr_text_describes_the_delta_since_the_published_entry(cd, tmp_path: Path) -> None:
    problems: list[str] = []
    cd.check_pr_text(_pr_repo(tmp_path / "good", GOOD_PR), problems)
    assert problems == []
    bad = "## What changed since 0.2.1\n\nNew lines, for review against 0.2.1:\n"
    problems = []
    cd.check_pr_text(_pr_repo(tmp_path / "bad", bad), problems)
    text = "\n".join(problems)
    assert "since 0.2.1" in text and "against 0.2.1" in text
    assert "What changed since 0.1.0" in text and "Disclosure" in text


def test_the_pr_text_of_this_version_passes_the_final_check(cd) -> None:
    assert _run(cd.check_pr_text) == []


def test_the_entry_known_issues_pass_the_final_check(cd, tmp_path: Path) -> None:
    problems = _run(cd.check_final_entry, sha_file=tmp_path / "missing.txt")
    assert [p for p in problems if "known_issues" in p] == []
