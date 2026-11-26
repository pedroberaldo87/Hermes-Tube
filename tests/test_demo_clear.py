"""Demo mode vs real data: what clearing removes, what stays, and when a demo channel becomes real.

Rules under test:

- clearing removes the videos of the channels that the clear removed, and their state, but keeps
  what the person saved on purpose (a video in a playlist or marked "Watch later") and any video a
  topic tab still points to (``theme_items``); videos of other channels are never touched;
- a one-time sweep (RSS cycle) applies the same rule to the leftovers of a clear made before
  this rule existed;
- a demo channel that the sync reports as a real subscription becomes real data: origin of the
  sync, without the ⭐ and the folder the demo gave it (unless the person changed them);
- a demo channel the person moved into a folder of their own stays when the demo is cleared.
"""

from __future__ import annotations

from collections.abc import Iterator
from pathlib import Path
from typing import Any

import fakes.world as fake_world_module
import pytest
from fakes import FakeClock, FakeSettings, FakeYouTube, build_fake_world

from tube_pkg.core import changes as CG
from tube_pkg.core import channels as CH
from tube_pkg.core import db as core_db
from tube_pkg.core import demo as DM
from tube_pkg.core import importers as IM
from tube_pkg.core import refresh as R
from tube_pkg.core import types as T
from tube_pkg.core import video_state as VS

FIRESHIP = "UCsBjURrPoezykLs9EqgamOA"  # tech, ⭐ in the catalog
MKBHD = "UCBJycsmduvYEL83R_U4JriQ"  # tech, no ⭐
LTT = "UCXuqSBlHAE6Xw-yeJA0Tunw"  # tech, no ⭐
KURZGESAGT = "UCsXVk37bltHxD1rDPwtNM8Q"  # science, no ⭐
KENJI = "UCqqJQ_cXSat0KIAVfIfKkVA"  # cooking, ⭐ in the catalog
UC_REAL = "UCrealchannel00000000001"
UC_THEME = "UCthemechannel0000000001"  # only in a saved topic tab, never followed


# --------------------------------------------------------------------------- world


@pytest.fixture
def w(monkeypatch: pytest.MonkeyPatch, tmp_path: Path, clock: FakeClock) -> Iterator[Any]:
    def make_changelog(db: Any, *, clock: Any = None, ids: Any = None) -> Any:
        return CG.build(db=db, settings=FakeSettings(), clock=clock)

    def make_channels(
        db: Any, *, changelog: Any, youtube: Any = None, clock: Any = None, ids: Any = None
    ) -> Any:
        return CH.build(
            db=db,
            settings=FakeSettings(),
            youtube=youtube or FakeYouTube(),
            changelog=changelog,
            clock=clock,
        )

    def make_video_state(db: Any, *, changelog: Any, clock: Any = None, ids: Any = None) -> Any:
        return VS.build(db=db, settings=FakeSettings(), changelog=changelog, clock=clock)

    def make_demo(db: Any, *, settings: Any, channels: Any, taxonomy: Any, tabs: Any,
                  clock: Any = None, ids: Any = None) -> Any:  # fmt: skip
        return DM.build(
            db=db, settings=settings, channels=channels, taxonomy=taxonomy, tabs=tabs, clock=clock
        )

    def make_data(db: Any, *, settings: Any, channels: Any, taxonomy: Any, tabs: Any,
                  video_state: Any, demo: Any, changelog: Any, clock: Any = None,
                  ids: Any = None) -> Any:  # fmt: skip
        return IM.build(
            db=db,
            settings=settings,
            channels=channels,
            taxonomy=taxonomy,
            tabs=tabs,
            video_state=video_state,
            demo=demo,
            changelog=changelog,
            clock=clock,
        )

    monkeypatch.setattr(fake_world_module, "FakeChangeLog", make_changelog)
    monkeypatch.setattr(fake_world_module, "FakeChannelService", make_channels)
    monkeypatch.setattr(fake_world_module, "FakeVideoStateService", make_video_state)
    monkeypatch.setattr(fake_world_module, "FakeDemoLoader", make_demo)
    monkeypatch.setattr(fake_world_module, "FakeDataOps", make_data)
    db = core_db.build(path=str(tmp_path / "demo-clear.db"))
    world = build_fake_world(db, clock=clock)
    assert isinstance(world.demo, DM.DemoLoader) and isinstance(world.data, IM.DataOps)
    yield world
    db.close()


