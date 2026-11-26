"""Bounded in-memory maps for long-lived processes (plan B5).

The gateway process lives for weeks, so a per-video map that only ever grows (one entry per
video whose duration or Short check failed) is a slow leak. ``RetryMap`` is a ``dict`` of
``key → retry deadline`` (``time.monotonic()`` seconds) with a ceiling:

- when an insert would pass ``cap``, entries whose deadline has passed are dropped first (they
  no longer hold anything back);
- if it is still full, the oldest inserted entries go (``dict`` keeps insertion order), so the
  newest failures always keep their back-off.

Reads behave like a plain ``dict`` (``get``, ``in``, iteration). Not thread-safe by itself: the
callers already serialise their writes. Standard library only.
"""

from __future__ import annotations

import time
from collections.abc import Callable

RETRY_MAP_CAP = 2000
"""Default ceiling of a ``RetryMap`` (a few hundred KB at most)."""


class RetryMap(dict[str, float]):
    """``dict`` of retry deadlines with at most ``cap`` entries (see the module docstring)."""

    def __init__(
        self, *, cap: int = RETRY_MAP_CAP, now: Callable[[], float] = time.monotonic
    ) -> None:
        super().__init__()
        if cap < 1:
            raise ValueError("cap must be at least 1")
        self.cap = cap
        self._now = now

    def __setitem__(self, key: str, value: float) -> None:
        if key in self:
            super().__delitem__(key)  # re-inserted keys count as the newest
        elif len(self) >= self.cap:
            self._make_room()
        super().__setitem__(key, value)

    def _make_room(self) -> None:
        now = self._now()
        for key in [k for k, deadline in self.items() if deadline <= now]:
            super().__delitem__(key)
        extra = len(self) - self.cap + 1
        if extra > 0:
            for key in list(self)[:extra]:
                super().__delitem__(key)


__all__ = ["RETRY_MAP_CAP", "RetryMap"]
