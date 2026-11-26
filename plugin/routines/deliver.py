"""Direct delivery of routine cards through the public ``hermes send`` command.

The Hermes cron delivers a script's stdout as a text message followed by a separate photo, wrapped
in a header and footer. For the ``favorites-alert`` routine the owner wants one photo bubble per
video with the text as its caption. ``hermes send --to telegram:<chat> --json`` does exactly that
when the message (read from stdin) ends with a ``MEDIA:<absolute path>`` line. This module runs it.

Rules:

- **Target.** Read only from the profile's own ``cron/jobs.json``: the job named like the routine
  (``catalog.job_names``) must have ``deliver == "origin"`` and an ``origin`` on ``telegram`` with a
  chat id that is digits with an optional leading minus (and, when set, a numeric thread id).
  Any other shape, file or platform means "no direct target". The id is never logged.
- **Command.** ``[hermes, "send", "--to", target, "--json"]``, fixed, ``shell=False``, the message
  as UTF-8 on stdin (never in the argument list), ``HERMES_HOME`` set to the profile home, stdout
  and stderr captured and never echoed. 40 s per message, 75 s for the whole run.
  Success is exit code 0 **and** a JSON object with ``"success": true`` as the **last** JSON
  object on stdout (one that starts a line; a banner or notice printed before or after it, or the
  indented JSON that ``hermes send --json`` prints, does not hide the confirmation).
- **Fallback.** The first failure of any kind (no executable, exit code, bad JSON, timeout, any
  exception) stops direct delivery. :func:`send_cards` returns how many cards (a prefix, in order)
  were delivered; the runner prints the rest on stdout for the cron. Nothing is sent twice by this
  module.
- **Timeout is a failure, on purpose.** After 40 s the message may already be in the chat, but
  without a confirmation this module cannot tell. It counts as not delivered and the card goes to
  the cron fallback, so in that rare case the user can get the same card twice. Losing a notice is
  worse than a duplicate one.
- ``TUBE_NO_DIRECT_SEND=1`` turns it off (used by the subprocess tests).
- **Environment of the child.** ``{**os.environ, "HERMES_HOME": <profile home>}``: the child is
  Hermes itself (``hermes send``), which needs its own configuration and keys, so it is the one
  child that is not given ``core/child_env.minimal_env()`` (``tests/test_guard_subprocess.py``
  allowlists it). Core has a helper that builds exactly this child env for a served profile,
  ``tools.environments.local.served_profile_child_env`` (it also drops the launch profile's
  ``.env`` residue in a multiplexed gateway), but Hermes v0.23.1 does not publish it:
  ``hermes_cli/data/plugin_api.json`` lists no ``tools.environments.local`` name, so a plugin may
  not import it (``tests/test_guard_hermes_imports.py``). So the rest of the environment is
  whatever Hermes' cron gave the routine script, and only ``HERMES_HOME`` is pinned to the
  routine's own profile. Switch to the helper once core publishes it.

The plugin never imports Hermes core, never calls the Bot API and never reads the bot token:
``hermes send`` owns the token.
"""

from __future__ import annotations

import json
import os
import re
import shutil
import subprocess
import time
from collections.abc import Callable, Sequence
from dataclasses import dataclass
from datetime import datetime
from pathlib import Path
from typing import Any

from tube_pkg.routines.catalog import job_names

DISABLE_ENV = "TUBE_NO_DIRECT_SEND"
PER_MESSAGE_TIMEOUT_S = 40.0
TOTAL_BUDGET_S = 75.0
MAX_JOBS_BYTES = 2 * 1024 * 1024

_CHAT_ID = re.compile(r"-?[0-9]+")
_THREAD_ID = re.compile(r"[0-9]+")


@dataclass(frozen=True)
class Card:
    """One message: text (no ``MEDIA:`` line) and the cover file that rides with it."""

    text: str
    media: str | None = None


def media_line(path: object) -> str | None:
    """``MEDIA:<path>`` for an absolute, single-line path of an existing file; else ``None``."""
    raw = str(path or "")
    if not raw or "\n" in raw or "\r" in raw or not Path(raw).is_absolute():
        return None
    return f"MEDIA:{raw}" if Path(raw).is_file() else None


def message_text(card: Card) -> str:
    """What ``hermes send`` reads: the text, then a final ``MEDIA:`` line when a cover exists."""
    line = media_line(card.media)
    return card.text if line is None else f"{card.text}\n{line}"


# =========================================================================== target


def _target_of(job: Any) -> str | None:
    if not isinstance(job, dict) or job.get("deliver") != "origin":
        return None
    origin = job.get("origin")
    if not isinstance(origin, dict) or origin.get("platform") != "telegram":
        return None
    chat = origin.get("chat_id")
    if not isinstance(chat, str) or not _CHAT_ID.fullmatch(chat):
        return None
    thread = origin.get("thread_id")
    if thread is None or thread == "":
        return f"telegram:{chat}"
    if isinstance(thread, bool):
        return None
    if isinstance(thread, int) and thread >= 0:
        thread = str(thread)
    if isinstance(thread, str) and _THREAD_ID.fullmatch(thread):
        return f"telegram:{chat}:{thread}"
    return None


def _jobs_named(home: Path, key: str) -> list[dict[str, Any]] | None:
    """The jobs of the profile's ``cron/jobs.json`` named like the routine (read-only); ``None``
    when the file is missing, too big or not the expected shape. May raise on a bad file."""
    path = Path(home) / "cron" / "jobs.json"
    if not path.is_file() or path.stat().st_size > MAX_JOBS_BYTES:
        return None
    data = json.loads(path.read_text(encoding="utf-8"))
    jobs = data.get("jobs") if isinstance(data, dict) else None
    if not isinstance(jobs, list):
        return None
    names = job_names(key)  # the 0.1.0 name too, until the installer renames it (plan B26)
    return [j for j in jobs if isinstance(j, dict) and j.get("name") in names]