_SEQ = iter(range(1, 10_000))


def add_video(w: Any, channel_id: str, *, origin: str = "rss") -> str:
    vid = f"vidx{next(_SEQ):07d}"
    assert len(vid) == 11
    w.db.execute(
        "INSERT INTO videos (id, channel_id, title, first_seen_at, origin) VALUES (?, ?, ?, ?, ?)",
        (vid, channel_id, f"title {vid}", w.clock.now(), origin),
    )
    return vid


def set_state(w: Any, vid: str, state: str) -> None:
    w.db.execute(
        "INSERT INTO video_state (video_id, state, updated_at) VALUES (?, ?, ?)"
        " ON CONFLICT (video_id) DO UPDATE SET state = excluded.state",
        (vid, state, w.clock.now()),
    )


def add_to_playlist(w: Any, vid: str) -> None:
    now = w.clock.now()
    w.db.execute(
        "INSERT OR IGNORE INTO playlists (id, name, created_at, updated_at)"
        " VALUES ('pl_mine', 'Mine', ?, ?)",
        (now, now),
    )
    w.db.execute(
        "INSERT INTO playlist_items (playlist_id, video_id, position, added_at)"
        " VALUES ('pl_mine', ?, 0, ?)",
        (vid, now),
    )


def save_topic_tab(w: Any, vids: list[str]) -> None:
    now = w.clock.now()
    w.db.execute(
        "INSERT INTO themes (id, query, name, status, created_at, updated_at)"
        " VALUES ('th_espresso', 'espresso', 'Espresso', 'saved', ?, ?)",
        (now, now),
    )
    for vid in vids:
        w.db.execute(
            "INSERT INTO theme_items (theme_id, video_id, source, verdict)"
            " VALUES ('th_espresso', ?, 'search', 'keep')",
            (vid,),
        )


def video_ids(w: Any) -> set[str]:
    return {r["id"] for r in w.db.query("SELECT id FROM videos")}


def state_ids(w: Any) -> set[str]:
    return {r["video_id"] for r in w.db.query("SELECT video_id FROM video_state")}


def folder_named(w: Any, name: str) -> Any:
    return next(f for f in w.taxonomy.list_folders() if f.name == name)


def sync_subscribed(w: Any, *channel_ids: str) -> None:
    w.channels.upsert_many(
        [T.ChannelIn(title=f"title {c}", channel_id=c) for c in channel_ids],
        source=T.ChannelSource.extension,
        relation=T.Relation.subscribed,
    )


def make_refresher(w: Any) -> Any:
    return R.Refresher(
        db=w.db,
        settings=w.settings,
        youtube=w.youtube,
        channels=w.channels,
        video_store=R.build_video_store(db=w.db, settings=w.settings, clock=w.clock),
        feed=w.feed,
        events=w.events,
        changelog=w.changelog,
        ext_endpoint_up=w.ext_endpoint_up,
        clock=w.clock,
        cold_start_pages=0,
    )


# --------------------------------------------------------------------------- clearing: videos


