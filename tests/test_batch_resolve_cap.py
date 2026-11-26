"""A sync or import batch resolves at most ``MAX_INLINE_RESOLVES`` channels on the caller's thread
and queues the rest for the background (plan B8, U02-F5).

The real ``YouTubeClient`` runs over ``http.Client`` with a fake transport that answers a channel
page for every ``/@handle`` and counts the requests: no network. A batch of 5000 channels without
an id (the ``ext/sync`` ceiling) makes at most the cap of page requests inline; the rest is in the
resolve queue (``meta.resolve_queue``), which ``resolve_pending`` drains in bounded steps (the
RSS cycle calls it on its own thread).
"""

from __future__ import annotations

import json
import logging
from collections.abc import Iterator
from pathlib import Path
from typing import Any

import pytest
from fakes import FakeClock, FakeSettings

from tube_pkg.core import changes as CG
from tube_pkg.core import channels as CH
from tube_pkg.core import db as core_db
from tube_pkg.core import http as H
from tube_pkg.core import resolve_queue as rq
from tube_pkg.core import types as T
from tube_pkg.core import youtube as Y

N = 5000


def _channel_id(n: int) -> str:
    return f"UCb8{n:020d}"


class ChannelPages:
    """Fake transport: ``/@hN`` → a channel page for ``_channel_id(N)``; counts requests."""

    def __init__(self) -> None:
        self.requests = 0

    def __call__(self, req: H.TransportRequest) -> T.HttpResponse:
        self.requests += 1
        path = req.url.split("?", 1)[0].rsplit("/", 1)[-1]
        if not path.startswith("@h"):
            return T.HttpResponse(404, req.url, {"content-type": "text/html"}, b"")
        n = int(path[2:])
        data = {
            "metadata": {
                "channelMetadataRenderer": {"externalId": _channel_id(n), "title": f"Ch {n}"}
            }
        }
        html = f"<html><body><script>var ytInitialData = {json.dumps(data)};</script></body></html>"
        return T.HttpResponse(200, req.url, {"content-type": "text/html"}, html.encode())


@pytest.fixture
def world(tmp_path: Path, clock: FakeClock) -> Iterator[Any]:
    db = core_db.build(path=str(tmp_path / "b8.db"))
    settings = FakeSettings()
    transport = ChannelPages()
    http = H.Client(settings=settings, transport=transport, sleep=lambda _s: None)
    youtube = Y.build(http=http, settings=settings, clock=clock)
    changelog = CG.build(db=db, settings=settings, clock=clock)
    channels = CH.build(db=db, settings=settings, youtube=youtube, changelog=changelog, clock=clock)
    yield channels, transport, db
    db.close()


def _items(n: int) -> list[T.ChannelIn]:
    return [T.ChannelIn(title=f"Ch {i}", handle=f"@h{i}") for i in range(n)]


def _count(db: Any) -> int:
    return int(db.query_one("SELECT COUNT(*) AS n FROM channels")["n"])


def test_batch_resolve_capped(world: Any) -> None:
    channels, transport, db = world
    cap = getattr(CH, "MAX_INLINE_RESOLVES", 50)
    assert 0 < cap <= 100
    report = channels.upsert_many(
        _items(N), source=T.ChannelSource.extension, relation=T.Relation.subscribed
    )
    assert transport.requests <= cap, "at most the cap of page requests on the request thread"
    assert len(report.inserted) == cap
    assert len(report.unresolved) == N - cap
    assert channels.resolve_queue_size() == N - cap, "the rest waits in the background queue"


def test_queue_drains_in_bounded_steps_and_keeps_the_relation(world: Any) -> None:
    channels, transport, db = world
    cap = CH.MAX_INLINE_RESOLVES
    channels.upsert_many(
        _items(3 * cap), source=T.ChannelSource.extension, relation=T.Relation.subscribed
    )
    before = transport.requests
    assert channels.resolve_pending() == cap
    assert transport.requests - before <= cap
    assert _count(db) == 2 * cap
    assert channels.resolve_queue_size() == cap
    assert channels.resolve_pending() == cap
    assert channels.resolve_queue_size() == 0
    assert channels.resolve_pending() == 0, "empty queue: nothing to do, no request"
    assert _count(db) == 3 * cap
    rels = {r["relation"] for r in db.query("SELECT relation FROM channels")}
    assert rels == {"subscribed"}


def test_same_batch_twice_does_not_queue_twice(world: Any) -> None:
    channels, _transport, _db = world
    cap = CH.MAX_INLINE_RESOLVES
    items = _items(cap + 10)
    for _ in range(2):
        channels.upsert_many(items, source=T.ChannelSource.extension)
    assert channels.resolve_queue_size() == 10


