"""Topic previews nobody saved do not stay in the database forever.

``ThemeService.expire`` deletes previews with no tab after ``PREVIEW_TTL_S``. Before, it only
ran when someone built a new topic: a person who built one preview, lost it (the page reloaded)
and never built another kept the row as ``preview`` forever. ``GET /themes`` (read by the topic
dialog when it opens) now runs it too.
"""

from __future__ import annotations

from typing import Any

from test_themes import llm, rdb, real, rw, standard  # noqa: F401 — fixtures

from tube_pkg.api import themes as api_themes
from tube_pkg.core import themes as TH


def test_get_themes_expires_abandoned_previews(rw: Any, wire: Any) -> None:  # noqa: F811
    w = rw
    standard(w)
    old = w.themes.create("agentes de IA")
    standard(w)
    fresh = w.themes.create("agentes de IA")
    wire.set_many(themes=w.themes)
    w.clock.advance(TH.PREVIEW_TTL_S - 60)
    standard(w)
    newer = w.themes.create("agentes de IA")
    w.clock.advance(120)  # the first two are now past the limit, the third is not
    env = api_themes.get_themes(None, {})
    assert env["ok"], env
    ids = {t["id"] for t in env["data"]["items"]}
    assert old.theme.id not in ids and fresh.theme.id not in ids
    assert newer.theme.id in ids
    assert {t.id for t in w.themes.list()} == {newer.theme.id}


def test_get_themes_still_lists_when_expire_fails(rw: Any, wire: Any) -> None:  # noqa: F811
    w = rw
    standard(w)
    kept = w.themes.create("agentes de IA")

    class Broken:
        def __getattr__(self, name: str) -> Any:
            return getattr(w.themes, name)

        def expire(self, now: Any = None) -> int:
            raise RuntimeError("database is locked")

    wire.set_many(themes=Broken())
    env = api_themes.get_themes(None, {})
    assert env["ok"], env
    assert [t["id"] for t in env["data"]["items"]] == [kept.theme.id]