def test_clear_removes_demo_videos_but_keeps_what_the_person_saved(w: Any) -> None:
    w.settings.set("language", "en")
    w.channels.upsert_many(
        [T.ChannelIn(title="Real", channel_id=UC_REAL)],
        source=T.ChannelSource.link,
        relation=T.Relation.followed,
    )
    real_video = add_video(w, UC_REAL)
    w.data.load_demo()

    plain = add_video(w, FIRESHIP)
    seen = add_video(w, FIRESHIP)
    set_state(w, seen, "seen")
    later = add_video(w, KURZGESAGT)
    set_state(w, later, "later")
    in_playlist = add_video(w, KURZGESAGT)
    add_to_playlist(w, in_playlist)
    # a saved topic tab: one video from a channel nobody follows, one from a demo channel
    theme_foreign = add_video(w, UC_THEME, origin="search")
    theme_demo = add_video(w, MKBHD, origin="search")
    theme_demo_rss = add_video(w, LTT)
    save_topic_tab(w, [theme_foreign, theme_demo, theme_demo_rss])

    report = w.data.clear_demo()

    assert report.channels > 0
    left = video_ids(w)
    assert plain not in left and seen not in left, "demo videos stayed behind"
    assert seen not in state_ids(w), "state of a removed video stayed behind"
    assert {later, in_playlist} <= left, "a video the person saved was deleted"
    assert w.db.query_one("SELECT state FROM video_state WHERE video_id = ?", (later,)) == {
        "state": "later"
    }
    assert {theme_foreign, theme_demo, theme_demo_rss} <= left, "a topic tab lost its videos"
    assert real_video in left
    rows = w.db.query("SELECT COUNT(*) AS n FROM theme_items WHERE theme_id = 'th_espresso'")
    assert rows == [{"n": 3}]


def test_undo_of_the_demo_load_also_removes_its_videos(w: Any) -> None:
    w.data.load_demo()
    plain = add_video(w, FIRESHIP)
    later = add_video(w, FIRESHIP)
    set_state(w, later, "later")
    rec = next(r for r in w.changelog.list(limit=50) if r.action is T.ChangeAction.demo_load)
    w.changelog.undo(rec.id, targets=w.targets())
    assert w.channels.list(T.ChannelFilter(source=T.ChannelSource.demo)) == []
    assert plain not in video_ids(w)
    assert later in video_ids(w)


def test_one_time_sweep_of_videos_left_by_an_older_clear(w: Any) -> None:
    """Database cleared before this fix: demo channels are gone, their videos are not."""
    old_plain = add_video(w, FIRESHIP)
    old_seen = add_video(w, KENJI)
    set_state(w, old_seen, "seen")
    old_later = add_video(w, KENJI)
    set_state(w, old_later, "later")
    old_playlist = add_video(w, MKBHD)
    add_to_playlist(w, old_playlist)
    foreign = add_video(w, UC_THEME, origin="search")
    foreign_rss = add_video(w, UC_THEME)  # not a demo channel: never swept
    theme_demo = add_video(w, LTT)
    save_topic_tab(w, [foreign, theme_demo])

    ref = make_refresher(w)
    ref.refresh_all(timeout=10)

    left = video_ids(w)
    assert old_plain not in left and old_seen not in left
    assert old_seen not in state_ids(w)
    assert {old_later, old_playlist, foreign, foreign_rss, theme_demo} <= left

    # one time only: later rows are not swept by the cycle again
    again = add_video(w, FIRESHIP)
    ref.refresh_all(timeout=10)
    assert again in video_ids(w)


def test_sweep_waits_while_the_demo_is_loaded(w: Any) -> None:
    w.data.load_demo()
    live = add_video(w, FIRESHIP)
    ref = make_refresher(w)
    ref.refresh_all(timeout=10)
    assert live in video_ids(w)  # its channel exists: never an orphan
    w.data.clear_demo()
    assert live not in video_ids(w)
    left_behind = add_video(w, FIRESHIP)  # as if left by a clear of an older version
    ref.refresh_all(timeout=10)
    assert left_behind not in video_ids(w), "the deferred sweep never ran after the clear"


# --------------------------------------------------------------------------- demo → real


