"""Unsubscribe queue: a repeated approval and the extension's report.

- An approval sent twice (the Desktop retries after a timeout while the first call was already
  queued) never creates a second queue row: the RPC answers with the item that is already there.
- When the extension reports a result, the core publishes ``queue.changed`` with the new
  ``pending`` count. The Cleanup screen does not depend on it (the event is dropped when the
  extension's server lives in a process with no Desktop window), but it must be published.
"""

from __future__ import annotations

from typing import Any

import pytest
from test_cleanup import queue_rows, rdb, relation, rw, subscribe  # noqa: F401 — fixtures

from tube_pkg.core import types as T
from tube_pkg.ext import queue as ext_queue
from tube_pkg.rpc import cleanup as rpc_cleanup


def _device() -> T.Device:
    return T.Device(id="dev_queue", name="Chrome", created_at=0)


@pytest.mark.parametrize("method", ["approve", "resubscribe"])
def test_repeated_rpc_approval_keeps_one_queue_row(rw: Any, wire: Any, method: str) -> None:  # noqa: F811
    (channel,) = subscribe(rw)
    if method == "resubscribe":
        rw.channels.set_relation(channel, T.Relation.ex, actor=T.Actor.extension, reason="test")
    wire.set_many(cleanup=rw.cleanup)
    call = rpc_cleanup.cleanup_approve if method == "approve" else rpc_cleanup.cleanup_resubscribe
    first = call({"channel_ids": [channel]})
    rw.clock.advance(31)  # the Desktop gave up after 30 s and the person clicked again
    second = call({"channel_ids": [channel]})
    assert first["ok"] and second["ok"], (first, second)
    assert [i["id"] for i in second["data"]["items"]] == [i["id"] for i in first["data"]["items"]]
    assert len(queue_rows(rw)) == 1


def test_extension_result_publishes_queue_changed_with_pending(rw: Any) -> None:  # noqa: F811
    (channel,) = subscribe(rw)
    (item,) = rw.cleanup.approve([channel], T.ApprovedVia.desktop_rpc)
    before = len(rw.events.events)
    env = ext_queue.post_queue_result(
        _device(), {"status": "done"}, {"id": item.id}, cleanup=rw.cleanup
    )
    assert env["ok"], env
    published = [e for e in rw.events.events[before:] if e[0] == "queue.changed"]
    assert published, rw.events.events[before:]
    payload = published[-1][1]
    assert payload["queue_ids"] == [item.id] and payload["pending"] == 0
    assert relation(rw, channel) is T.Relation.ex
