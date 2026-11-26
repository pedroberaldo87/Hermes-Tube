"""A code generation swap while the plugin is working (an update with Hermes open).

``_bootstrap.refresh()`` swaps the ``tube_pkg`` generation when the files on disk change: it retires
the old one (``wiring.shutdown(all_profiles=True)``: extension server stopped, databases closed)
and registers a new package. Two things can be in the middle of that:

- **another request** — it must be served by the new code, not by the generation being retired
  (the Desktop asks for its texts through ``GET /status?texts=``, which only the new code knows);
- **background work** of the old generation (an RSS cycle, a single-channel refresh, the
  duration/Shorts pass) — it is asked to stop and the swap waits for it, with a limit, before the
  databases close: no ``closed database`` errors, the locks are released, one info line.

A Hermes started with the first version runs that version's swap, which closes the databases
without waiting: the new generation recognises the RSS lock the dead cycle left behind (same
process, an owner no live code holds) and runs the cycle at once instead of waiting for the lease
or the interval.

The swap scenarios run in a process of their own (code reload on, like Hermes), on a copy of
``plugin/``; the network is a fake whose RSS answers slowly.
"""

from __future__ import annotations

import json
import logging
import os
import shutil
import subprocess
import sys
import textwrap
import threading
import time
from pathlib import Path
from typing import Any

import _isolation
import pytest

ROOT = Path(__file__).resolve().parents[1]
TESTS = Path(__file__).resolve().parent


def _copy_plugin(tmp_path: Path) -> Path:
    plugin = tmp_path / "plugin"
    shutil.copytree(
        ROOT / "plugin", plugin, ignore=shutil.ignore_patterns("__pycache__", "desktop", "*.pyc")
    )
    return plugin


def _run(tmp_path: Path, script: str, *args: str) -> dict[str, Any]:
    plugin = _copy_plugin(tmp_path)
    path = tmp_path / "scenario.py"
    path.write_text(_isolation.with_detach(textwrap.dedent(script)), encoding="utf-8")
    env = {k: v for k, v in os.environ.items() if k != "TUBE_NO_RELOAD"}
    env["TUBE_DB_PATH"] = str(tmp_path / "data" / "tube.db")
    proc = subprocess.run(
        [sys.executable, str(path), str(plugin), str(TESTS), *args],
        capture_output=True,
        text=True,
        timeout=120,
        env=env,
        cwd=str(tmp_path),
    )
    assert proc.returncode == 0, proc.stderr[-4000:]
    return json.loads(proc.stdout.strip().splitlines()[-1])


# ----------------------------------------------------------------- a request during the swap

RACE = r"""
import importlib.util, json, sys, threading, time
from pathlib import Path

PLUGIN = Path(sys.argv[1])
out = {}

spec = importlib.util.spec_from_file_location("_tube_boot_race", PLUGIN / "_bootstrap.py")
boot = importlib.util.module_from_spec(spec)
spec.loader.exec_module(boot)
boot.ensure()
import tube_pkg.wiring as w1  # the generation in use
gen1 = sys.modules["tube_pkg"]

# the old generation takes a while to retire (it stops its extension server, closes databases)
retiring = threading.Event()
real_shutdown = w1.shutdown

def slow_shutdown(*a, **k):
    retiring.set()
    time.sleep(0.8)
    real_shutdown(*a, **k)

w1.shutdown = slow_shutdown
gen1.__tube_checked__ = time.monotonic() - 60  # the last check was long ago

(PLUGIN / "api" / "status.py").write_text(
    (PLUGIN / "api" / "status.py").read_text(encoding="utf-8") + "\nNEW_CODE = True\n",
    encoding="utf-8",
)
swap = threading.Thread(target=lambda: out.setdefault("swapped", boot.refresh()))
swap.start()
assert retiring.wait(10)
# a second request arrives while the first one is swapping the code: whatever generation it
# runs is what ``tube_pkg`` resolves to right after its own refresh()
boot.refresh()
status = importlib.import_module("tube_pkg.api.status")
out["second_request_new_code"] = getattr(status, "NEW_CODE", False)
out["second_request_generation_is_new"] = sys.modules.get("tube_pkg") is not gen1
swap.join(10)
print(json.dumps(out))
"""