def test_demo_channel_that_becomes_a_subscription_becomes_real_data(w: Any) -> None:
    w.settings.set("language", "en")
    w.data.load_demo()
    before = w.channels.get(FIRESHIP)
    assert before.source is T.ChannelSource.demo and before.favorite and before.folder_id

    sync_subscribed(w, FIRESHIP)

    after = w.channels.get(FIRESHIP)
    assert after.relation is T.Relation.subscribed
    assert after.source is T.ChannelSource.extension
    assert after.favorite is False, "the demo ⭐ stayed on a real subscription"
    assert after.folder_id is None, "the demo folder stayed on a real subscription"

    report = w.data.clear_demo()
    assert w.channels.get(FIRESHIP) is not None
    assert report.skipped == 0 and not any("subscriptions" in m for m in report.warnings)


def test_subscription_keeps_what_the_person_changed(w: Any) -> None:
    w.settings.set("language", "en")
    w.data.load_demo()
    mine = w.taxonomy.create_folder("My picks")
    w.channels.move([KENJI], mine.id)  # ⭐ in the catalog, moved by the person
    w.channels.update(MKBHD, T.ChannelPatch(favorite=True))  # no ⭐ in the catalog: starred

    sync_subscribed(w, KENJI, MKBHD)

    kenji = w.channels.get(KENJI)
    assert kenji.source is T.ChannelSource.extension
    assert kenji.folder_id == mine.id, "the person's folder was dropped"
    assert kenji.favorite is False, "the demo ⭐ stayed"
    mkbhd = w.channels.get(MKBHD)
    assert mkbhd.source is T.ChannelSource.extension
    assert mkbhd.favorite is True, "the person's ⭐ was dropped"
    assert mkbhd.folder_id is None


def test_subscription_made_before_the_fix_is_converted_on_the_next_sync(w: Any) -> None:
    w.settings.set("language", "en")
    w.data.load_demo()
    # state written by the old code: subscribed, but still source=demo with the demo ⭐ and folder
    w.db.execute("UPDATE channels SET relation = 'subscribed' WHERE id = ?", (FIRESHIP,))
    sync_subscribed(w, FIRESHIP)
    after = w.channels.get(FIRESHIP)
    assert after.source is T.ChannelSource.extension
    assert after.favorite is False and after.folder_id is None


def test_followed_upsert_does_not_convert_a_demo_channel(w: Any) -> None:
    w.data.load_demo()
    w.channels.upsert_many(
        [T.ChannelIn(title="Fireship", channel_id=FIRESHIP)],
        source=T.ChannelSource.theme,
        relation=T.Relation.followed,
    )
    after = w.channels.get(FIRESHIP)
    assert after.source is T.ChannelSource.demo and after.favorite is True


# --------------------------------------------------------------------------- moved by the person


def test_demo_channel_moved_into_a_folder_of_the_person_stays_on_clear(w: Any) -> None:
    w.settings.set("language", "en")
    w.data.load_demo()
    mine = w.taxonomy.create_folder("Keep these")
    w.channels.move([FIRESHIP, MKBHD], mine.id)
    science = folder_named(w, "Science")
    w.channels.move([LTT], science.id)  # between demo folders: still demo
    kept_video = add_video(w, FIRESHIP)

    report = w.data.clear_demo()

    fireship = w.channels.get(FIRESHIP)
    assert fireship is not None, "a channel the person moved was deleted"
    assert fireship.source is T.ChannelSource.link
    assert fireship.relation is T.Relation.followed
    assert fireship.folder_id == mine.id
    assert fireship.favorite is False, "the demo ⭐ stayed"
    assert w.channels.get(MKBHD) is not None
    assert w.channels.get(LTT) is None
    assert kept_video in video_ids(w)
    assert w.channels.list(T.ChannelFilter(source=T.ChannelSource.demo)) == []
    assert "Science" not in {f.name for f in w.taxonomy.list_folders()}
    assert report.channels == len(DM.load_catalog().channels) - 2
