"""Background work of the code generation in use, so that a generation swap can stop it first.

A plugin update with Hermes open swaps the ``tube_pkg`` generation in the same process
(``_bootstrap.refresh``); retiring the old one closes its databases (``wiring.shutdown``). Work that
generation started in its own threads (the RSS cycle, a single-channel refresh, the
duration/Shorts pass, on-demand Shorts, AI jobs, the browser's follow, the extension server's
requests, the Desktop's add, feed duration fetches) would then hit a closed database halfway. So:

- each piece of work runs inside ``task(name, db)`` and gets a ``Token``; it checks
  ``token.stopped`` at its checkpoints (and waits through ``token.wait`` / ``token.future``, which
  wake up at once on a stop) and, when stopped, saves what it has, releases its locks and ends
  with a single info line. The token of the task running in this context is ``current()``;
  ``check()`` raises ``Stopped`` once it was stopped;
- a call that cannot be interrupted and touches no database (a model answer, a YouTube lookup)
  goes through ``interruptible(fn, ...)``: inside a task it runs on a helper thread and a stop
  wakes the task at once with ``Stopped`` (the late answer is dropped); outside a task it is a
  plain call;
- ``stop(dbs, timeout)`` (``wiring.shutdown``, before closing the databases) stops the work on
  those databases (with ``unbound=True`` also the work tied to no database: requests, tools) and
  waits for it, at most *timeout*; work started afterwards on one of them is stopped from the
  start. A task's ``on_stop`` callback runs in the stopping thread, before the wait (the database
  is still open): an AI job closes its row there even if its thread is stuck;
- ``hold_lock``/``drop_lock`` keep the owners of the cross-process locks (``meta.refresh_lock``,
  ``meta.details_lock``) and of the AI jobs this generation holds. A lock or a job written by
  **this process** whose owner no live code holds (``lock_is_orphan``/``is_orphan``) was left by a
  retired generation whose database is closed: it can never be released nor written again, so the
  new generation takes it over (or closes it) instead of waiting for its lease.

Each generation has its own copy of this module (it lives under ``tube_pkg``): stopping the old
generation's work never touches the new one's. Standard library only; the only threads it starts
are the helpers of ``interruptible``.
"""

from __future__ import annotations

import contextvars
import logging
import os
import threading
import time
from collections.abc import Callable, Iterable, Iterator, Mapping
from concurrent.futures import FIRST_COMPLETED, Future, wait
from contextlib import contextmanager
from typing import Any, TypeVar

logger = logging.getLogger(__name__)

STOP_WAIT_S = 5.0
"""How long a generation swap waits for the work to stop before closing the databases anyway."""

_R = TypeVar("_R")


class Stopped(Exception):
    """The current task was stopped (a generation swap): raised by ``check`` and
    ``interruptible``. Not a ``TubeError``: it never becomes a domain error by itself; the place
    that started the task turns it into its existing \"stopped\" answer."""

    def __init__(self, name: str = "") -> None:
        super().__init__(name or "stopped")
        self.name = name


class Token:
    """Stop signal of one piece of work."""

    def __init__(
        self, name: str, db: Any = None, *, on_stop: Callable[[], None] | None = None
    ) -> None:
        self.name = name
        self.db = db
        self.on_stop = on_stop
        self.thread = threading.get_ident()
        self._event = threading.Event()
        self.future: Future[None] = Future()
        """Resolved on stop: add it to a ``concurrent.futures.wait`` to wake up at once."""

    @property
    def stopped(self) -> bool:
        return self._event.is_set()

    def wait(self, seconds: float) -> bool:
        """Sleep *seconds* or until stopped. ``True`` if stopped."""
        return self._event.wait(max(float(seconds), 0.0))

    def stop(self) -> bool:
        """``True`` if this call stopped it (``False``: already stopped)."""
        if self._event.is_set():
            return False
        self._event.set()
        try:
            self.future.set_result(None)
        except Exception:  # noqa: BLE001 — already resolved
            pass
        return True


_MX = threading.Condition(threading.Lock())
_TASKS: list[Token] = []
_CLOSING: list[Any] = []
"""Databases being closed (kept by reference: an ``id`` could be reused)."""
_LOCKS: set[str] = set()
_CURRENT: contextvars.ContextVar[Token | None] = contextvars.ContextVar(
    "tube_background_task", default=None
)


def _closing(db: Any) -> bool:
    return any(d is db for d in _CLOSING)


def closing(db: Any) -> bool:
    """Is *db* being closed by a generation swap (new work on it is stopped from the start)?"""
    with _MX:
        return _closing(db)


@contextmanager
def task(
    name: str, db: Any = None, *, on_stop: Callable[[], None] | None = None
) -> Iterator[Token]:
    """Run a piece of work as known to ``stop``; yields its ``Token`` (also ``current()`` in
    this context while the block runs). *db* = the database it writes (``None``: tied to none,
    stopped only by ``stop(..., unbound=True)``). *on_stop* runs once, in the thread that stops
    it."""
    token = Token(name, db, on_stop=on_stop)
    with _MX:
        if db is not None and _closing(db):
            token.stop()
        _TASKS.append(token)
    mark = _CURRENT.set(token)
    try:
        yield token
    finally:
        _CURRENT.reset(mark)
        with _MX:
            if token in _TASKS:
                _TASKS.remove(token)
            _MX.notify_all()


def current() -> Token | None:
    """Token of the task running in this context (``None`` outside one)."""
    return _CURRENT.get()


