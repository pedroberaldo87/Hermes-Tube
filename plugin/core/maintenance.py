"""Daily maintenance (``Maintenance``, plan B5 / decision D4, review B-03).

Two ways in:

- ``run_cache`` (steps 2, 3 and 5: the cache) runs for every profile, at most once every 24 h,
  from ``Refresher.kick_if_due`` (``core/refresh``, meta ``maintenance_at``), with or without
  routines;
- ``run`` (all five steps) is run by the plugin's ``<plugin id>-maintenance`` cron job
  (``routines/maintenance.py`` → ``runner.run_maintenance``, 04:00, no AI), which ``/tube
  routines`` installs with the routines. Only that job moves ex-subscriptions to ignored after
  ``ex_retention_days`` and prunes the history.

Each step goes through the owner of its table and runs in its own transaction; a step that fails
is logged and the others still run:

1. ex-subscriptions whose ``unsubscribed_at`` is older than ``ex_retention_days`` become
   ``ignored`` (``ChannelService.set_relation``, ``actor=routine``): they leave the
   Ex-subscriptions list, as the setting says;
2. finished AI jobs (``done``/``error``) not updated for ``JOB_RETENTION_DAYS`` are deleted
   (``JobRunner.purge``); queued and running jobs are never touched;
3. delegated searches past their ``expires_at`` are deleted (``Searcher.purge_expired``);
4. history beyond ``changes.KEEP_DAYS`` days or ``changes.KEEP_ROWS`` rows is deleted, whole groups
   only (``changes.prune``);
5. stale topic previews without a tab are deleted (``Themes.expire``).

Idempotent: a second run on the same instant finds nothing to do. No network, no thread, no
``VACUUM`` and never a file replaced under the live database.
"""

from __future__ import annotations

import logging
import time
from collections.abc import Callable
from typing import TypeVar

from tube_pkg.core import changes as changes_mod
from tube_pkg.core import types as T

log = logging.getLogger(__name__)

DAY = 86_400
JOB_RETENTION_DAYS = 30
"""Finished jobs older than this go (their ``result`` holds whole previews)."""
RETENTION_REASON = "retention"

_R = TypeVar("_R")


class Maintenance:
    """See the module docstring."""

    def __init__(
        self,
        *,
        db: T.Db,
        settings: T.Settings,
        channels: T.ChannelService,
        themes: T.Themes,
        jobs: T.JobRunner,
        searcher: T.Searcher,
        clock: T.Clock | None = None,
    ) -> None:
        self.db = db
        self.settings = settings
        self.channels = channels
        self.themes = themes
        self.jobs = jobs
        self.searcher = searcher
        self.clock = clock

    def _now(self) -> int:
        return int(self.clock.now()) if self.clock is not None else int(time.time())

    def run(self, *, now: T.Timestamp | None = None) -> T.MaintenanceReport:
        when = self._now() if now is None else int(now)
        return T.MaintenanceReport(
            ex_to_ignored=tuple(self._step("ex retention", lambda: self._retire_ex(when), [])),
            jobs_purged=self._step(
                "job purge", lambda: self.jobs.purge(when - JOB_RETENTION_DAYS * DAY), 0
            ),
            search_jobs_purged=self._step(
                "search purge", lambda: self.searcher.purge_expired(when), 0
            ),
            changes_pruned=self._step(
                "history prune", lambda: changes_mod.prune(self.db, now=when), 0
            ),
            themes_expired=self._step("topic expiry", lambda: self.themes.expire(when), 0),
        )

    def run_cache(self, *, now: T.Timestamp | None = None) -> T.MaintenanceReport:
        """Only the cache: finished AI jobs, expired searches and stale topic previews (steps 2,
        3 and 5). History and ex-subscriptions are left to ``run``."""
        when = self._now() if now is None else int(now)
        return T.MaintenanceReport(
            jobs_purged=self._step(
                "job purge", lambda: self.jobs.purge(when - JOB_RETENTION_DAYS * DAY), 0
            ),
            search_jobs_purged=self._step(
                "search purge", lambda: self.searcher.purge_expired(when), 0
            ),
            themes_expired=self._step("topic expiry", lambda: self.themes.expire(when), 0),
        )

    @staticmethod
    def _step(name: str, fn: Callable[[], _R], fallback: _R) -> _R:
        try:
            return fn()
        except Exception:  # noqa: BLE001 - one failing step never stops the others
            log.exception("maintenance: %s failed", name)
            return fallback

    def _retention_days(self) -> int:
        try:
            days = int(self.settings.get("ex_retention_days"))
        except (TypeError, ValueError, KeyError):
            days = int(T.SETTINGS_DEFAULTS["ex_retention_days"])
        return max(days, 1)

    def _retire_ex(self, now: int) -> list[str]:
        cutoff = now - self._retention_days() * DAY
        moved: list[str] = []
        for ch in self.channels.list(T.ChannelFilter(relations=(T.Relation.ex,))):
            if ch.unsubscribed_at is None or ch.unsubscribed_at > cutoff:
                continue
            try:
                self.channels.set_relation(
                    ch.id, T.Relation.ignored, actor=T.Actor.routine, reason=RETENTION_REASON
                )
            except T.TubeError as exc:
                log.info("maintenance: %s stays ex (%s)", ch.id, exc)
                continue
            moved.append(ch.id)
        return moved


def build(
    *,
    db: T.Db,
    settings: T.Settings,
    channels: T.ChannelService,
    themes: T.Themes,
    jobs: T.JobRunner,
    searcher: T.Searcher,
    clock: T.Clock | None = None,
) -> T.Maintenance:
    """Only stores the dependencies (no network, no thread, no write)."""
    return Maintenance(
        db=db,
        settings=settings,
        channels=channels,
        themes=themes,
        jobs=jobs,
        searcher=searcher,
        clock=clock,
    )


__all__ = ["JOB_RETENTION_DAYS", "Maintenance", "build"]
