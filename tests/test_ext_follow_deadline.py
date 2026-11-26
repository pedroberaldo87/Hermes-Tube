"""``POST /ext/channels/follow`` past its deadline.

Following an unknown channel asks YouTube once. When that takes longer than
``FOLLOW_DEADLINE_S`` the route answers ``timeout`` (``details.pending``) and the lookup keeps
going: the channel shows up a moment later, attributed to the browser, and its first videos are
fetched. The same request sent again while the lookup runs joins it instead of asking YouTube
again.
"""

from __future__ import annotations

import threading
import time
from pathlib import Path
from typing import Any

import pytest
from _browser_env import UC_NEW, BrowserEnv, make_env

from tube_pkg.core import types as T
from tube_pkg.ext import library as LIB

DEADLINE = 0.2


class SlowYouTube:
    """Resolves ``@slow`` only after ``gate`` opens; counts the lookups."""

    def __init__(self) -> None:
        self.gate = threading.Event()
        self.calls: list[str] = []

    def resolve_channel(self, url_or_handle: str) -> T.ChannelInfo:
        self.calls.append(url_or_handle)
        if not self.gate.wait(10):
            raise T.YouTubeError("test gate never opened")
        return T.ChannelInfo(
            id=UC_NEW,
            title="Slow channel",
            handle="@slow",
            url=f"https://www.youtube.com/channel/{UC_NEW}",
        )


@pytest.fixture
def env(tmp_path: Path, monkeypatch: pytest.MonkeyPatch):
    e = make_env(tmp_path)
    slow = SlowYouTube()
    monkeypatch.setattr(e.channels, "youtube", slow)
    monkeypatch.setattr(LIB, "FOLLOW_DEADLINE_S", DEADLINE)
    e.slow = slow  # type: ignore[attr-defined]
    yield e
    slow.gate.set()
    _wait_idle()
    e.db.close()


def _wait_idle(timeout: float = 5.0) -> None:
    end = time.monotonic() + timeout
    while time.monotonic() < end:
        if not any(t.name.endswith("-ext-follow") and t.is_alive() for t in threading.enumerate()):
            return
        time.sleep(0.02)


def _wait_for(predicate: Any, timeout: float = 5.0) -> bool:
    end = time.monotonic() + timeout
    while time.monotonic() < end:
        if predicate():
            return True
        time.sleep(0.02)
    return False


def _follow(env: BrowserEnv, text: str = "@slow") -> dict[str, Any]:
    return env.call("follow_channel", {"url_or_handle": text})


def test_a_slow_lookup_answers_timeout_within_the_deadline(env: BrowserEnv) -> None:
    started = time.monotonic()
    out = _follow(env)
    elapsed = time.monotonic() - started
    assert out["ok"] is False and out["error"]["code"] == "timeout", out
    assert out["error"]["details"]["pending"] is True
    assert elapsed < DEADLINE + 1.0, elapsed


def test_the_late_result_lands_attributed_and_kicked(env: BrowserEnv) -> None:
    assert _follow(env)["error"]["code"] == "timeout"
    env.slow.gate.set()  # type: ignore[attr-defined]
    assert _wait_for(lambda: env.channels.get(UC_NEW) is not None)
    _wait_idle()
    channel = env.channels.get(UC_NEW)
    assert channel.relation is T.Relation.followed
    entry = env.changelog.list(limit=1)[0]
    assert entry.action is T.ChangeAction.channel_add
    assert entry.actor is T.Actor.extension and entry.payload["device_id"] == env.device.id
    assert env.refresher.kicks == [UC_NEW], "the first videos of a late follow are fetched too"


def test_the_same_request_again_does_not_ask_youtube_twice(env: BrowserEnv) -> None:
    assert _follow(env)["error"]["code"] == "timeout"
    again = _follow(env)
    assert again["ok"] is False and again["error"]["code"] == "timeout", again
    assert env.slow.calls == ["@slow"], env.slow.calls  # type: ignore[attr-defined]
    env.slow.gate.set()  # type: ignore[attr-defined]
    assert _wait_for(lambda: env.channels.get(UC_NEW) is not None)
    _wait_idle()
    done = _follow(env)
    assert done["ok"] is True and done["data"]["channel"]["id"] == UC_NEW
    assert done["data"]["change_id"] is None  # already followed: nothing new
    assert env.slow.calls == ["@slow"]  # type: ignore[attr-defined]
    adds = [r for r in env.changelog.list(limit=50) if r.action is T.ChangeAction.channel_add]
    assert len(adds) == 1


def test_a_request_that_joins_a_lookup_finishing_in_time_gets_the_result(
    env: BrowserEnv, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(LIB, "FOLLOW_DEADLINE_S", 3.0)
    results: list[dict[str, Any]] = []
    first = threading.Thread(target=lambda: results.append(_follow(env)))
    first.start()
    assert _wait_for(lambda: env.slow.calls == ["@slow"])  # type: ignore[attr-defined]
    second = threading.Thread(target=lambda: results.append(_follow(env)))
    second.start()
    time.sleep(0.1)
    env.slow.gate.set()  # type: ignore[attr-defined]
    first.join(5)
    second.join(5)
    assert len(results) == 2
    assert all(r["ok"] for r in results), results
    assert {r["data"]["channel"]["id"] for r in results} == {UC_NEW}
    assert env.slow.calls == ["@slow"]  # type: ignore[attr-defined]


def test_another_channel_is_not_held_by_a_running_lookup(env: BrowserEnv) -> None:
    assert _follow(env)["error"]["code"] == "timeout"
    other = _follow(env, "@other")
    assert other["error"]["code"] == "timeout"
    assert env.slow.calls == ["@slow", "@other"]  # type: ignore[attr-defined]