def test_a_request_during_the_swap_is_served_by_the_new_code(tmp_path: Path) -> None:
    """A request that arrives while another one is swapping the generation waits for the swap
    (the lock of the swap) instead of running the generation being retired."""
    out = _run(tmp_path, RACE)
    assert out["swapped"] is True
    assert out["second_request_generation_is_new"] is True
    assert out["second_request_new_code"] is True


# ----------------------------------------------------------------- background work during the swap

SWAP = r"""
import importlib, importlib.util, json, logging, sqlite3, sys, threading, time, traceback
from pathlib import Path

PLUGIN = Path(sys.argv[1])
TESTS = sys.argv[2]
MODE = sys.argv[3]  # "current": the code of this version retires; "first": the first version's
sys.path.insert(0, TESTS)
out = {}

records = []


class Collect(logging.Handler):
    def emit(self, record):
        text = record.getMessage()
        if record.exc_info:
            text += "\n" + "".join(traceback.format_exception(*record.exc_info))
        records.append({"level": record.levelname, "name": record.name, "text": text})


root = logging.getLogger()
root.addHandler(Collect())
root.setLevel(logging.INFO)

spec = importlib.util.spec_from_file_location("_tube_boot_swap", PLUGIN / "_bootstrap.py")
boot = importlib.util.module_from_spec(spec)
spec.loader.exec_module(boot)
boot.ensure()
boot.CHECK_EVERY_S = 0.0

N_CHANNELS = 12


def cid(n):
    return f"UCswap{n:018d}"


def build(slow):
    # fakes bind the generation's types when imported: a new generation imports them again
    for name in [m for m in sys.modules if m == "fakes" or m.startswith("fakes.")]:
        sys.modules.pop(name)
    fakes = importlib.import_module("fakes")
    wiring = importlib.import_module("tube_pkg.wiring")
    R = importlib.import_module("tube_pkg.core.refresh")
    T = importlib.import_module("tube_pkg.core.types")
    db = wiring.get_db()
    clock = fakes.FakeClock(int(time.time()))

    class SlowYouTube(fakes.FakeYouTube):
        def __init__(self):
            super().__init__()
            self.entered = threading.Event()
            self.delay = 0.0

        def fetch_channel_rss(self, channel_id):
            self.entered.set()
            if self.delay:
                time.sleep(self.delay)
            return super().fetch_channel_rss(channel_id)

    yt = SlowYouTube()
    yt.delay = slow
    now = clock.now()
    for n in range(N_CHANNELS):
        c = cid(n)
        yt.add_rss(T.RssFeed(
            channel=T.ChannelInfo(id=c, title=f"Channel {n}"),
            videos=tuple(
                T.VideoIn(id=f"s{n:05d}_{j:04d}", channel_id=c, title=f"Video {j}",
                          published_at=now - 3600 * (j + 1))
                for j in range(2)
            ),
        ))
    w = fakes.build_fake_world(db, clock=clock, youtube=yt)
    ref = R.Refresher(
        db=db, settings=fakes.FakeSettings(), youtube=yt, channels=w.channels,
        video_store=R.build_video_store(db=db, settings=w.settings, clock=clock),
        feed=w.feed, events=w.events, changelog=w.changelog,
        ext_endpoint_up=lambda: False, clock=clock, cold_start_pages=0, lease_s=600,
    )
    return db, ref, yt, clock, T


def meta(key):
    con = sqlite3.connect(str(Path(sys.argv[4])))
    try:
        row = con.execute("SELECT value FROM meta WHERE key = ?", (key,)).fetchone()
    finally:
        con.close()
    return None if row is None else row[0]


# --- the generation in use, an RSS cycle on its way (slow network)
db1, ref1, yt1, clock1, T1 = build(slow=0.4)
db1.executemany(
    "INSERT INTO channels (id, title, relation, source, added_at)"
    " VALUES (?, ?, 'subscribed', 'extension', 0)",
    [(cid(n), f"Channel {n}") for n in range(N_CHANNELS)],
)
# the previous full cycle ended a minute ago: the interval (30 min) is far away
db1.execute(
    "INSERT INTO meta (key, value) VALUES (?, ?)"
    " ON CONFLICT(key) DO UPDATE SET value = excluded.value",
    (T1.META_LAST_RSS_AT, str(clock1.now() - 60)),
)
last_before = meta(T1.META_LAST_RSS_AT)
assert ref1.kick_if_due(force=True) == "started"  # "Refresh now"
assert yt1.entered.wait(10)
time.sleep(0.6)  # a few channels stored, more on the way
out["lock_before_swap"] = meta(T1.META_REFRESH_LOCK) is not None

if MODE == "first":
    # the first version's swap (still in memory in a Hermes started with it): extension server
    # stopped, then every database closed, nothing waited for
    w1 = sys.modules["tube_pkg.wiring"]

    def first_version_shutdown(home=None, *, all_profiles=False):
        from tube_pkg.ext import _server

        _server.stop()
        with w1._LOCK:
            for path in list(w1._DBS):
                w1._DBS.pop(path).close()
            w1._CTX.clear()
            w1._GRAPHS.clear()
            w1._SETTINGS.clear()

    w1.shutdown = first_version_shutdown

mark = len(records)
(PLUGIN / "api" / "status.py").write_text(
    (PLUGIN / "api" / "status.py").read_text(encoding="utf-8") + "\n# update\n", encoding="utf-8"
)
t0 = time.monotonic()
out["swapped"] = boot.refresh()
out["swap_s"] = time.monotonic() - t0
time.sleep(1.0)  # whatever the old cycle still does happens now
old = records[mark:]
out["old_closed_db"] = [r["text"][:300] for r in old if "closed database" in r["text"]]
out["old_errors"] = [r["text"][:300] for r in old if r["level"] in ("ERROR", "CRITICAL")]
out["old_info"] = [
    r["text"] for r in old if r["level"] == "INFO" and r["name"].startswith("tube_pkg.core")
]
lock = meta(T1.META_REFRESH_LOCK)
out["lock_after_swap"] = lock is not None
out["lock_expired"] = lock is not None and json.loads(lock)["expires_at"] <= int(time.time())
out["last_after_swap"] = meta(T1.META_LAST_RSS_AT) == last_before

# --- the new generation: the next /status poll kicks the RSS
db2, ref2, yt2, clock2, T2 = build(slow=0.0)
mark = len(records)
out["new_running_before_kick"] = ref2.is_running()
out["new_kick"] = ref2.kick_if_due(wait=True)
new = records[mark:]
out["new_errors"] = [r["text"][:300] for r in new if r["level"] in ("ERROR", "CRITICAL")]
out["new_videos"] = db2.query_one("SELECT COUNT(*) AS n FROM videos")["n"]
out["new_lock"] = meta(T2.META_REFRESH_LOCK)
out["new_last_moved"] = meta(T2.META_LAST_RSS_AT) != last_before
out["expected_videos"] = 2 * N_CHANNELS
print(json.dumps(out))
"""