def stopped() -> bool:
    """Was the task running in this context stopped? (``False`` outside one.)"""
    token = _CURRENT.get()
    return token is not None and token.stopped


def check() -> None:
    """Checkpoint: ``Stopped`` if the task running in this context was stopped."""
    token = _CURRENT.get()
    if token is not None and token.stopped:
        raise Stopped(token.name)


def _bare(fn: Callable[..., _R], args: tuple[Any, ...], kwargs: Mapping[str, Any]) -> _R:
    _CURRENT.set(None)  # the helper thread is not the task: it never waits for a stop itself
    return fn(*args, **kwargs)


def interruptible(fn: Callable[..., _R], /, *args: Any, **kwargs: Any) -> _R:
    """``fn(*args, **kwargs)`` that a stop of the current task does not wait for.

    Only for calls that touch no database (a model answer, a YouTube lookup): inside a task the
    call runs on a helper thread (with this context) and ``Stopped`` is raised as soon as the task
    is stopped; the call's late result or error is dropped. Outside a task: a plain call."""
    token = _CURRENT.get()
    if token is None:
        return fn(*args, **kwargs)
    if token.stopped:
        raise Stopped(token.name)
    box: Future[_R] = Future()
    ctx = contextvars.copy_context()

    def run() -> None:
        try:
            box.set_result(ctx.run(_bare, fn, args, kwargs))
        except BaseException as exc:  # noqa: BLE001 — handed back to the caller (or dropped)
            box.set_exception(exc)

    threading.Thread(target=run, name=f"tube-call ({token.name})", daemon=True).start()
    either: list[Future[Any]] = [box, token.future]
    wait(either, return_when=FIRST_COMPLETED)
    if box.done():
        return box.result()
    raise Stopped(token.name)


def wait_done(futures: Iterable[Future[Any]], timeout: float) -> set[Future[Any]]:
    """``concurrent.futures.wait(futures, timeout)`` (all of them) that also returns as soon as the
    current task is stopped. Returns the futures done by then."""
    pending = set(futures)
    token = _CURRENT.get()
    if token is None:
        return set(wait(pending, timeout=max(timeout, 0.0))[0])
    deadline = time.monotonic() + max(timeout, 0.0)
    everything = set(pending)
    while pending and not token.stopped:
        left = deadline - time.monotonic()
        if left <= 0:
            break
        _, pending = wait(pending | {token.future}, timeout=left, return_when=FIRST_COMPLETED)
        pending.discard(token.future)
    return {f for f in everything if f.done()}


def running() -> list[str]:
    """Names of the work running now (tests, logs)."""
    with _MX:
        return [t.name for t in _TASKS]


def stop(
    dbs: Iterable[Any] | None = None, *, timeout: float = STOP_WAIT_S, unbound: bool = False
) -> list[str]:
    """Stop the work on *dbs* (``None``: all of it; *unbound*: also the work tied to no
    database) and wait until it ends, at most *timeout*.

    Work of the calling thread is not waited for (it would wait for itself). Returns the names of
    the work still running when the time ran out (the caller goes on anyway)."""
    targets = None if dbs is None else list(dbs)
    me = threading.get_ident()

    def mine(t: Token) -> bool:
        if targets is None:
            return True
        if t.db is None:
            return unbound
        return any(t.db is d for d in targets)

    with _MX:
        if targets is not None:
            _CLOSING.extend(d for d in targets if not _closing(d))
        fresh = [t for t in _TASKS if mine(t) and t.stop()]
    # outside the lock: a callback writes to the database, whose lock a task may hold while it
    # waits for this one (registering a task)
    for t in fresh:
        if t.on_stop is not None:
            try:
                t.on_stop()
            except Exception:  # noqa: BLE001 — the wait and the close go on regardless
                logger.debug("stop callback of %s failed", t.name, exc_info=True)
    with _MX:
        _MX.wait_for(
            lambda: not any(mine(t) and t.thread != me for t in _TASKS), timeout=max(timeout, 0.0)
        )
        return [t.name for t in _TASKS if mine(t) and t.thread != me]


def hold_lock(owner: str) -> None:
    """This generation holds the cross-process lock (or the AI job) of *owner* (just taken)."""
    with _MX:
        _LOCKS.add(owner)


def drop_lock(owner: str) -> None:
    with _MX:
        _LOCKS.discard(owner)


def is_orphan(pid: Any, owner: str) -> bool:
    """Written by this process (*pid*) for an *owner* no live code of this generation holds: left
    by a retired generation (its database is closed, it cannot finish it). Another process's
    (or no) pid is never an orphan here."""
    try:
        number = int(pid)
    except (TypeError, ValueError):
        return False
    if number != os.getpid():
        return False
    with _MX:
        return str(owner) not in _LOCKS


def lock_is_orphan(lock: Mapping[str, Any] | None) -> bool:
    """A lock this process wrote whose owner no live code of this generation holds: left by a
    retired generation (its database is closed, it cannot release it). A lock without ``pid`` or
    of another process is never an orphan here (its lease decides)."""
    if not lock:
        return False
    return is_orphan(lock.get("pid"), str(lock.get("owner")))


__all__ = [
    "STOP_WAIT_S",
    "Stopped",
    "Token",
    "check",
    "closing",
    "current",
    "drop_lock",
    "hold_lock",
    "interruptible",
    "is_orphan",
    "lock_is_orphan",
    "running",
    "stop",
    "stopped",
    "task",
    "wait_done",
]