def resolve_target(home: Path, key: str = "favorites-alert") -> str | None:
    """``telegram:CHAT[:THREAD]`` of the routine's cron job, or ``None`` (read-only, no raise)."""
    try:
        jobs = _jobs_named(home, key)
        if jobs is None:
            return None
        targets = {_target_of(j) for j in jobs}
        # two jobs with the same name and different places: do not guess
        return targets.pop() if len(targets) == 1 else None
    except Exception:  # noqa: BLE001 - no usable file means no direct target
        return None


@dataclass(frozen=True)
class LastRun:
    """How the cron recorded the last run of a routine's job."""

    status: str | None
    """``last_status`` (``ok``, ``error``, ``delivery_failed``…); ``None`` = never ran."""
    ran_at: float | None
    """``last_run_at`` as a Unix time; ``None`` = never ran."""


def _epoch(raw: str) -> float:
    stamp = datetime.fromisoformat(raw)
    return stamp.timestamp()  # a naive stamp is local time, as Hermes writes it


def last_run(home: Path, key: str) -> LastRun | None:
    """The cron's record of the routine job's last run (``last_status``/``last_run_at``, written
    by Hermes when a run ends), read-only. ``None`` when there is no single job with that name
    or the record is not in a shape this code knows (the caller then keeps its old behaviour)."""
    try:
        jobs = _jobs_named(home, key)
        if not jobs or len(jobs) != 1:
            return None
        job = jobs[0]
        if "last_status" not in job or "last_run_at" not in job:
            return None
        status, raw = job["last_status"], job["last_run_at"]
        if status is not None and not isinstance(status, str):
            return None
        if raw is None:
            return LastRun(status, None)
        if not isinstance(raw, str):
            return None
        return LastRun(status, _epoch(raw))
    except Exception:  # noqa: BLE001 - an unreadable record is an unknown record
        return None


# =========================================================================== send

Runner = Callable[..., Any]

_run: Runner = subprocess.run
_which: Callable[[str], str | None] = shutil.which
"""Seams for the tests (patched there); the real functions at run time."""


MAX_STDOUT_SCAN = 64 * 1024
_DECODER = json.JSONDecoder()


def _last_json_object(text: str) -> dict[str, Any] | None:
    """The last JSON object of *text* that starts at the beginning of a line (a nested object
    is indented or inside its parent, so it never counts on its own)."""
    text = text[-MAX_STDOUT_SCAN:]
    last: dict[str, Any] | None = None
    pos = 0
    while pos < len(text):
        start = text.find("{", pos)
        if start < 0:
            break
        if start and text[start - 1] != "\n":
            pos = start + 1
            continue
        try:
            obj, end = _DECODER.raw_decode(text, start)
        except ValueError:
            pos = start + 1
            continue
        if isinstance(obj, dict):
            last = obj
        pos = end
    return last


def _ok(proc: Any) -> bool:
    if getattr(proc, "returncode", None) != 0:
        return False
    out = getattr(proc, "stdout", b"")
    text = out.decode("utf-8", "replace") if isinstance(out, bytes) else str(out or "")
    data = _last_json_object(text)
    return data is not None and data.get("success") is True


def send_cards(
    cards: Sequence[Card],
    home: Path,
    *,
    key: str = "favorites-alert",
    note: Callable[[str], None] = lambda _msg: None,
    run: Runner | None = None,
    which: Callable[[str], str | None] | None = None,
    clock: Callable[[], float] = time.monotonic,
) -> int:
    """Send *cards* in order through ``hermes send``; returns how many were delivered.

    Stops at the first failure; the caller delivers ``cards[returned:]`` some other way.
    Reasons go to *note* (short, without the chat id or the message).
    """
    if not cards or os.environ.get(DISABLE_ENV) == "1":
        return 0
    target = resolve_target(home, key)
    if target is None:
        return 0
    exe = (which or _which)("hermes")
    if not exe:
        note("direct delivery skipped: the hermes command was not found")
        return 0
    argv = [exe, "send", "--to", target, "--json"]
    # R3SYS: Hermes' own child; v0.23.1 publishes no served-profile child env helper (docstring)
    env = {**os.environ, "HERMES_HOME": str(home)}
    deadline = clock() + TOTAL_BUDGET_S
    sent = 0
    for card in cards:
        remaining = deadline - clock()
        if remaining < 1.0:
            note("direct delivery stopped: time budget used up")
            break
        try:
            proc = (run or _run)(
                argv,
                input=message_text(card).encode("utf-8"),
                capture_output=True,
                timeout=min(PER_MESSAGE_TIMEOUT_S, remaining),
                env=env,
                shell=False,
                check=False,
            )
            if not _ok(proc):
                note(f"direct delivery failed (exit {getattr(proc, 'returncode', '?')})")
                break
        except subprocess.TimeoutExpired:
            note("direct delivery failed (timeout)")
            break
        except Exception as exc:  # noqa: BLE001 - never lose the message: fall back to stdout
            note(f"direct delivery failed ({type(exc).__name__})")
            break
        sent += 1
    return sent


__all__ = [
    "DISABLE_ENV",
    "Card",
    "LastRun",
    "last_run",
    "media_line",
    "message_text",
    "resolve_target",
    "send_cards",
]