def _swap(tmp_path: Path, mode: str) -> dict[str, Any]:
    return _run(tmp_path, SWAP, mode, str(tmp_path / "data" / "tube.db"))


def test_swap_with_an_rss_cycle_in_flight_stops_it_cleanly(tmp_path: Path) -> None:
    """The code of this version retires: the cycle is asked to stop, the swap waits for it (well
    within its limit), the lock is released and nothing touches a closed database. The new
    generation runs the interrupted cycle on its first kick, although the interval is far away."""
    out = _swap(tmp_path, "current")
    assert out["lock_before_swap"] is True
    assert out["swapped"] is True
    assert out["swap_s"] < 3.0, out["swap_s"]
    assert out["old_closed_db"] == []
    assert out["old_errors"] == []
    assert len([t for t in out["old_info"] if "stopped" in t]) == 1, out["old_info"]
    assert out["lock_after_swap"] is False
    assert out["last_after_swap"] is True  # an interrupted cycle is not a "last RSS read"
    assert out["new_running_before_kick"] is False
    assert out["new_kick"] == "started"
    assert out["new_errors"] == []
    assert out["new_videos"] == out["expected_videos"]
    assert out["new_lock"] is None
    assert out["new_last_moved"] is True


def test_first_version_swap_closes_the_database_midway_and_the_new_code_recovers(
    tmp_path: Path,
) -> None:
    """The first version's swap closes the database under the running cycle (as seen live: a
    series of ``closed database`` errors and a lock left behind until its lease ends). The new
    generation does not wait for that lease nor for the interval: the lock belongs to this
    process and to no live code, so it runs the cycle at once and completes it."""
    out = _swap(tmp_path, "first")
    assert out["swapped"] is True
    # the defect, reproduced: the old generation's cycle hit the closed database
    assert out["old_closed_db"], out
    assert out["lock_after_swap"] is True and out["lock_expired"] is False
    # the recovery
    assert out["new_running_before_kick"] is False
    assert out["new_kick"] == "started"
    assert out["new_errors"] == []
    assert out["new_videos"] == out["expected_videos"]
    assert out["new_lock"] is None
    assert out["new_last_moved"] is True


