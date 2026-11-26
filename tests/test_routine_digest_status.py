"""``folder-digest`` two-phase mark: how each ``last_status`` the cron records is read.

Rule (``compose.settle_pending``): ``ok`` confirms the pending mark; the failure states Hermes
records (``error``, ``delivery_failed``, ``cancelled``, ``blocked_config``) and a run never
recorded drop it, so the same videos are offered again; ``delivery_queued`` (the agent turn
ended well and the text sits in Hermes' delivery queue) and any status this code does not know
keep the old behaviour: confirmed.
"""

from __future__ import annotations

import time
from pathlib import Path

import pytest
from test_routine_covers import _home
from test_routine_hardening import _go, _jobs, _meta
from test_routines import _seed

from tube_pkg.routines import catalog, compose


@pytest.fixture(autouse=True)
def _offline(monkeypatch: pytest.MonkeyPatch) -> None:
    from tube_pkg.routines import cover, deliver

    monkeypatch.setenv(deliver.DISABLE_ENV, "1")
    monkeypatch.setenv(cover.DISABLE_ENV, "1")


def _second_run(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
    capsys: pytest.CaptureFixture[str],
    status: str | None,
) -> tuple[str, Path]:
    home = _home(tmp_path)
    _seed(home)
    _jobs(home, status=None, ran_at=None)
    assert _go(monkeypatch, capsys, home, "folder-digest")  # leaves a pending mark
    _jobs(home, status=status, ran_at=time.time() + 5)  # the agent turn ended after it
    return _go(monkeypatch, capsys, home, "folder-digest"), home


@pytest.mark.parametrize("status", ["success", "completed", "done", "ok_with_warnings", ""])
def test_unknown_status_confirms_the_digest(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str], status: str
) -> None:
    out, home = _second_run(tmp_path, monkeypatch, capsys, status)
    assert out == ""  # not repeated
    assert _meta(home, catalog.mark_key("folder-digest")) is not None


def test_queued_delivery_confirms_the_digest(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    """The queue delivers it later: offering the window again would send it twice."""
    out, home = _second_run(tmp_path, monkeypatch, capsys, "delivery_queued")
    assert out == ""
    assert _meta(home, catalog.mark_key("folder-digest")) is not None


@pytest.mark.parametrize(
    "status", ["error", "delivery_failed", "cancelled", "blocked_config", None]
)
def test_known_failure_offers_the_window_again(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
    capsys: pytest.CaptureFixture[str],
    status: str | None,
) -> None:
    out, home = _second_run(tmp_path, monkeypatch, capsys, status)
    assert "Fireship" in out
    assert _meta(home, catalog.mark_key("folder-digest")) is None


def test_the_rule_is_written_down() -> None:
    doc = " ".join((compose.settle_pending.__doc__ or "").split())
    for word in ("error", "delivery_failed", "cancelled", "blocked_config", "unknown"):
        assert word in doc, word
    assert set(compose.CRON_FAILED_STATUSES) == {
        "error",
        "delivery_failed",
        "cancelled",
        "blocked_config",
    }
