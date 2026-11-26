"""Running a routine inside the cron job (after ``_header.bootstrap``).

Contract with the Hermes cron: **stdout is the delivery** — empty = silence (not even the model is
called in the agent job); exit ≠ 0 = alert. That is why:

- everything that runs while the routine works has its stdout redirected to stderr (a library log
  never becomes a message); only the final text goes to stdout;
- missing database → silence, without creating the file (the plugin was never opened in this
  profile); an existing one is opened in the journal mode it already has (``open_existing_db``);
- every stderr line goes through the same Telegram filter as the messages (``_err``);
- database locked by another process (write transaction held beyond ``busy_timeout``) →
  silence + a warning on stderr, exit 0: the next run tries again and nothing is lost, because the
  "notified up to here" mark (``meta routine.<key>.mark``) is written **before** printing and
  only if the write succeeded (an agent routine writes a pending mark instead, confirmed on its
  next run: ``compose.settle_pending``);
- ``Outcome.media`` files are printed as ``MEDIA:<absolute path>`` lines after the text, which the
  cron delivers as a native photo; no text → no delivery, so no MEDIA line either;
- ``Outcome.cards`` (one message each: text + optional cover) are first tried through
  ``routines.deliver`` (the public ``hermes send`` command, one photo bubble per card, only when
  the routine's cron job was installed from Telegram). **Cards that were delivered directly are
  not printed.** Every card that was not delivered (no target, no ``hermes``, any failure) goes to
  stdout in the same shape as before: the texts of the remaining cards separated by one empty
  line, then one ``MEDIA:`` line per remaining cover. All cards delivered → stdout stays empty
  (a silent run, exit 0). The marks are written **before** any delivery, so a failure never
  repeats or loses a notice. ``TUBE_NO_DIRECT_SEND=1`` turns the direct path off;
- YouTube RSS down / no network → carries on with what is already in the database;
- any other failure → one line on stderr and exit 1 (the cron delivers it as an alert).

Paths come from the shim (``Resolved``); no ``os.environ`` to find the profile or database. No
model: routines have no ``ctx`` (they run outside the gateway), so they never call AI.
"""

from __future__ import annotations

import contextlib
import json
import sqlite3
import sys
import time
from collections.abc import Callable, Iterator, Mapping
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any

from tube_pkg._id import PLUGIN_ID
from tube_pkg.core import lang as lang_rule
from tube_pkg.core import types as T
from tube_pkg.routines import deliver
from tube_pkg.routines.catalog import mark_key, pending_key

LOCK_PROBE_TIMEOUT_S = 3.0
"""Wait for the write lock before giving up on this run (macOS ``sqlite3`` sleeps in 1 s steps:
measured ~2× this value in total). A normal plugin transaction lasts milliseconds."""


@dataclass(frozen=True)
class Outcome:
    """Result of a routine: text to deliver (``None`` = silence) and marks to write."""

    text: str | None = None
    marks: Mapping[str, int] = field(default_factory=dict)
    media: tuple[str, ...] = ()
    """Absolute paths of files delivered with the text (one ``MEDIA:`` line each, after the text).
    Never printed without text."""
    cards: tuple[deliver.Card, ...] = ()
    """Messages to try through ``hermes send`` first (see the module docstring). ``text`` must be
    their texts joined by an empty line (it gates marks and silence); ``media`` is ignored when
    there are cards."""
    pending: Mapping[str, int] = field(default_factory=dict)
    """Marks to confirm on the next run (agent routines: ``compose.settle_pending``)."""


@dataclass
class RoutineEnv:
    """What a routine sees: database, settings and services of the shim profile."""

    key: str
    home: Path
    db: T.Db
    settings: T.Settings
    graph: Any
    now: int
    lang: str
    """Resolved language (``core/lang``: explicit setting; with ``auto``, the profile's Hermes
    language; else ``en``)."""
    notes: list[str] = field(default_factory=list)
    """Warnings for stderr (diagnostics; never delivered)."""

    def get(self, name: str) -> Any:
        return self.graph.get(name)

    def mark(self, key: str | None = None) -> int | None:
        row = self.db.query_one(
            "SELECT value FROM meta WHERE key = ?", (mark_key(key or self.key),)
        )
        try:
            return int(float(row["value"])) if row and row["value"] is not None else None
        except (TypeError, ValueError):
            return None

    def pending(self, key: str | None = None) -> tuple[int, int] | None:
        """``(mark, written_at)`` of the unconfirmed mark; ``None`` if there is none. A value
        that does not parse is ignored (the next pending mark overwrites it)."""
        row = self.db.query_one(
            "SELECT value FROM meta WHERE key = ?", (pending_key(key or self.key),)
        )
        if not row or row["value"] is None:
            return None
        try:
            data = json.loads(row["value"])
            return int(data["mark"]), int(data["at"])
        except (TypeError, ValueError, KeyError):
            return None

    def t(self, pt: str, en: str) -> str:
        return lang_rule.pick(self.lang, pt, en)


