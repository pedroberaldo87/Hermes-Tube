"""Channel lookups deferred from a sync or import batch (plan B8).

``ChannelService.upsert_many`` resolves items without a channel id through
``YouTubeClient.resolve_channel`` (one channel page, about 1 MB, each). A batch may hold up to
5000 items (``ext/sync.MAX_CHANNELS``), and it runs on the request thread, so the service resolves
at most ``MAX_INLINE_RESOLVES`` per call and hands the rest to this queue:

- the queue lives in ``meta.resolve_queue`` (one JSON list), so it survives a restart and is
  shared by every process of the profile; at most ``MAX_QUEUE`` entries (the oldest go first,
  with a warning);
- an entry is the item's own fields plus the ``source``/``relation``/``actor`` of its batch and
  an ``attempts`` count; the same reference (handle or URL) is queued once;
- ``take(db, limit)`` leases entries instead of removing them (``lease`` token and
  ``leased_until``, ``LEASE_S``), and ``finish(db, taken, failed)`` removes the leased ones and
  queues the failed ones again; each runs in one short transaction, and the network lookups
  happen between them, outside any transaction (the caller's job). A drain that dies in between
  loses nothing: once the lease runs out another drain takes the entries again (V01-F8);
- an entry that failed ``ATTEMPTS`` times is dropped with an info log line;
- every drop (cap or attempts) is counted in ``meta.resolve_queue_dropped`` (``dropped(db)``),
  so nothing leaves the queue silently.

No network and no thread here: the caller (``ChannelService.resolve_pending``, run by the RSS
cycle on its own thread) does the lookups.
"""

from __future__ import annotations

import json
import logging
import secrets
import time
from collections.abc import Iterable, Mapping, Sequence
from typing import Any

from tube_pkg.core import types as T

log = logging.getLogger(__name__)

META_KEY = "resolve_queue"
META_DROPPED = "resolve_queue_dropped"
"""Total entries dropped so far (by the cap or after ``ATTEMPTS`` failed lookups)."""
MAX_INLINE_RESOLVES = 50
"""Most channel lookups one ``upsert_many`` call (or one drain step) makes."""
MAX_QUEUE = 5000
"""Most entries kept in the queue (the subscription ceiling)."""
ATTEMPTS = 3
"""Failed lookups after which an entry leaves the queue."""
LEASE_S = 1800.0
"""How long entries taken by a drain stay out of other drains' reach (a drain step makes at most
``MAX_INLINE_RESOLVES`` lookups, each with its own HTTP timeout)."""

_FIELDS = ("title", "handle", "url", "thumb", "folder_id")


def ref_of(entry: Mapping[str, Any]) -> str:
    """The reference that is looked up (handle first, then URL); ``""`` when there is none."""
    return str(entry.get("handle") or entry.get("url") or "")


def entry_for(
    item: T.ChannelIn, *, source: T.ChannelSource, relation: T.Relation | None, actor: T.Actor
) -> dict[str, Any]:
    """The queue entry of *item* (JSON-ready)."""
    out: dict[str, Any] = {k: getattr(item, k) for k in _FIELDS if getattr(item, k)}
    out["tag_ids"] = list(item.tag_ids)
    if item.favorite is not None:
        out["favorite"] = bool(item.favorite)
    out["source"] = T.ChannelSource(source).value
    out["relation"] = relation.value if relation is not None else None
    out["actor"] = T.Actor(actor).value
    out["attempts"] = 0
    return out


def item_of(entry: Mapping[str, Any], channel_id: str) -> T.ChannelIn:
    """The ``ChannelIn`` to write once *entry* was resolved to *channel_id*."""
    return T.ChannelIn(
        title=str(entry.get("title") or ""),
        channel_id=channel_id,
        handle=entry.get("handle"),
        url=entry.get("url"),
        thumb=entry.get("thumb"),
        folder_id=entry.get("folder_id"),
        tag_ids=tuple(t for t in entry.get("tag_ids") or () if isinstance(t, str)),
        favorite=entry.get("favorite"),
    )


def batch_key(entry: Mapping[str, Any]) -> tuple[str, str | None, str]:
    """``(source, relation, actor)``: entries with the same key are written in one batch."""
    return (str(entry["source"]), entry.get("relation"), str(entry["actor"]))


def _load(db: T.Db) -> list[dict[str, Any]]:
    row = db.query_one("SELECT value FROM meta WHERE key = ?", (META_KEY,))
    try:
        data = json.loads(row["value"]) if row and row["value"] else []
    except (TypeError, ValueError):
        log.warning("meta.%s unreadable: starting an empty queue", META_KEY)
        return []
    return (
        [e for e in data if isinstance(e, dict) and ref_of(e) and "source" in e]
        if isinstance(data, list)
        else []
    )