# ----------------------------------------------------------------- in this process


def _channel(n: int) -> str:
    return f"UCwork{n:018d}"


def _seed_channels(db: Any, count: int) -> list[str]:
    ids = [_channel(n) for n in range(count)]
    db.executemany(
        "INSERT INTO channels (id, title, relation, source, added_at)"
        " VALUES (?, ?, 'subscribed', 'extension', 0)",
        [(c, f"Channel {c[-4:]}") for c in ids],
    )
    return ids


def test_a_lock_of_another_process_is_still_respected(world: Any) -> None:
    """Only a lock of *this* process that no live code holds is taken over; another process's
    lock (a cron run, the gateway) is respected until its lease ends."""
    from tube_pkg.core import refresh as R
    from tube_pkg.core import types as T

    _seed_channels(world.db, 1)
    ref = R.Refresher(
        db=world.db,
        settings=world.settings,
        youtube=world.youtube,
        channels=world.channels,
        video_store=R.build_video_store(db=world.db, settings=world.settings, clock=world.clock),
        feed=world.feed,
        events=world.events,
        changelog=world.changelog,
        ext_endpoint_up=world.ext_endpoint_up,
        clock=world.clock,
    )
    lock = {
        "owner": "other",
        "expires_at": world.clock.now() + 60,
        "pid": os.getpid() + 1,
        "started_at": world.clock.now(),
    }
    world.db.execute(
        "INSERT INTO meta (key, value) VALUES (?, ?)", (T.META_REFRESH_LOCK, json.dumps(lock))
    )
    assert ref.is_running() is True
    assert ref.kick_if_due(force=True) == "running"
    # the same lock written by this process with an owner no live code holds: taken over
    world.db.execute(
        "UPDATE meta SET value = ? WHERE key = ?",
        (json.dumps({**lock, "pid": os.getpid()}), T.META_REFRESH_LOCK),
    )
    assert ref.is_running() is False
    assert ref.kick_if_due(wait=True) == "started"
    row = world.db.query_one("SELECT value FROM meta WHERE key = ?", (T.META_REFRESH_LOCK,))
    assert row is None


def test_stop_waits_with_a_limit_for_work_that_does_not_stop() -> None:
    """A task that ignores the request (a network call that does not return) holds the swap at
    most for the limit; the swap goes on and names it."""
    from tube_pkg.core import background

    db = object()
    release = threading.Event()
    started = threading.Event()

    def stubborn() -> None:
        with background.task("stubborn work", db):
            started.set()
            release.wait(10)

    t = threading.Thread(target=stubborn, daemon=True)
    t.start()
    assert started.wait(5)
    t0 = time.monotonic()
    left = background.stop([db], timeout=0.3)
    elapsed = time.monotonic() - t0
    release.set()
    t.join(5)
    assert left == ["stubborn work"]
    assert 0.25 <= elapsed < 1.5, elapsed