Composer = Callable[[RoutineEnv], Outcome]


def _err(text: str) -> None:
    """One stderr line. On exit ≠ 0 the cron delivers stderr as the alert message, and a note can
    carry third-party text (an exception message), so it gets the same Telegram filter."""
    try:
        from tube_pkg.routines.compose import telegram_safe

        text = telegram_safe(text)
    except Exception:  # noqa: BLE001 - the line still goes out, as it was
        pass
    sys.stderr.write(f"[{PLUGIN_ID}] {text}\n")
    sys.stderr.flush()


def is_lock_error(exc: BaseException) -> bool:
    if not isinstance(exc, sqlite3.OperationalError):
        return False
    msg = str(exc).lower()
    return "locked" in msg or "busy" in msg


def _write_lock_free(path: Path, timeout: float = LOCK_PROBE_TIMEOUT_S) -> bool:
    """Can the write lock be taken within *timeout*? (standard library; rolled back at once)."""
    conn = sqlite3.connect(str(path), timeout=timeout, isolation_level=None)
    try:
        conn.execute("BEGIN IMMEDIATE")
        conn.execute("ROLLBACK")
        return True
    except sqlite3.OperationalError as exc:
        if is_lock_error(exc):
            return False
        raise
    finally:
        conn.close()


@contextlib.contextmanager
def _stdout_to_stderr() -> Iterator[None]:
    with contextlib.redirect_stdout(sys.stderr):
        yield


def open_existing_db(db_path: Path) -> T.Db:
    """The routine's connection to a database that already exists, in the journal mode it already
    has: the plugin process opens it with the Hermes policy, which keeps ``DELETE`` on network
    file systems, so a routine never switches it to WAL (``core/db.from_connection`` without
    ``force_wal``)."""
    from tube_pkg.core import db as dbmod

    return dbmod.from_connection(dbmod.connect(dbmod.resolve_path(str(db_path))))


def _open_env(key: str, home: Path, db_path: Path) -> RoutineEnv:
    from tube_pkg import wiring
    from tube_pkg.adapters.settings import build as build_settings

    db = open_existing_db(db_path)
    try:
        settings = build_settings(home=home)
        graph = wiring.Graph(db=db, settings=settings, ctx=None)
        return RoutineEnv(
            key=key,
            home=home,
            db=db,
            settings=settings,
            graph=graph,
            now=int(time.time()),
            lang=lang_rule.resolve(settings, home=home),
        )
    except BaseException:
        db.close()
        raise


def _alert_lang(home: Path) -> str:
    """Language of the cron alert (exit ≠ 0 becomes a message): same rule, DB left closed."""
    try:
        from tube_pkg.adapters.settings import build as build_settings

        return lang_rule.resolve(build_settings(home=home), home=home)
    except Exception:  # noqa: BLE001 — the alert goes out even without readable settings
        return lang_rule.DEFAULT


def _media_lines(paths: tuple[str, ...]) -> list[str]:
    """``MEDIA:<path>`` lines for the files that really exist (absolute path, one line each)."""
    lines: list[str] = []
    for raw in paths:
        path = str(raw)
        if path and "\n" not in path and "\r" not in path and Path(path).is_absolute():
            if Path(path).is_file():
                lines.append(f"MEDIA:{path}")
    return lines


_UPSERT_META = (
    "INSERT INTO meta (key, value) VALUES (?, ?)"
    " ON CONFLICT(key) DO UPDATE SET value = excluded.value"
)


def save_marks(
    db: T.Db,
    marks: Mapping[str, int],
    *,
    pending: Mapping[str, int] | None = None,
    now: int | None = None,
) -> None:
    """Write the marks (and the pending marks, stamped with *now*) in one transaction."""
    if not marks and not pending:
        return
    stamp = int(time.time()) if now is None else int(now)
    with db.transaction():
        for key, value in marks.items():
            db.execute(_UPSERT_META, (mark_key(key), str(int(value))))
        for key, value in (pending or {}).items():
            data = json.dumps({"mark": int(value), "at": stamp})
            db.execute(_UPSERT_META, (pending_key(key), data))