def _count_dropped(db: T.Db, n: int) -> None:
    if n <= 0:
        return
    db.execute(
        "INSERT INTO meta (key, value) VALUES (?, ?)"
        " ON CONFLICT (key) DO UPDATE SET value = CAST(CAST(value AS INTEGER) + ? AS TEXT)",
        (META_DROPPED, str(n), n),
    )


def _store(db: T.Db, entries: Sequence[Mapping[str, Any]]) -> None:
    if not entries:
        db.execute("DELETE FROM meta WHERE key = ?", (META_KEY,))
        return
    kept = list(entries)
    over = len(kept) - MAX_QUEUE
    if over > 0:
        log.warning(
            "resolve queue full (%s entries): dropped the %s oldest channel lookup(s)",
            MAX_QUEUE,
            over,
        )
        _count_dropped(db, over)
        kept = kept[over:]
    db.execute(
        "INSERT INTO meta (key, value) VALUES (?, ?)"
        " ON CONFLICT (key) DO UPDATE SET value = excluded.value",
        (META_KEY, json.dumps(kept, ensure_ascii=False)),
    )


def add(db: T.Db, entries: Iterable[Mapping[str, Any]]) -> int:
    """Queue *entries* (a reference already queued is skipped). Returns the queue size."""
    new = [dict(e) for e in entries if ref_of(e)]
    with db.transaction():
        queue = _load(db)
        if not new:
            return len(queue)
        seen = {ref_of(e).casefold() for e in queue}
        for entry in new:
            entry.pop("lease", None)
            entry.pop("leased_until", None)
            ref = ref_of(entry).casefold()
            if ref not in seen:
                seen.add(ref)
                queue.append(entry)
        _store(db, queue)
        return min(len(queue), MAX_QUEUE)


def _leased(entry: Mapping[str, Any], now: float) -> bool:
    until = entry.get("leased_until")
    return isinstance(until, int | float) and not isinstance(until, bool) and until > now


def take(db: T.Db, limit: int, *, now: float | None = None) -> list[dict[str, Any]]:
    """Lease and return up to *limit* entries, oldest first, that no live lease holds. They stay
    in the queue until ``finish``; if the drain never finishes, the lease runs out after
    ``LEASE_S`` and another drain takes them."""
    if limit <= 0:
        return []
    at = time.time() if now is None else float(now)
    with db.transaction():
        queue = _load(db)
        head: list[dict[str, Any]] = []
        for entry in queue:
            if len(head) >= limit:
                break
            if _leased(entry, at):
                continue
            entry["lease"] = secrets.token_hex(8)
            entry["leased_until"] = at + LEASE_S
            head.append(dict(entry))
        if head:
            _store(db, queue)
        return head


def finish(
    db: T.Db, taken: Iterable[Mapping[str, Any]], failed: Iterable[Mapping[str, Any]] = ()
) -> None:
    """End a drain step: remove the entries *taken* by it, then queue again the *failed* ones,
    one attempt more (the exhausted ones are dropped, logged and counted). One transaction."""
    leases = {str(e.get("lease")) for e in taken if e.get("lease")}
    again: list[dict[str, Any]] = []
    gave_up = 0
    for entry in failed:
        attempts = int(entry.get("attempts") or 0) + 1
        if attempts >= ATTEMPTS:
            log.info("gave up resolving %r after %s attempts", ref_of(entry), attempts)
            gave_up += 1
            continue
        again.append({**entry, "attempts": attempts})
    with db.transaction():
        queue = [e for e in _load(db) if str(e.get("lease")) not in leases]
        _store(db, queue)
        _count_dropped(db, gave_up)
        if again:
            add(db, again)


def release(db: T.Db, taken: Iterable[Mapping[str, Any]]) -> None:
    """Give the entries *taken* back untouched (no attempt counted), for any drain to take."""
    leases = {str(e.get("lease")) for e in taken if e.get("lease")}
    if not leases:
        return
    with db.transaction():
        queue = _load(db)
        for entry in queue:
            if str(entry.get("lease")) in leases:
                entry.pop("lease", None)
                entry.pop("leased_until", None)
        _store(db, queue)


def dropped(db: T.Db) -> int:
    """Entries dropped so far by the cap or after ``ATTEMPTS`` failed lookups."""
    row = db.query_one("SELECT value FROM meta WHERE key = ?", (META_DROPPED,))
    try:
        return int(row["value"]) if row and row["value"] else 0
    except (TypeError, ValueError):
        return 0


def size(db: T.Db) -> int:
    """Entries waiting in the queue."""
    return len(_load(db))


__all__ = [
    "ATTEMPTS",
    "LEASE_S",
    "MAX_INLINE_RESOLVES",
    "MAX_QUEUE",
    "META_DROPPED",
    "META_KEY",
    "add",
    "batch_key",
    "dropped",
    "entry_for",
    "finish",
    "item_of",
    "ref_of",
    "release",
    "size",
    "take",
]