def test_stop_returns_as_soon_as_the_work_ends() -> None:
    from tube_pkg.core import background

    db = object()
    started = threading.Event()

    def polite() -> None:
        with background.task("polite work", db) as token:
            started.set()
            token.wait(10)

    t = threading.Thread(target=polite, daemon=True)
    t.start()
    assert started.wait(5)
    t0 = time.monotonic()
    assert background.stop([db], timeout=5.0) == []
    assert time.monotonic() - t0 < 1.0
    t.join(5)
    # work started on a database being closed is stopped from the start
    with background.task("late work", db) as token:
        assert token.stopped is True
    # other databases are not affected
    with background.task("other work", object()) as token:
        assert token.stopped is False


def test_wiring_shutdown_waits_for_the_work_before_closing_the_database(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    from tube_pkg import wiring
    from tube_pkg.core import background
    from tube_pkg.ext import _server

    events: list[str] = []

    class Db:
        path = ":memory:"

        def close(self) -> None:
            events.append("closed")

    db = Db()
    monkeypatch.setattr(wiring, "_DBS", {"/tmp/x/tube.db": db})
    monkeypatch.setattr(wiring, "_CTX", {})
    monkeypatch.setattr(wiring, "_GRAPHS", {})
    monkeypatch.setattr(wiring, "_SETTINGS", {})
    monkeypatch.setattr(_server, "stop", lambda: None)
    started = threading.Event()

    def work() -> None:
        with background.task("cycle", db) as token:
            started.set()
            token.wait(10)
            time.sleep(0.2)  # wrapping up: saving what was done, releasing the lock
            events.append("work done")

    t = threading.Thread(target=work, daemon=True)
    t.start()
    assert started.wait(5)
    wiring.shutdown(all_profiles=True)
    t.join(5)
    assert events == ["work done", "closed"]


class _SlowPlaylists:
    """Client for the duration/Shorts pass: every uploads playlist takes a while."""

    def __init__(self, delay: float) -> None:
        self.delay = delay
        self.calls = 0
        self.entered = threading.Event()

    def fetch_uploads_playlist(self, channel_id: str, *, shorts: bool = False) -> Any:
        from tube_pkg.core import youtube as Y

        self.calls += 1
        self.entered.set()
        time.sleep(self.delay)
        pid = Y.uploads_playlist_id(channel_id, shorts=shorts)
        return Y.PlaylistPage(playlist_id=pid, exists=False, video_ids=(), durations={})


def test_a_details_pass_stops_cleanly_when_asked(
    world: Any, caplog: pytest.LogCaptureFixture
) -> None:
    from tube_pkg.core import background
    from tube_pkg.core import details as D
    from tube_pkg.core import types as T

    ids = _seed_channels(world.db, 20)
    now = world.clock.now()
    world.video_store.upsert(
        [
            T.VideoIn(id=f"d{n:05d}_0001", channel_id=c, title="v", published_at=now - 3600)
            for n, c in enumerate(ids)
        ],
        T.VideoOrigin.rss,
    )
    yt = _SlowPlaylists(delay=0.15)
    r = D.DetailsResolver(
        db=world.db, video_store=world.video_store, youtube=yt, clock=world.clock, spacing_s=0.3
    )
    caplog.set_level(logging.INFO)
    assert r.kick(force=True) == "started"
    assert yt.entered.wait(5)
    t0 = time.monotonic()
    assert background.stop([world.db], timeout=5.0) == []
    assert time.monotonic() - t0 < 1.0
    assert r.wait_idle(5)
    assert yt.calls < len(ids)
    lock = world.db.query_one("SELECT value FROM meta WHERE key = ?", (D.META_DETAILS_LOCK,))
    assert lock is None
    assert [x for x in caplog.records if x.levelno >= logging.ERROR] == []
    stopped = [x for x in caplog.records if "stopped" in x.getMessage()]
    assert len(stopped) == 1 and stopped[0].levelno == logging.INFO