def settle_marks(db: T.Db, key: str, value: int | None) -> None:
    """Drop the pending mark of *key*; with *value*, make it the mark first (one transaction)."""
    with db.transaction():
        if value is not None:
            db.execute(_UPSERT_META, (mark_key(key), str(int(value))))
        db.execute("DELETE FROM meta WHERE key = ?", (pending_key(key),))


def _deliver_cards(
    key: str, home: Path, cards: tuple[deliver.Card, ...]
) -> tuple[str | None, list[str]]:
    """Try the cards through ``hermes send``; returns the stdout text and MEDIA lines left."""
    try:
        sent = deliver.send_cards(cards, home, key=key, note=lambda m: _err(f"routine {key}: {m}"))
    except Exception as exc:  # noqa: BLE001 - never lose the message: the cron delivers it
        _err(f"routine {key}: direct delivery failed ({type(exc).__name__})")
        sent = 0
    rest = cards[max(0, min(sent, len(cards))) :]
    text = "\n\n".join(c.text.strip() for c in rest if c.text.strip())
    lines = [line for c in rest if (line := deliver.media_line(c.media)) is not None]
    return (text or None), lines


def run(key: str, resolved: Any, *, warn: str | None = None) -> int:
    """Run routine *key* for the profile of *resolved* (``_header.Resolved``). Returns exit code."""
    from tube_pkg.routines.compose import COMPOSERS

    composer = COMPOSERS[key]
    home = Path(resolved.home)
    db_path = Path(resolved.db_path)
    lang = _alert_lang(home)
    if warn:
        _err(f"routine {key}: {warn}")
    if not db_path.is_file():
        _err(f"routine {key}: database does not exist yet ({db_path}); nothing to report")
        return 0
    text: str | None = None
    media: list[str] = []
    cards: tuple[deliver.Card, ...] = ()
    try:
        with _stdout_to_stderr():
            if not _write_lock_free(db_path):
                _err(f"routine {key}: database busy (locked by another process); retrying next run")
                return 0
            env = _open_env(key, home, db_path)
            try:
                outcome = composer(env)
                for note in env.notes:
                    _err(f"routine {key}: {note}")
                if outcome.text:
                    save_marks(env.db, outcome.marks, pending=outcome.pending, now=env.now)
                    text = outcome.text.strip()
                    media = _media_lines(outcome.media)
                    cards = tuple(outcome.cards)
            finally:
                env.db.close()
    except Exception as exc:  # noqa: BLE001 — becomes a readable cron alert
        if is_lock_error(exc):
            _err(f"routine {key}: database busy ({exc}); will retry next run")
            return 0
        detail = f"{type(exc).__name__}: {' '.join(str(exc).split())[:300]}"
        _err(
            lang_rule.pick(
                lang, f"rotina {key} falhou: {detail}", f"routine {key} failed: {detail}"
            )
        )
        return 1
    if text and cards:
        text, media = _deliver_cards(key, home, cards)
    if text:
        sys.stdout.write("".join(f"{line}\n" for line in [text, *media]))
        sys.stdout.flush()
    return 0


def run_maintenance(resolved: Any, *, warn: str | None = None) -> int:
    """The daily maintenance (``core/maintenance.py``) on the profile of *resolved*. Silent on
    stdout (nothing to deliver); a one-line summary on stderr; a failure → exit 1 (alert).
    Missing database → nothing to do; database busy → retried on the next run (exit 0)."""
    home = Path(resolved.home)
    db_path = Path(resolved.db_path)
    if warn:
        _err(f"maintenance: {warn}")
    if not db_path.is_file():
        return 0
    try:
        with _stdout_to_stderr():
            if not _write_lock_free(db_path):
                _err("maintenance: database busy (locked by another process); retrying next run")
                return 0
            env = _open_env("maintenance", home, db_path)
            try:
                report = env.get("maintenance").run(now=env.now)
            finally:
                env.db.close()
    except Exception as exc:  # noqa: BLE001 — becomes a readable cron alert
        if is_lock_error(exc):
            _err(f"maintenance: database busy ({exc}); will retry next run")
            return 0
        _err(f"maintenance failed: {type(exc).__name__}: {' '.join(str(exc).split())[:300]}")
        return 1
    _err(
        "maintenance: "
        f"{len(report.ex_to_ignored)} ex-subscriptions ignored, {report.jobs_purged} jobs,"
        f" {report.search_jobs_purged} searches, {report.changes_pruned} history rows and"
        f" {report.themes_expired} topic previews removed"
    )
    return 0


__all__ = [
    "Composer",
    "Outcome",
    "RoutineEnv",
    "is_lock_error",
    "open_existing_db",
    "run",
    "run_maintenance",
    "save_marks",
    "settle_marks",
]
