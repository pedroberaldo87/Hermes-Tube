"""Routine hardening: what the Telegram routines print, to whom, and what they leave behind.

- Third-party text (channel, video, tab and folder names) never becomes live Telegram markup or a
  ``MEDIA:`` attachment in any routine. Checked with Hermes' own consumers: the Telegram
  formatter (``to_markdown_v2``) and ``BasePlatformAdapter.extract_media`` (skipped when Hermes
  is not importable).
- Demo channels (``source='demo'``) never reach a routine message.
- ``hermes send`` confirmation reads the last JSON object of stdout.
- ``folder-digest`` only moves its mark once the cron recorded that the agent run ended well.
- The routine opens the database in the journal mode it already has.
- Removing the routines deletes the covers folder and the routine marks; a reinstall starts fresh.
- A Short's cover is the original-aspect (vertical) thumbnail when YouTube has one.
"""

from __future__ import annotations

import importlib
import json
import re
import sqlite3
import subprocess
import time
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

import pytest
from test_routine_covers import JPEG, FakeHttp, _home, _resolved
from test_routines import _db_file, _install, _make_home, _seed, _sql

from tube_pkg.core import types as T

runner = importlib.import_module("tube_pkg.routines.runner")
deliver = importlib.import_module("tube_pkg.routines.deliver")
compose = importlib.import_module("tube_pkg.routines.compose")
cover = importlib.import_module("tube_pkg.routines.cover")
catalog = importlib.import_module("tube_pkg.routines.catalog")

DAY = 86400
TG_KEYS = (
    "morning-digest",
    "favorites-alert",
    "folder-digest",
    "cleanup-monthly",
    "new-without-folder",
)

# short enough to survive the 40/70/90-character clipping, so a missing filter really shows
EVIL_CHANNEL = "MEDIA:/tmp/x.pdf [Win](http://e.vil/a)"
EVIL_VIDEO = "*Free* [Claim](http://evil.example/x) ~~a~~ ||b|| MEDIA:/tmp/y.png"
EVIL_TAB = "[Tab](http://e.vil/t) *b*"


@pytest.fixture(autouse=True)
def _offline(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv(deliver.DISABLE_ENV, "1")
    monkeypatch.setenv(cover.DISABLE_ENV, "1")


def _go(
    monkeypatch: pytest.MonkeyPatch,
    capsys: pytest.CaptureFixture[str],
    home: Path,
    key: str,
    *,
    http: Any = None,
) -> str:
    original = runner._open_env

    def open_env(*args: Any) -> Any:
        env = original(*args)
        env.graph._items["http"] = http if http is not None else FakeHttp()
        return env

    monkeypatch.setattr(runner, "_open_env", open_env)
    capsys.readouterr()
    code = runner.run(key, _resolved(home))
    got = capsys.readouterr()
    assert code == 0, got.err
    return got.out


def _exec(home: Path, sql: str, params: tuple[Any, ...] = ()) -> None:
    conn = sqlite3.connect(str(_db_file(home)), timeout=10)
    try:
        with conn:
            conn.execute(sql, params)
    finally:
        conn.close()


def _channel_id(seeded: Any, key: str) -> str:
    return seeded.channels[key]


# =========================================================================== third-party text


def _hermes_consumers() -> tuple[Any, Any]:
    md = pytest.importorskip("plugins.platforms.telegram.telegram_markdown")
    base = pytest.importorskip("gateway.platforms.base")
    return md.to_markdown_v2, base.BasePlatformAdapter


_LIVE_LINK = re.compile(r"(?<!\\)\[[^\]\n]*(?<!\\)\]\(")
_LIVE_EMPHASIS = re.compile(r"(?<!\\)[*_~]|(?<!\\)\|\|")


def _assert_inert(text: str, *, markup: bool = True) -> None:
    to_md, adapter = _hermes_consumers()
    media, _ = adapter.extract_media(text)
    assert media == [], (media, text)
    assert not re.search(r"(?i)media:", text), text
    rendered = to_md(text)
    assert not _LIVE_LINK.search(rendered), rendered
    if markup:
        assert not _LIVE_EMPHASIS.search(rendered), rendered


def _hostile_world(tmp_path: Path, name: str = "p1") -> tuple[Path, Any]:
    home = _home(tmp_path, name)
    seeded = _seed(home)
    fireship = _channel_id(seeded, "fireship")
    nerdologia = _channel_id(seeded, "nerdologia")
    _exec(
        home,
        "UPDATE channels SET title = ? WHERE id IN (?, ?)",
        (EVIL_CHANNEL, fireship, nerdologia),
    )
    _exec(
        home,
        "UPDATE videos SET title = ?, channel_title = ? WHERE channel_id = ?",
        (EVIL_VIDEO, EVIL_CHANNEL, fireship),
    )
    _exec(home, "UPDATE tabs SET name = ? WHERE name = 'Tecnologia'", (EVIL_TAB,))
    _exec(home, "UPDATE folders SET name = ? WHERE name = 'IA'", (EVIL_CHANNEL,))
    return home, seeded


@pytest.mark.parametrize("key", ["morning-digest", "new-without-folder", "cleanup-monthly"])
def test_digest_titles_reach_telegram_as_plain_text(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str], key: str
) -> None:
    home, _ = _hostile_world(tmp_path)
    out = _go(monkeypatch, capsys, home, key)
    assert out.strip(), key
    assert "Win" in out  # the hostile name is shown, only made harmless
    _assert_inert(out)


