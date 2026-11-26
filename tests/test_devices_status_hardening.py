"""Two small robustness fixes.

- ``DeviceAuth.verify`` stores ``last_seen`` as a best effort: a locked database must not turn a
  valid request into an error.
- An RSS cycle with zero channels is not a read: a brand-new install must not report
  "Last RSS read: 1 min" (``/tube status``, ``GET /status``).
"""

from __future__ import annotations

import sqlite3
from typing import Any

import pytest
from fakes import FakeClock, FakeSettings, build_fake_world

from tube_pkg import commands
from tube_pkg.core import devices as DV
from tube_pkg.core import refresh as R
from tube_pkg.core import types as T

# --------------------------------------------------------------------------- devices


class _LockedWrites:
    """``Db`` proxy whose writes to ``devices`` fail as if another process held the lock."""

    def __init__(self, inner: Any) -> None:
        self.inner = inner
        self.locked = False

    def __getattr__(self, name: str) -> Any:
        return getattr(self.inner, name)

    def execute(self, sql: str, params: Any = ()) -> Any:
        if self.locked and sql.lstrip().upper().startswith("UPDATE DEVICES"):
            raise sqlite3.OperationalError("database is locked")
        return self.inner.execute(sql, params)


def _paired(db: Any, clock: FakeClock) -> tuple[Any, str, _LockedWrites]:
    proxy = _LockedWrites(db)
    auth = DV.build(db=proxy, settings=FakeSettings(), clock=clock)
    code = auth.start_pairing()
    paired = auth.complete_pairing(code.code, "Chrome")
    return auth, paired.token, proxy


def test_verify_survives_a_locked_database(db: Any, clock: FakeClock) -> None:
    auth, token, proxy = _paired(db, clock)
    auth.verify(token)
    first = db.query_one("SELECT last_seen FROM devices")["last_seen"]
    clock.advance(30)
    proxy.locked = True
    device = auth.verify(token)  # must not raise
    assert device.id and device.revoked_at is None
    assert db.query_one("SELECT last_seen FROM devices")["last_seen"] == first
    proxy.locked = False
    auth.verify(token)
    assert db.query_one("SELECT last_seen FROM devices")["last_seen"] == clock.now()


def test_verify_still_refuses_a_bad_token_when_locked(db: Any, clock: FakeClock) -> None:
    auth, _, proxy = _paired(db, clock)
    proxy.locked = True
    with pytest.raises(T.Unauthorized):
        auth.verify("tok_wrong")


# --------------------------------------------------------------------------- empty RSS cycle


@pytest.fixture
def world(db: Any, clock: FakeClock) -> Any:
    return build_fake_world(db, clock=clock)


def _refresher(w: Any) -> Any:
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


def test_cycle_without_channels_is_not_a_read(world: Any) -> None:
    ref = _refresher(world)
    ref.kick_if_due(wait=True)
    assert ref.last_rss_at() is None
    report = ref.refresh_all(timeout=5)
    assert report.channels == 0
    assert ref.last_rss_at() is None
    assert ref.status().last_rss_at is None
    assert not ref.is_running(), "lock left behind"


def test_first_channel_is_read_at_once_after_an_empty_start(world: Any) -> None:
    ref = _refresher(world)
    for _ in range(3):  # /status polls on a brand-new install
        ref.kick_if_due(wait=True)
    world.db.execute(
        "INSERT INTO channels (id, title, relation, source, added_at)"
        " VALUES (?, 'C', 'followed', 'link', ?)",
        ("UC" + "f" * 22, world.clock.now()),
    )
    assert ref.kick_if_due(wait=True) == "started"
    assert ref.last_rss_at() == world.clock.now()


def test_tube_status_on_a_brand_new_install_says_never(world: Any, wire: Any) -> None:
    ref = _refresher(world)
    wire.use_world(world)
    wire.set("refresher", ref)
    ref.kick_if_due(wait=True)  # what the summary and GET /status do on every call
    out = commands.handle("status", ctx=None)
    line = next(ln for ln in out.splitlines() if "RSS" in ln)
    assert "never" in line or "nunca" in line, out
    assert "min" not in line, out
