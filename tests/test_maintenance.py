"""Real daily maintenance (plan B5, decision D4; U01-F7, U02-F3, U03-F5, U04-F1).

``core/maintenance.py`` runs through the same graph the cron job uses (``wiring.Graph`` over a
real database, no ``ctx``): old finished ``jobs`` and expired ``search_jobs`` go, ``changes``
beyond the bound go (whole groups), ex-subscriptions past ``ex_retention_days`` become
``ignored``, stale topic previews expire. New rows stay. The database passes ``integrity_check``
and ``foreign_key_check`` afterwards, and a second run changes nothing. The in-memory retry maps
of the feed (``_dur_retry``/``_short_retry``) have a ceiling.
"""

from __future__ import annotations

import sqlite3
from collections.abc import Iterator
from pathlib import Path
from typing import Any

import pytest
from fakes import FakeSettings

from tube_pkg import wiring
from tube_pkg.core import db as core_db

DAY = 86_400
NOW = 1_794_225_600
OLD_EX = "UCmaintold00000000000000"
NEW_EX = "UCmaintnew00000000000000"


@pytest.fixture
def graph(tmp_path: Path) -> Iterator[Any]:
    db = core_db.build(path=str(tmp_path / "maint.db"))
    g = wiring.Graph(db=db, settings=FakeSettings(), ctx=None)
    yield g
    db.close()


def _seed(db: Any) -> None:
    for cid, days in ((OLD_EX, 40), (NEW_EX, 5)):
        db.execute(
            "INSERT INTO channels (id, title, relation, source, added_at, unsubscribed_at)"
            " VALUES (?, ?, 'ex', 'extension', ?, ?)",
            (cid, cid, NOW - 400 * DAY, NOW - days * DAY),
        )
    for jid, status, days in (
        ("job_1_old_done", "done", 40),
        ("job_2_old_error", "error", 40),
        ("job_3_new_done", "done", 2),
    ):
        ts = NOW - days * DAY
        db.execute(
            "INSERT INTO jobs (id, kind, status, created_at, updated_at, finished_at)"
            " VALUES (?, 'organize', ?, ?, ?, ?)",
            (jid, status, ts, ts, ts),
        )
    for sid, expires in (("sj_old", NOW - 10), ("sj_new", NOW + 3600)):
        db.execute(
            "INSERT INTO search_jobs (id, batch_id, query, status, created_at, expires_at)"
            " VALUES (?, 'b', 'q', 'pending', ?, ?)",
            (sid, expires - 15, expires),
        )
    rows = [
        (NOW - 200 * DAY, None),  # old, alone
        (NOW - 200 * DAY, "g_span"),  # old half of a group that also has a new row
        (NOW - 1 * DAY, "g_span"),
        (NOW - 1 * DAY, None),  # new
    ]
    for ts, group in rows:
        db.execute(
            "INSERT INTO changes (ts, actor, action, group_id) VALUES (?, 'user', 'tab_create', ?)",
            (ts, group),
        )


def _count(db: Any, table: str) -> int:
    return int(db.query_one(f"SELECT COUNT(*) AS n FROM {table}")["n"])


def _checks(path: str) -> tuple[list[Any], list[Any]]:
    conn = sqlite3.connect(path)
    try:
        return (
            conn.execute("PRAGMA integrity_check").fetchall(),
            conn.execute("PRAGMA foreign_key_check").fetchall(),
        )
    finally:
        conn.close()


def test_maintenance_removes_old_rows_and_keeps_new(graph: Any) -> None:
    db = graph.db
    _seed(db)
    report = graph.get("maintenance").run(now=NOW)

    jobs = {r["id"] for r in db.query("SELECT id FROM jobs")}
    assert jobs == {"job_3_new_done"}
    assert report.jobs_purged == 2
    assert {r["id"] for r in db.query("SELECT id FROM search_jobs")} == {"sj_new"}
    assert report.search_jobs_purged == 1
    rel = {r["id"]: r["relation"] for r in db.query("SELECT id, relation FROM channels")}
    assert rel == {OLD_EX: "ignored", NEW_EX: "ex"}
    assert report.ex_to_ignored == (OLD_EX,)
    # the old lone change goes; the group with a new row stays whole (undo stays all or nothing)
    kept = db.query("SELECT ts, group_id FROM changes WHERE action = 'tab_create' ORDER BY id")
    assert [(r["group_id"], r["ts"] >= NOW - 2 * DAY) for r in kept] == [
        ("g_span", False),
        ("g_span", True),
        (None, True),
    ]
    assert report.changes_pruned == 1
    assert _checks(db.path) == ([("ok",)], [])


def test_changes_capped_by_rows(graph: Any) -> None:
    from tube_pkg.core import changes as CG

    db = graph.db
    # one batch: 10,025 single INSERTs (one commit each) took over 60 s on a loaded Linux runner
    db.executemany(
        "INSERT INTO changes (ts, actor, action) VALUES (?, 'user', 'tab_create')",
        [(NOW - i,) for i in range(CG.KEEP_ROWS + 25)],
    )
    graph.get("maintenance").run(now=NOW)
    assert _count(db, "changes") <= CG.KEEP_ROWS