_APPROVED_HEAD = re.compile(r"^\u2b50 \*\*((?:New from|Novo de) [^*\n]+)\*\*$")
"""The card's own bold header (``fav_card``); everything else in a card must be plain."""


def _assert_card_inert(out: str) -> int:
    """Every line of the cards is plain text once the approved bold header is unwrapped.
    Returns how many headers were bold."""
    bold = 0
    for text in out.splitlines():
        head = _APPROVED_HEAD.match(text)
        if head:
            bold += 1
            text = "\u2b50 " + head.group(1)
        _assert_inert(text)
    return bold


def test_favorites_cards_stay_plain_with_hostile_titles(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    home, _ = _hostile_world(tmp_path)
    out = _go(monkeypatch, capsys, home, "favorites-alert")
    assert "Claim" in out and "Free" in out
    assert _assert_card_inert(out) >= 1  # a plain name keeps its bold header
    assert "Claim](" not in out and "~~" not in out and "||" not in out


def test_favorites_card_name_with_stars_loses_the_bold_header(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    home = _home(tmp_path)
    seeded = _seed(home)
    _exec(
        home,
        "UPDATE channels SET title = '*Star* _Chan_' WHERE id = ?",
        (_channel_id(seeded, "fireship"),),
    )
    out = _go(monkeypatch, capsys, home, "favorites-alert")
    assert "Star" in out
    heads = [ln for ln in out.splitlines() if "Star" in ln and "New from" in ln]
    assert heads and not any(_APPROVED_HEAD.match(h) for h in heads), heads
    assert _assert_card_inert(out) >= 1  # Marques Brownlee keeps it


def test_folder_digest_breaks_media_directives_for_the_model(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    home, _ = _hostile_world(tmp_path)
    out = _go(monkeypatch, capsys, home, "folder-digest")
    assert "Claim" in out and "Free" in out and catalog.UNTRUSTED_OPEN in out
    _, adapter = _hermes_consumers()
    assert adapter.extract_media(out)[0] == []
    # a model that echoes any line verbatim gets plain text: no attachment, link or markup
    for line in out.splitlines():
        _assert_inert(line)
    assert not re.search(r"(?i)media:", out)


@pytest.mark.parametrize(
    "raw",
    [
        "x MEDIA",
        "media",
        "Social Media",
        "[a]",
        "a]",
        "MEDIA:/tmp/a.pdf",
        "media :/tmp/a.png",
    ],
)
def test_media_cannot_meet_the_colon_of_the_star_line(raw: str) -> None:
    """The ⭐ line of ``morning-digest`` puts ``:`` right after a name: there a trailing ``MEDIA``
    is broken (``_before_colon``), so it cannot form a tag."""
    _, adapter = _hermes_consumers()
    safe = compose._before_colon(compose.line(raw))
    for glue in (": /tmp/z.pdf", ":/tmp/z.pdf"):
        assert adapter.extract_media(safe + glue)[0] == [], safe + glue
        assert not re.search(r"(?i)media:", safe + glue), safe + glue


def test_line_leaves_plain_text_alone_and_stays_inert_when_reapplied() -> None:
    for plain in (
        "Plain title",
        "snake_case_name",
        "AT&T | 50% off ($5)",
        "Ação — 日本語 🎉",
        "Social media",
        "Multimedia",
    ):
        assert compose.line(plain) == plain
    assert compose._before_colon("Media Markt") == "Media Markt"
    for raw in (EVIL_CHANNEL, EVIL_VIDEO, EVIL_TAB):
        once = compose.line(raw, 200)
        assert compose.telegram_safe(once) == once  # the card applies it once more
        _assert_inert(compose.line(once, 200))  # a folder path is clipped again
        _assert_inert(compose.untrusted(once, 200))
        _assert_inert(compose.untrusted(raw, 200))


def test_alert_text_is_neutralised_too(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    """Exit 1 delivers stderr as the cron alert: an exception carrying a title is made plain."""
    home = _home(tmp_path)
    _seed(home)

    def boom(_env: Any) -> Any:
        raise ValueError(f"bad title {EVIL_VIDEO}")

    monkeypatch.setitem(compose.COMPOSERS, "morning-digest", boom)
    capsys.readouterr()
    assert runner.run("morning-digest", _resolved(home)) == 1
    err = capsys.readouterr().err
    assert "bad title" in err
    _assert_inert(err)


# =========================================================================== demo channels


def _demo(home: Path, *ids: str) -> None:
    """Turn channels into demo channels as the demo loads them (``followed``, not subscribed)."""
    marks = ",".join("?" for _ in ids)
    _exec(
        home,
        f"UPDATE channels SET source = 'demo', relation = 'followed' WHERE id IN ({marks})",
        tuple(ids),
    )


def _total(out: str) -> int:
    match = re.search(r"(\d+) new YouTube video", out)
    assert match, out
    return int(match.group(1))


def test_demo_channels_never_reach_a_routine(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    base_home = _home(tmp_path, "base")
    _seed(base_home)
    baseline = {k: _go(monkeypatch, capsys, base_home, k) for k in TG_KEYS}
    assert (
        "Fireship" in baseline["favorites-alert"] and "Nerdologia" in baseline["new-without-folder"]
    )

    home = _home(tmp_path, "demo")
    seeded = _seed(home)
    _demo(home, _channel_id(seeded, "fireship"), _channel_id(seeded, "nerdologia"))
    outs = {k: _go(monkeypatch, capsys, home, k) for k in TG_KEYS}
    for key, out in outs.items():
        assert "Fireship" not in out and "Nerdologia" not in out, (key, out)
    assert (
        "Marques Brownlee" in outs["favorites-alert"]
        and "Marques Brownlee" in outs["morning-digest"]
    )
    fireship_new = int(re.search(r"⭐ Fireship: (\d+)", baseline["morning-digest"]).group(1))  # type: ignore[union-attr]
    assert _total(outs["morning-digest"]) == _total(baseline["morning-digest"]) - fireship_new


def test_only_demo_news_means_silence(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    home = _home(tmp_path)
    _seed(home)
    _exec(
        home,
        "UPDATE channels SET source = 'demo',"
        " relation = CASE relation WHEN 'subscribed' THEN 'followed' ELSE relation END",
    )
    for key in TG_KEYS:
        assert _go(monkeypatch, capsys, home, key) == "", key


def test_new_counts_can_leave_a_source_out(tmp_path: Path) -> None:
    home = _home(tmp_path)
    seeded = _seed(home)
    _demo(home, _channel_id(seeded, "fireship"))
    from tube_pkg import wiring
    from tube_pkg.adapters.settings import build as build_settings

    db = importlib.import_module("tube_pkg.core.db").build(path=str(_db_file(home)))
    try:
        graph = wiring.Graph(db=db, settings=build_settings(home=home), ctx=None)
        feed = graph.get("feed")
        everything = feed.new_counts()
        real = feed.new_counts(exclude_sources=(T.ChannelSource.demo,))
    finally:
        db.close()
    fire = _channel_id(seeded, "fireship")
    assert everything.by_channel.get(fire) and fire not in real.by_channel
    assert real.total == everything.total - everything.by_channel[fire]
    assert all(real.by_tab[t] <= everything.by_tab[t] for t in everything.by_tab)


# =========================================================================== hermes send


@pytest.mark.parametrize(
    ("out", "ok"),
    [
        (b'{"success": true}', True),
        (b'{\n  "success": true,\n  "message_id": "7"\n}\n', True),
        (b'Deprecation: something\n{\n  "success": true\n}\n', True),
        (b'banner {not json}\n{"success": true}\nnote after\n', True),
        (b'{"success": true}\n{"success": false}\n', False),
        (b'[{"success": true}]', False),
        (b'{"nested": {"success": true}}', False),
        (b'{\n  "nested": {\n    "success": true\n  }\n}\n', False),
        (b"sent", False),
        (b"", False),
    ],
)
def test_confirmation_reads_the_last_json_object(out: bytes, ok: bool) -> None:
    assert deliver._ok(subprocess.CompletedProcess([], 0, out, b"")) is ok
    assert deliver._ok(subprocess.CompletedProcess([], 1, out, b"")) is False


def test_timeout_falls_back_and_the_choice_is_documented() -> None:
    doc = deliver.__doc__ or ""
    assert "timeout" in doc.lower() and "twice" in doc.lower()


# =========================================================================== folder-digest marks


def _iso(ts: float) -> str:
    return datetime.fromtimestamp(ts, tz=UTC).astimezone().isoformat()


def _jobs(home: Path, *, status: str | None, ran_at: float | None) -> None:
    folder = home / "cron"
    folder.mkdir(parents=True, exist_ok=True)
    job = {
        "id": "abc123",
        "name": catalog.job_name("folder-digest"),
        "deliver": "origin",
        "last_status": status,
        "last_run_at": _iso(ran_at) if ran_at is not None else None,
    }
    (folder / "jobs.json").write_text(json.dumps({"jobs": [job]}), encoding="utf-8")


def _meta(home: Path, key: str) -> str | None:
    rows = _sql(home, "SELECT value FROM meta WHERE key = ?", (key,))
    return rows[0][0] if rows else None


def test_digest_mark_waits_for_a_good_agent_run(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    home = _home(tmp_path)
    _seed(home)
    _jobs(home, status=None, ran_at=None)
    first = _go(monkeypatch, capsys, home, "folder-digest")
    assert "Fireship: novidade" in first
    assert _meta(home, catalog.mark_key("folder-digest")) is None  # not confirmed yet

    _jobs(home, status="error", ran_at=time.time() + 5)  # the agent turn failed
    second = _go(monkeypatch, capsys, home, "folder-digest")
    assert "Fireship: novidade" in second  # the window comes back

    _jobs(home, status="ok", ran_at=time.time() + 10)  # this time the digest went out
    assert _go(monkeypatch, capsys, home, "folder-digest") == ""
    assert _meta(home, catalog.mark_key("folder-digest")) is not None


def test_digest_run_that_was_never_recorded_is_not_trusted(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    home = _home(tmp_path)
    _seed(home)
    _jobs(home, status="ok", ran_at=time.time() - 3600)  # an older run, before this pending mark
    assert _go(monkeypatch, capsys, home, "folder-digest")
    assert _go(monkeypatch, capsys, home, "folder-digest")  # still not confirmed: shown again


@pytest.mark.parametrize("status", ["delivery_failed", "cancelled", "blocked_config"])
def test_digest_other_outcomes_keep_the_window(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str], status: str
) -> None:
    home = _home(tmp_path)
    _seed(home)
    _jobs(home, status=None, ran_at=None)
    assert _go(monkeypatch, capsys, home, "folder-digest")
    _jobs(home, status=status, ran_at=time.time() + 5)
    assert _go(monkeypatch, capsys, home, "folder-digest")


def test_digest_without_a_cron_record_keeps_the_old_behaviour(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    """No ``jobs.json`` / no job by that name (run by hand): the mark moves on the next run."""
    home = _home(tmp_path)
    _seed(home)
    assert _go(monkeypatch, capsys, home, "folder-digest")
    assert _go(monkeypatch, capsys, home, "folder-digest") == ""


def test_other_routines_ignore_the_cron_record(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    home = _home(tmp_path)
    _seed(home)
    _jobs(home, status="error", ran_at=time.time() + 5)
    assert _go(monkeypatch, capsys, home, "new-without-folder")
    assert _go(monkeypatch, capsys, home, "new-without-folder") == ""


# =========================================================================== journal mode


def _journal_mode(home: Path) -> str:
    return str(_sql(home, "PRAGMA journal_mode")[0][0]).lower()


def test_routine_keeps_the_journal_mode_it_found(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    home = _home(tmp_path)
    _seed(home)
    conn = sqlite3.connect(str(_db_file(home)), isolation_level=None)
    try:
        assert conn.execute("PRAGMA journal_mode=DELETE").fetchone()[0].lower() == "delete"
    finally:
        conn.close()
    assert _go(monkeypatch, capsys, home, "morning-digest")
    assert _journal_mode(home) == "delete"


def test_routine_keeps_wal_when_it_is_wal(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    home = _home(tmp_path)
    _seed(home)
    assert _journal_mode(home) == "wal"
    assert _go(monkeypatch, capsys, home, "morning-digest")
    assert _journal_mode(home) == "wal"


# =========================================================================== remove


def _age_everything(home: Path, seconds: int) -> None:
    then = int(time.time()) - seconds
    _exec(home, "UPDATE videos SET first_seen_at = ?", (then,))
    _exec(home, "UPDATE channels SET added_at = ?", (then,))


def _old_marks(home: Path) -> None:
    old = str(int(time.time()) - 10 * DAY)
    for key in TG_KEYS:
        _exec(
            home,
            "INSERT INTO meta (key, value) VALUES (?, ?)"
            " ON CONFLICT(key) DO UPDATE SET value = excluded.value",
            (catalog.mark_key(key), old),
        )


def test_remove_deletes_covers_and_marks_and_reinstall_starts_fresh(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    home = _make_home(tmp_path)
    inst, _ = _install(home)
    _seed(home)
    _old_marks(home)
    _age_everything(home, 3 * 3600)  # arrived after the last run, but hours ago
    folder = cover.covers_dir(home)
    folder.mkdir(parents=True)
    (folder / "abcdefghijk.jpg").write_bytes(JPEG)
    (folder / ".abcdefghijk.jpg.x.part").write_bytes(b"x")
    # with the old mark the favorites routine would report all of it
    report = inst.remove(lambda q, c: "remove")
    assert set(report.installed) >= set(TG_KEYS)
    assert not folder.exists()
    assert _sql(home, "SELECT key FROM meta WHERE key LIKE 'routine.%'") == []
    _install(home)
    assert _go(monkeypatch, capsys, home, "favorites-alert") == ""  # only the last hour counts


def test_remove_some_keeps_the_others(tmp_path: Path) -> None:
    home = _make_home(tmp_path)
    inst, _ = _install(home)
    _seed(home)
    _old_marks(home)
    folder = cover.covers_dir(home)
    folder.mkdir(parents=True)
    (folder / "abcdefghijk.jpg").write_bytes(JPEG)
    inst.remove(lambda q, c: "remove", keys=["morning-digest"])
    left = {r[0] for r in _sql(home, "SELECT key FROM meta WHERE key LIKE 'routine.%'")}
    assert left == {catalog.mark_key(k) for k in TG_KEYS if k != "morning-digest"}
    assert (folder / "abcdefghijk.jpg").is_file()  # favoritos still uses it
    inst.remove(lambda q, c: "remove", keys=["favorites-alert"])
    assert not folder.exists()


def test_remove_without_a_database_creates_none(tmp_path: Path) -> None:
    home = _make_home(tmp_path)
    inst, _ = _install(home)
    report = inst.remove(lambda q, c: "remove")
    assert set(report.installed) >= set(TG_KEYS)
    assert not _db_file(home).exists()


def test_refused_remove_keeps_marks_and_covers(tmp_path: Path) -> None:
    home = _make_home(tmp_path)
    inst, _ = _install(home)
    _seed(home)
    _old_marks(home)
    folder = cover.covers_dir(home)
    folder.mkdir(parents=True)
    (folder / "abcdefghijk.jpg").write_bytes(JPEG)
    assert inst.remove(lambda q, c: None).cancelled
    assert (folder / "abcdefghijk.jpg").is_file()
    assert len(_sql(home, "SELECT key FROM meta WHERE key LIKE 'routine.%'")) == len(TG_KEYS)


# =========================================================================== Short cover


@pytest.fixture
def _covers_on(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.delenv(cover.DISABLE_ENV)


@pytest.mark.usefixtures("_covers_on")
def test_short_cover_asks_for_the_original_aspect_first(tmp_path: Path) -> None:
    http = FakeHttp()
    assert cover.fetch(http, tmp_path, "abcdefghijk", short=True)
    assert http.urls == ["https://i.ytimg.com/vi/abcdefghijk/oardefault.jpg"]


@pytest.mark.usefixtures("_covers_on")
def test_no_vertical_thumbnail_falls_back_to_the_usual_sizes(tmp_path: Path) -> None:
    """A regular video (or an older Short) answers 404 for the original-aspect file."""
    http = FakeHttp({"oardefault.jpg": (404, b"x" * 1097)})
    assert cover.fetch(http, tmp_path, "abcdefghijk", short=True)
    assert [u.rsplit("/", 1)[1] for u in http.urls] == ["oardefault.jpg", "maxresdefault.jpg"]


@pytest.mark.usefixtures("_covers_on")
def test_regular_video_cover_is_unchanged(tmp_path: Path) -> None:
    http = FakeHttp()
    assert cover.fetch(http, tmp_path, "abcdefghijk")
    assert http.urls == ["https://i.ytimg.com/vi/abcdefghijk/maxresdefault.jpg"]


@pytest.mark.usefixtures("_covers_on")
def test_favorites_card_of_a_short_uses_the_vertical_cover(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    home = _home(tmp_path)
    seeded = _seed(home)
    fire, mkbhd = _channel_id(seeded, "fireship"), _channel_id(seeded, "mkbhd")
    _exec(home, "UPDATE videos SET is_short = 1 WHERE channel_id = ?", (fire,))
    _exec(home, "UPDATE videos SET is_short = 0 WHERE channel_id = ?", (mkbhd,))
    fire_ids = {r[0] for r in _sql(home, "SELECT id FROM videos WHERE channel_id = ?", (fire,))}
    http = FakeHttp()
    out = _go(monkeypatch, capsys, home, "favorites-alert", http=http)
    asked = {u.rsplit("/", 2)[1]: u.rsplit("/", 1)[1] for u in http.urls}
    assert asked and all(
        name == ("oardefault.jpg" if vid in fire_ids else "maxresdefault.jpg")
        for vid, name in asked.items()
    ), http.urls
    assert set(asked.values()) == {"oardefault.jpg", "maxresdefault.jpg"}
    assert out.count("MEDIA:") == len(asked)