def test_unresolvable_entries_leave_the_queue_after_the_attempts(world: Any) -> None:
    channels, _transport, _db = world
    cap = CH.MAX_INLINE_RESOLVES
    bad = [T.ChannelIn(title=f"Gone {i}", handle=f"@gone{i}") for i in range(cap + 3)]
    channels.upsert_many(bad, source=T.ChannelSource.extension)
    assert channels.resolve_queue_size() == 3
    for _ in range(CH.RESOLVE_ATTEMPTS):
        assert channels.resolve_pending() == 0
    assert channels.resolve_queue_size() == 0


def test_rss_cycle_drains_one_step(world: Any, monkeypatch: pytest.MonkeyPatch) -> None:
    """The RSS cycle (its own thread in production; ``wait=True`` here) runs one drain step."""
    from fakes import build_fake_world
    from test_refresh import make_refresher

    channels, _transport, db = world
    fake = build_fake_world(db, clock=FakeClock())
    calls: list[int] = []
    monkeypatch.setattr(
        fake.channels, "resolve_pending", lambda: calls.append(1) or 0, raising=False
    )
    ref = make_refresher(fake)
    assert ref.kick_if_due(force=True, wait=True) == "started"
    assert calls == [1]


# V01-F8: the queue never loses an entry silently. The cap and the attempt limit log and count
# what they drop (``rq.dropped``), and a drain that dies between ``take`` and its writes leaves its
# entries leased, not gone: another drain takes them once the lease ran out.


def _entries(n: int, prefix: str = "q") -> list[dict[str, Any]]:
    items = [T.ChannelIn(title=f"{prefix} {i}", handle=f"@{prefix}{i}") for i in range(n)]
    return [
        rq.entry_for(i, source=T.ChannelSource.extension, relation=None, actor=T.Actor.user)
        for i in items
    ]


def test_cap_overflow_is_logged_and_counted(world: Any, caplog: pytest.LogCaptureFixture) -> None:
    _channels, _transport, db = world
    with caplog.at_level(logging.WARNING, logger=rq.__name__):
        rq.add(db, _entries(rq.MAX_QUEUE + 7))
    assert rq.size(db) == rq.MAX_QUEUE
    assert rq.dropped(db) == 7
    warned = [r.getMessage() for r in caplog.records if r.levelno >= logging.WARNING]
    assert any("7" in m and "dropped" in m for m in warned), warned
    assert _entries(1)[0]["handle"] not in {e["handle"] for e in rq.take(db, rq.MAX_QUEUE)}


def test_given_up_entries_are_counted(world: Any) -> None:
    channels, _transport, db = world
    cap = CH.MAX_INLINE_RESOLVES
    bad = [T.ChannelIn(title=f"Gone {i}", handle=f"@gone{i}") for i in range(cap + 3)]
    channels.upsert_many(bad, source=T.ChannelSource.extension)
    for _ in range(CH.RESOLVE_ATTEMPTS):
        channels.resolve_pending()
    assert channels.resolve_queue_size() == 0
    assert rq.dropped(db) == 3


def test_a_drain_that_dies_after_take_loses_nothing(world: Any) -> None:
    _channels, _transport, db = world
    rq.add(db, _entries(10))
    taken = rq.take(db, 4, now=1000.0)  # ... and the process is killed before any write
    assert len(taken) == 4
    assert rq.size(db) == 10, "taken entries stay in the queue until the drain finishes"
    again = rq.take(db, 10, now=1001.0)
    assert {e["handle"] for e in again}.isdisjoint({e["handle"] for e in taken}), "leased"
    later = rq.take(db, 10, now=1000.0 + rq.LEASE_S + 1)
    assert {e["handle"] for e in taken} <= {e["handle"] for e in later}, "lease ran out"
    assert rq.dropped(db) == 0


def test_a_stopped_drain_gives_its_entries_back(
    world: Any, monkeypatch: pytest.MonkeyPatch
) -> None:
    """A code swap stops the drain mid-step: its entries are free again at once, not after the
    lease, and no attempt is counted."""
    from tube_pkg.core import background

    channels, _transport, db = world
    rq.add(db, _entries(5))

    def stopped(_ref: str) -> Any:
        raise background.Stopped()

    monkeypatch.setattr(channels, "_lookup", stopped)
    with pytest.raises(background.Stopped):
        channels.resolve_pending()
    back = rq.take(db, 10)
    assert len(back) == 5 and {e["attempts"] for e in back} == {0}
