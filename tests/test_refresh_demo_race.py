"""An RSS cycle that is already running when the demo is cleared.

Loading the demo starts a cycle over its channels; clearing it a few seconds later removes the
channels and their videos while that cycle is still fetching. A feed that arrives after its
channel left ``channels`` must not be stored: nothing else would ever delete those videos (the
one-time sweep of demo leftovers may have run long ago).
"""

from __future__ import annotations

import threading
from typing import Any

from fakes import FakeYouTube
from test_demo_clear import FIRESHIP, KURZGESAGT, MKBHD, make_refresher, video_ids, w  # noqa: F401

from tube_pkg.core import refresh as R
from tube_pkg.core import types as T


def _feed(channel_id: str, n: int) -> T.RssFeed:
    videos = tuple(
        T.VideoIn(
            id=f"{channel_id[-6:]}{i:05d}",
            channel_id=channel_id,
            title=f"video {i} of {channel_id}",
            published_at=1_700_000_000 + i,
        )
        for i in range(n)
    )
    return T.RssFeed(channel=T.ChannelInfo(id=channel_id, title=channel_id), videos=videos)


class _ClearingYouTube(FakeYouTube):
    """Answers every RSS request, but the first one clears the demo before answering (the
    person pressed "Clear demo" while the cycle was fetching)."""

    def __init__(self, world: Any) -> None:
        super().__init__()
        self.world = world
        self.cleared = threading.Event()
        self._mx = threading.Lock()

    def fetch_channel_rss(self, channel_id: str) -> T.RssFeed:
        with self._mx:
            if not self.cleared.is_set():
                self.world.data.clear_demo()
                self.cleared.set()
        return _feed(channel_id, 3)


def test_feed_of_a_channel_removed_during_the_cycle_is_not_stored(w: Any) -> None:  # noqa: F811
    w.settings.set("language", "en")
    w.data.load_demo()
    demo_ids = {c.id for c in w.channels.list(T.ChannelFilter(source=T.ChannelSource.demo))}
    assert {FIRESHIP, MKBHD, KURZGESAGT} <= demo_ids
    # an install that already had real channels: the one-time sweep ran long ago
    w.db.execute(
        "INSERT INTO meta (key, value) VALUES (?, '1')"
        " ON CONFLICT(key) DO UPDATE SET value = excluded.value",
        (R.META_DEMO_SWEPT,),
    )
    yt = _ClearingYouTube(w)
    ref = make_refresher(w)
    ref.youtube = yt

    ref.refresh_all(timeout=30)

    assert yt.cleared.is_set()
    assert w.channels.list(T.ChannelFilter(source=T.ChannelSource.demo)) == []
    rows = w.db.query(
        "SELECT id, channel_id FROM videos WHERE channel_id NOT IN (SELECT id FROM channels)"
        " AND origin = 'rss'"
    )
    assert rows == [], f"{len(rows)} videos of removed demo channels were stored"
    assert not any(v.startswith(FIRESHIP[-6:]) for v in video_ids(w))


def test_feed_of_a_channel_that_stays_is_still_stored(w: Any) -> None:  # noqa: F811
    w.channels.upsert_many(
        [T.ChannelIn(title="Real", channel_id=FIRESHIP)],
        source=T.ChannelSource.link,
        relation=T.Relation.followed,
    )
    yt = FakeYouTube()
    yt.rss[FIRESHIP] = _feed(FIRESHIP, 3)
    ref = make_refresher(w)
    ref.youtube = yt
    report = ref.refresh_all(timeout=30)
    assert report.new_videos == 3
    assert {f"{FIRESHIP[-6:]}{i:05d}" for i in range(3)} <= video_ids(w)


def test_clear_between_the_check_and_the_write_leaves_nothing(w: Any) -> None:  # noqa: F811
    """The narrowest window: the channel still exists when its feed is checked and is removed
    (with its videos) right before the feed is written."""
    w.settings.set("language", "en")
    w.data.load_demo()
    w.db.execute(
        "INSERT INTO meta (key, value) VALUES (?, '1')"
        " ON CONFLICT(key) DO UPDATE SET value = excluded.value",
        (R.META_DEMO_SWEPT,),
    )
    yt = FakeYouTube()
    yt.rss[FIRESHIP] = _feed(FIRESHIP, 3)
    ref = make_refresher(w)
    ref.youtube = yt
    upsert = ref.video_store.upsert
    calls: list[int] = []

    def clear_then_upsert(videos: Any, origin: Any) -> Any:
        if not calls:
            w.data.clear_demo()
        calls.append(len(videos))
        return upsert(videos, origin)

    ref.video_store.upsert = clear_then_upsert
    ref.refresh_channel(FIRESHIP)  # the Manage screen's refresh button: same path as the cycle
    assert calls, "the feed never reached the store"
    assert w.channels.get(FIRESHIP) is None
    assert not any(v.startswith(FIRESHIP[-6:]) for v in video_ids(w))


def test_channel_never_in_the_table_keeps_the_old_behaviour(w: Any) -> None:  # noqa: F811
    """Only a channel that left ``channels`` during the read is skipped; refreshing an id that
    was never there still stores its feed, as before."""
    yt = FakeYouTube()
    yt.rss[FIRESHIP] = _feed(FIRESHIP, 2)
    ref = make_refresher(w)
    ref.youtube = yt
    assert ref.refresh_channel(FIRESHIP).new_videos == 2
