"""Search broker: the wait window only opens with proof that the extension runs searches.

A paired browser that is online is not enough: the extension of this version never claims
delegated search jobs. Proof = some device fetched ``GET /ext/search-jobs`` within
``T.SEARCH_EXECUTOR_WINDOW_S`` (an extension that executes searches polls that route on every
state read, even with ``search_pending = 0``). Without proof the jobs are born ``expired`` and the
host runs the searches at once.
"""

from __future__ import annotations

from typing import Any

from fakes import FakeClock, FakeSettings, FakeYouTube

from tube_pkg.core import search_jobs as SJ
from tube_pkg.core import types as T
from tube_pkg.ext import search as ext_search

CH = "UC" + "a" * 22
DEVICE = T.Device(id="dev_a", name="Chrome", created_at=1)


class _Time:
    """Fake ``monotonic``/``sleep`` that moves the ``FakeClock`` along."""

    def __init__(self, clock: FakeClock) -> None:
        self.clock = clock
        self.base = clock.now()
        self.t = 0.0
        self.slept: list[float] = []
        self.on_sleep: Any = None

    def monotonic(self) -> float:
        return self.t

    def sleep(self, seconds: float) -> None:
        self.slept.append(seconds)
        self.t += seconds
        self.clock.set(self.base + int(self.t))
        if self.on_sleep is not None:
            self.on_sleep(len(self.slept))


class _Devices:
    def __init__(self, online: bool = True) -> None:
        self.online = online

    def any_seen_within(self, seconds: float = T.DEVICE_ONLINE_WINDOW_S) -> bool:
        return self.online


def _hit(n: int) -> T.SearchHit:
    return T.SearchHit(video_id=f"v{n:010d}", title=f"video {n}", channel_id=CH, channel_title="C")


def _make(db: Any, clock: FakeClock, *, online: bool = True) -> tuple[Any, _Time, FakeYouTube]:
    yt = FakeYouTube()
    for i in range(4):
        yt.add_search(f"q{i}", [_hit(i)])
    ft = _Time(clock)
    searcher = SJ.SearcherImpl(
        db=db,
        settings=FakeSettings(),
        youtube=yt,
        devices=_Devices(online),
        ext_endpoint_up=lambda: True,
        clock=clock,
        sleep=ft.sleep,
        monotonic=ft.monotonic,
    )
    return searcher, ft, yt


def _reqs(n: int) -> list[T.SearchRequest]:
    return [T.SearchRequest(query=f"q{i}") for i in range(n)]


def test_paired_browser_without_proof_does_not_wait(db: Any, clock: FakeClock) -> None:
    searcher, ft, yt = _make(db, clock)
    out = searcher.search_many(_reqs(4))
    assert ft.slept == [], "waited for an extension that never runs searches"
    assert searcher.stats["windows"] == 0
    assert searcher.stats["last"]["waited"] is False
    assert [o.via for o in out] == [T.SearchVia.host] * 4
    assert all(len(o.hits) == 1 for o in out)
    # the jobs are only a record: none was ever offered to the extension
    rows = db.query("SELECT status FROM search_jobs")
    assert len(rows) == 4 and {r["status"] for r in rows} == {"expired"}
    assert searcher.pending_count() == 0


def test_idle_poll_of_search_jobs_is_the_proof(db: Any, clock: FakeClock) -> None:
    searcher, ft, yt = _make(db, clock)
    # an extension that executes searches polls the route even with nothing pending
    assert searcher.claim("dev_a") == []
    answered: list[str] = []

    def extension(n: int) -> None:
        if n == 1:
            for i, job in enumerate(searcher.claim("dev_a", limit=8)):
                searcher.complete(job.id, _payload(900 + i), device_id="dev_a")
                answered.append(job.query)

    ft.on_sleep = extension
    out = searcher.search_many(_reqs(3))
    assert searcher.stats["windows"] == 1 and searcher.stats["last"]["waited"] is True
    assert sorted(answered) == ["q0", "q1", "q2"]
    assert [o.via for o in out] == [T.SearchVia.extension] * 3
    assert [c for c in yt.calls if c[0] == "search"] == []


def test_proof_through_the_handler(db: Any, clock: FakeClock) -> None:
    searcher, ft, _ = _make(db, clock)
    env = ext_search.get_search_jobs(DEVICE, None, {}, searcher=searcher)
    assert env["ok"] is True and env["data"] == {"items": []}
    searcher.search_many(_reqs(1), timeout=3)
    assert searcher.stats["windows"] == 1
    assert 2.0 <= sum(ft.slept) <= 3.0 + 1e-6


def test_stale_proof_does_not_wait(db: Any, clock: FakeClock) -> None:
    searcher, ft, _ = _make(db, clock)
    searcher.claim("dev_a")
    clock.advance(int(T.SEARCH_EXECUTOR_WINDOW_S) + 1)
    out = searcher.search_many(_reqs(2))
    assert ft.slept == [] and searcher.stats["windows"] == 0
    assert [o.via for o in out] == [T.SearchVia.host] * 2


def test_proof_without_an_online_device_does_not_wait(db: Any, clock: FakeClock) -> None:
    searcher, ft, _ = _make(db, clock, online=False)
    searcher.claim("dev_a")
    searcher.search_many(_reqs(2))
    assert ft.slept == [] and searcher.stats["windows"] == 0


def test_proof_is_shared_between_connections(db: Any, clock: FakeClock) -> None:
    """The extension server may run in another process: the proof lives in the database."""
    first, _, _ = _make(db, clock)
    first.claim("dev_a")
    second, ft, _ = _make(db, clock)
    second.search_many(_reqs(1), timeout=2)
    assert second.stats["windows"] == 1


def test_unreadable_proof_counts_as_none(db: Any, clock: FakeClock) -> None:
    searcher, ft, _ = _make(db, clock)
    db.execute(
        "INSERT INTO meta (key, value) VALUES (?, 'not-a-number')", (SJ.META_SEARCH_POLL_AT,)
    )
    searcher.search_many(_reqs(1))
    assert ft.slept == []


def _payload(n: int) -> dict[str, Any]:
    renderer = {
        "videoRenderer": {
            "videoId": f"v{n:010d}",
            "title": {"runs": [{"text": "A video"}]},
            "ownerText": {
                "runs": [
                    {
                        "text": "C",
                        "navigationEndpoint": {"browseEndpoint": {"browseId": CH}},
                    }
                ]
            },
        }
    }
    return {
        "contents": {
            "twoColumnSearchResultsRenderer": {
                "primaryContents": {
                    "sectionListRenderer": {
                        "contents": [{"itemSectionRenderer": {"contents": [renderer]}}]
                    }
                }
            }
        }
    }
