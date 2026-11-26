"""Plan B15 (U06-F7, U06-F8): the tool descriptions say what the tools really do.

- ``tube_status`` starts the local endpoint the browser extension connects to (``_impl.run_status``
  calls ``wiring.ensure_ext_server``) and may start an RSS check;
- ``tube_theme_create`` stores the preview as a draft row that ``Themes.expire`` deletes after
  ``PREVIEW_TTL_S``: "nothing is saved" was not true.

Snapshot: every model-facing description (``TOOLS``) and the theme preview's ``next`` text are
pinned in ``tests/snapshots/tool_descriptions.json``. Changing a description is a deliberate,
reviewed act: edit the JSON in the same commit (the strings go to Pedro's approval batch).
The JSON writes the plugin id as ``{PLUGIN_ID}`` (``tube_status`` names the skill to load,
``catalog.SKILL_NAME`` = ``<id>:<id>``), so the id literal stays in ``plugin/_id.py`` only
(``scripts/check_id_literal.py``).
"""

from __future__ import annotations

import importlib
import json
from pathlib import Path
from typing import Any

from tube_pkg._id import PLUGIN_ID

SNAPSHOT = Path(__file__).resolve().parent / "snapshots" / "tool_descriptions.json"


def _catalog() -> Any:
    return importlib.import_module("tube_pkg.tools.catalog")


def _current() -> dict[str, str]:
    impl = importlib.import_module("tube_pkg.tools._impl")
    out = {spec.name: spec.description for spec in _catalog().TOOLS}
    out["_impl.THEME_PREVIEW_NEXT"] = getattr(impl, "THEME_PREVIEW_NEXT", "<missing>")
    return out


def test_tool_descriptions_match_the_snapshot() -> None:
    raw = json.loads(SNAPSHOT.read_text(encoding="utf-8"))
    want = {name: text.replace("{PLUGIN_ID}", PLUGIN_ID) for name, text in raw.items()}
    got = _current()
    assert sorted(got) == sorted(want), "a tool was added or removed: update the snapshot"
    changed = [name for name in want if got[name] != want[name]]
    assert not changed, "descriptions changed (update the snapshot on purpose): " + ", ".join(
        f"{n}: {got[n]!r}" for n in changed
    )


def test_status_description_discloses_side_effects() -> None:
    desc = {s.name: s.description for s in _catalog().TOOLS}["tube_status"]
    assert "starts the browser extension's own server" in desc
    # B-04: with the local network turned on, the call binds it too, so the text must say so
    assert "127.0.0.1" not in desc or "local network" in desc
    assert "local network when the user turned it on in Hermes Desktop" in desc
    assert "RSS check" in desc


def test_theme_create_description_matches_storage() -> None:
    themes = importlib.import_module("tube_pkg.core.themes")
    days = themes.PREVIEW_TTL_S // 86_400
    desc = {s.name: s.description for s in _catalog().TOOLS}["tube_theme_create"]
    assert "nothing is applied or saved" not in desc
    assert "stored as a draft" in desc and f"expires after {days} days" in desc
    nxt = _current()["_impl.THEME_PREVIEW_NEXT"]
    assert "nothing was saved" not in nxt
    assert "draft" in nxt and f"{days} days" in nxt


# V02-F1 (decision D3): approval of a cleanup happens only in Hermes Desktop or with /tube cleanup
# in the local Hermes CLI; on a chat app /tube cleanup only lists. Model- and user-facing text in
# code must say so. (SKILL.md is reviewed with the docs batch; it is not code.)

_APPROVE = ("approve", "aprov")
_CHAT_PLATFORMS = ("telegram", "messaging", "mensage")


def _sentences(text: str) -> list[str]:
    return [s.strip() for s in text.replace(";", ".").split(".") if s.strip()]


def _approval_texts() -> dict[str, str]:
    out = {spec.name: spec.description for spec in _catalog().TOOLS}
    impl = importlib.import_module("tube_pkg.tools._impl")
    out["_impl.NO_APPROVAL"] = impl.NO_APPROVAL
    return out


def test_tool_texts_match_no_approval() -> None:
    for name, text in _approval_texts().items():
        for sentence in _sentences(text):
            low = sentence.lower()
            if any(a in low for a in _APPROVE):
                assert not any(p in low for p in _CHAT_PLATFORMS), (name, sentence)