def test_maintenance_idempotent(graph: Any) -> None:
    db = graph.db
    _seed(db)
    maint = graph.get("maintenance")
    maint.run(now=NOW)
    snapshot = {t: db.query(f"SELECT * FROM {t} ORDER BY 1") for t in ("jobs", "search_jobs")}
    snapshot["channels"] = db.query("SELECT id, relation FROM channels ORDER BY id")
    changes_before = _count(db, "changes")
    again = maint.run(now=NOW)
    assert again.jobs_purged == again.search_jobs_purged == again.changes_pruned == 0
    assert again.ex_to_ignored == ()
    assert {t: db.query(f"SELECT * FROM {t} ORDER BY 1") for t in ("jobs", "search_jobs")} == {
        k: v for k, v in snapshot.items() if k != "channels"
    }
    assert db.query("SELECT id, relation FROM channels ORDER BY id") == snapshot["channels"]
    assert _count(db, "changes") == changes_before
    assert _checks(db.path) == ([("ok",)], [])


@pytest.fixture
def clocked(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Iterator[Any]:
    from fakes import FakeClock

    clock = FakeClock(NOW)
    monkeypatch.setattr(wiring, "get_clock", lambda: clock)
    db = core_db.build(path=str(tmp_path / "kick.db"))
    g = wiring.Graph(db=db, settings=FakeSettings(), ctx=None)
    g.clock = clock  # the test's handle on the clock the graph's services read
    yield g
    db.close()


def _old_finished_job(db: Any, jid: str, now: int) -> None:
    ts = now - 40 * DAY
    db.execute(
        "INSERT INTO jobs (id, kind, status, created_at, updated_at, finished_at)"
        " VALUES (?, 'organize', 'done', ?, ?, ?)",
        (jid, ts, ts, ts),
    )


def test_kick_if_due_cleans_the_cache_at_most_once_a_day(clocked: Any) -> None:
    """B-03 / D5 as cut by PR-19: a profile with no routines still gets the cache cleanup
    (finished jobs, expired searches, unsaved previews) through ``kick_if_due``, at most once
    every 24 h and without network; history and ex-subscriptions stay as the routine job left
    them."""
    db, clock = clocked.db, clocked.clock
    _seed(db)
    changes_before = _count(db, "changes")
    refresher = clocked.get("refresher")

    refresher.kick_if_due()
    assert {r["id"] for r in db.query("SELECT id FROM jobs")} == {"job_3_new_done"}
    assert {r["id"] for r in db.query("SELECT id FROM search_jobs")} == {"sj_new"}
    rel = {r["id"]: r["relation"] for r in db.query("SELECT id, relation FROM channels")}
    assert rel == {OLD_EX: "ex", NEW_EX: "ex"}, "ex-subscriptions are left to the routine job"
    assert _count(db, "changes") == changes_before, "history is left to the routine job"

    clock.advance(3600)
    _old_finished_job(db, "job_4_old_done", int(clock.now()))
    refresher.kick_if_due()
    assert "job_4_old_done" in {r["id"] for r in db.query("SELECT id FROM jobs")}, "once a day"

    clock.advance(25 * 3600)
    refresher.kick_if_due()
    assert {r["id"] for r in db.query("SELECT id FROM jobs")} == {"job_3_new_done"}
    assert _checks(db.path) == ([("ok",)], [])


def test_retention_setting_is_honoured(tmp_path: Path) -> None:
    db = core_db.build(path=str(tmp_path / "ret.db"))
    try:
        g = wiring.Graph(db=db, settings=FakeSettings(ex_retention_days=60), ctx=None)
        _seed(db)
        assert g.get("maintenance").run(now=NOW).ex_to_ignored == ()
    finally:
        db.close()


def test_retry_maps_capped() -> None:
    from tube_pkg.core import bounded

    retry = bounded.RetryMap(cap=100)
    for i in range(10_000):
        retry[f"v{i}"] = float(i)
    assert len(retry) <= 100
    assert retry.get("v9999") == 9999.0, "the newest entries are kept"
    assert retry.get("v0", 0.0) == 0.0
    # expired deadlines leave first when the map is full
    retry = bounded.RetryMap(cap=10, now=lambda: 50.0)
    for i in range(10):
        retry[f"old{i}"] = 10.0 + i  # all in the past
    retry["fresh"] = 100.0
    assert list(retry) == ["fresh"]


def test_feed_engine_retry_maps_are_bounded(graph: Any) -> None:
    from tube_pkg.core import bounded

    engine = graph.get("feed")
    for name in ("_dur_retry", "_short_retry"):
        retry = getattr(engine, name)
        assert isinstance(retry, bounded.RetryMap), name
        assert retry.cap <= bounded.RETRY_MAP_CAP


def test_maintenance_routine_script_runs_it(tmp_path: Path) -> None:
    """The daily cron script (``routines/maintenance.py`` → ``runner.run_maintenance``) runs the
    real maintenance on the shim profile's database and stays silent on stdout."""
    import contextlib
    import io

    from tube_pkg.routines import runner

    home = tmp_path / "home"
    home.mkdir()
    db_path = tmp_path / "data" / "tube.db"
    db_path.parent.mkdir()
    db = core_db.build(path=str(db_path))
    try:
        ts = NOW - 400 * DAY
        db.execute(
            "INSERT INTO jobs (id, kind, status, created_at, updated_at, finished_at)"
            " VALUES ('job_9_ancient', 'organize', 'done', ?, ?, ?)",
            (ts, ts, ts),
        )
    finally:
        db.close()
    resolved = type("Resolved", (), {"home": str(home), "db_path": str(db_path)})()
    out = io.StringIO()
    with contextlib.redirect_stdout(out):
        code = runner.run_maintenance(resolved)
    assert code == 0
    assert out.getvalue() == ""
    check = core_db.build(path=str(db_path))
    try:
        assert _count(check, "jobs") == 0
    finally:
        check.close()
