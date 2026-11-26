"""A channel title the user edited survives the RSS refresh and the extension sync (plan C3,
U02-F7).

``PATCH_FIELDS`` lists ``title`` as user-editable, but ``update_stats`` (fed by every RSS read)
and the sync merge used to write the feed's title over it within one cycle. The edit now sets
``channels.title_custom`` (schema 4), and both writers leave a custom title alone. Undoing the
edit restores the old title and the old flag, so the feed title takes over again.
"""

from __future__ import annotations

import sqlite3
from collections.abc import Iterator
from pathlib import Path
from typing import Any

import pytest
from fakes import FakeClock, FakeSettings, FakeYouTube

from tube_pkg.core import changes as CG
from tube_pkg.core import channels as CH
from tube_pkg.core import db as core_db
from tube_pkg.core import types as T

CHANNEL = "UCc3titletest0000000000a"


@pytest.fixture
def svc(tmp_path: Path, clock: FakeClock) -> Iterator[Any]:
    db = core_db.build(path=str(tmp_path / "c3.db"))
    settings = FakeSettings()
    changelog = CG.build(db=db, settings=settings, clock=clock)
    channels = CH.build(
        db=db, settings=settings, youtube=FakeYouTube(), changelog=changelog, clock=clock
    )
    channels.upsert_many(
        [T.ChannelIn(title="Feed title", channel_id=CHANNEL)],
        source=T.ChannelSource.extension,
        relation=T.Relation.subscribed,
        actor=T.Actor.extension,
    )
    yield channels, changelog, db
    db.close()


def test_user_title_survives_refresh(svc: Any) -> None:
    channels, _changelog, _db = svc
    channels.update(CHANNEL, T.ChannelPatch(title="My name for it"))
    channels.update_stats(
        [T.ChannelStats(channel_id=CHANNEL, title="Feed title v2", last_video_at=100)]
    )
    ch = channels.get(CHANNEL)
    assert ch.title == "My name for it"
    assert ch.last_video_at == 100, "the other stats are still written"


def test_user_title_survives_extension_sync(svc: Any) -> None:
    channels, _changelog, _db = svc
    channels.update(CHANNEL, T.ChannelPatch(title="My name for it"))
    channels.upsert_many(
        [T.ChannelIn(title="Feed title v2", channel_id=CHANNEL)],
        source=T.ChannelSource.extension,
        relation=T.Relation.subscribed,
        actor=T.Actor.extension,
    )
    assert channels.get(CHANNEL).title == "My name for it"


def test_feed_title_still_updates_an_unedited_channel(svc: Any) -> None:
    channels, _changelog, _db = svc
    channels.update_stats([T.ChannelStats(channel_id=CHANNEL, title="Feed title v2")])
    assert channels.get(CHANNEL).title == "Feed title v2"


def test_undo_of_the_edit_gives_the_title_back_to_the_feed(svc: Any) -> None:
    channels, changelog, _db = svc
    channels.update(CHANNEL, T.ChannelPatch(title="My name for it"))
    (last, *_) = changelog.list(limit=1)
    changelog.undo(last.id, targets=T.UndoTargets(channels=channels))
    assert channels.get(CHANNEL).title == "Feed title"
    channels.update_stats([T.ChannelStats(channel_id=CHANNEL, title="Feed title v2")])
    assert channels.get(CHANNEL).title == "Feed title v2"


def test_schema_has_title_custom(svc: Any) -> None:
    _channels, _changelog, db = svc
    cols = {r["name"] for r in db.query("PRAGMA table_info(channels)")}
    assert "title_custom" in cols


def test_schema_3_database_migrates_and_keeps_titles(tmp_path: Path) -> None:
    path = tmp_path / "v3.db"
    core_db.build(path=str(path)).close()
    conn = sqlite3.connect(path)
    try:
        conn.execute("ALTER TABLE channels DROP COLUMN title_custom")
        conn.execute(
            "INSERT INTO channels (id, title, relation, source, added_at)"
            " VALUES (?, 'Old title', 'subscribed', 'extension', 1)",
            (CHANNEL,),
        )
        conn.execute("UPDATE meta SET value = '3' WHERE key = 'schema_version'")
        conn.commit()
    finally:
        conn.close()
    for _ in range(2):  # idempotent: the second open has nothing to do
        db = core_db.build(path=str(path))
        try:
            assert core_db.schema_version(db) == T.SCHEMA_VERSION
            row = db.query_one("SELECT title, title_custom FROM channels WHERE id = ?", (CHANNEL,))
            assert row == {"title": "Old title", "title_custom": 0}
        finally:
            db.close()
