"""``tests/_timing``: the strict budget on an idle machine, more room under load (the contention
measured around the sample and the load average), inside a container (whose load average is the
VM's, not the host's) and when asked for; a single sample gets new tries of the measure, a series
is judged by its 90th percentile, not by its maximum."""

from __future__ import annotations

from collections.abc import Iterator
from typing import Any

import _timing
import pytest


@pytest.fixture
def idle(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(_timing.os, "getloadavg", lambda: (0.0, 0.0, 0.0))
    monkeypatch.delenv(_timing.FACTOR_ENV, raising=False)
    monkeypatch.setattr(_timing, "_in_container", lambda: False)
    monkeypatch.setattr(_timing, "_probe_once", lambda: (0.002, 0.002))  # got the CPU all along


def _probes(monkeypatch: pytest.MonkeyPatch, *pairs: tuple[float, float]) -> None:
    it: Iterator[tuple[float, float]] = iter(pairs)
    monkeypatch.setattr(_timing, "_probe_once", lambda: next(it))


def test_idle_machine_gets_the_strict_budget(idle: None) -> None:
    assert _timing.contention_factor() == pytest.approx(1.0)
    assert _timing.fast_budget() == pytest.approx(_timing.STRICT_S)
    _, _, budget = _timing.timed(lambda: None)
    assert budget == pytest.approx(_timing.STRICT_S)


def test_load_grows_the_budget_up_to_the_cap(idle: None, monkeypatch: pytest.MonkeyPatch) -> None:
    cpus = _timing.os.cpu_count() or 1
    monkeypatch.setattr(_timing.os, "getloadavg", lambda: (cpus * 3.0, 0.0, 0.0))
    assert _timing.fast_budget() == pytest.approx(_timing.STRICT_S * 3)
    monkeypatch.setattr(_timing.os, "getloadavg", lambda: (cpus * 100.0, 0.0, 0.0))
    assert _timing.fast_budget() == pytest.approx(_timing.STRICT_S * _timing.MAX_FACTOR)


def test_contention_measured_now_grows_the_budget(
    idle: None, monkeypatch: pytest.MonkeyPatch
) -> None:
    """A burst the 1-minute load average has not caught up with yet: the reference work took 3×
    the CPU time it got → 3× the budget, with the load average still at zero."""
    monkeypatch.setattr(_timing, "_probe_once", lambda: (0.006, 0.002))
    assert _timing.contention_factor() == pytest.approx(3.0)
    assert _timing.fast_budget() == pytest.approx(_timing.STRICT_S * 3)
    monkeypatch.setattr(_timing, "_probe_once", lambda: (1.0, 0.002))
    assert _timing.fast_budget() == pytest.approx(_timing.STRICT_S * _timing.MAX_FACTOR)
    assert _timing.fast_budget(measured=2.0) == pytest.approx(_timing.STRICT_S * 2)


def test_contention_is_the_median_and_never_below_one(
    idle: None, monkeypatch: pytest.MonkeyPatch
) -> None:
    _probes(monkeypatch, (0.002, 0.002), (0.040, 0.002), (0.004, 0.002))
    assert _timing.contention_factor() == pytest.approx(2.0)  # one stolen run does not decide
    _probes(monkeypatch, (0.001, 0.002), (0.001, 0.002), (0.001, 0.0))
    assert _timing.contention_factor() == pytest.approx(1.0)


def test_timed_takes_the_contention_before_and_after(
    idle: None, monkeypatch: pytest.MonkeyPatch
) -> None:
    factors = iter([1.0, 4.0])
    monkeypatch.setattr(_timing, "contention_factor", lambda: next(factors))
    out, seconds, budget = _timing.timed(lambda a, b: a + b, 2, 3)
    assert out == 5 and 0 <= seconds < 1
    assert budget == pytest.approx(_timing.STRICT_S * 4)


def test_container_gets_a_floor(idle: None, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(_timing, "_in_container", lambda: True)
    assert _timing.fast_budget() == pytest.approx(_timing.STRICT_S * _timing.CONTAINER_FACTOR)


def test_factor_from_the_environment(idle: None, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv(_timing.FACTOR_ENV, "3")
    assert _timing.fast_budget() == pytest.approx(_timing.STRICT_S * 3)
    monkeypatch.setenv(_timing.FACTOR_ENV, "1000")
    assert _timing.fast_budget() == pytest.approx(_timing.STRICT_S * _timing.MAX_FACTOR)
    for bad in ("", "abc", "-2", "0.5", "nan"):
        monkeypatch.setenv(_timing.FACTOR_ENV, bad)
        assert _timing.fast_budget() == pytest.approx(_timing.STRICT_S), bad


def _scripted(monkeypatch: pytest.MonkeyPatch, *seconds: float) -> list[int]:
    """``timed`` returns these durations (with the strict budget); counts the calls."""
    calls: list[int] = []
    it = iter(seconds)

    def fake(fn: Any, *args: Any, base: float = _timing.STRICT_S) -> tuple[Any, float, float]:
        calls.append(1)
        return None, next(it), _timing.STRICT_S

    monkeypatch.setattr(_timing, "timed", fake)
    return calls


def test_assert_fast_measures_again_only_after_a_miss(
    idle: None, monkeypatch: pytest.MonkeyPatch
) -> None:
    calls = _scripted(monkeypatch, 0.010)
    _timing.assert_fast(lambda: None)
    assert len(calls) == 1
    calls = _scripted(monkeypatch, 0.400, 0.020)  # a burst hit the first sample
    _timing.assert_fast(lambda: None)
    assert len(calls) == 2
    calls = _scripted(monkeypatch)
    _timing.assert_fast(lambda: None, first=(0.010, _timing.STRICT_S))  # already measured
    assert calls == []


def test_assert_fast_fails_when_every_try_is_slow(
    idle: None, monkeypatch: pytest.MonkeyPatch
) -> None:
    calls = _scripted(monkeypatch, *([0.060] * _timing.FAST_TRIES))
    with pytest.raises(AssertionError, match="every try"):
        _timing.assert_fast(lambda: None, what="kick")
    assert len(calls) == _timing.FAST_TRIES
    _scripted(monkeypatch, 0.060, 0.060)
    with pytest.raises(AssertionError):
        _timing.assert_fast(lambda: None, first=(0.900, _timing.STRICT_S))
    _scripted(monkeypatch)
    _timing.assert_fast(lambda: None, first=(0.070, _timing.STRICT_S), extra=0.035)


def test_series_forgives_one_sample_in_ten(idle: None) -> None:
    ok, slow = (0.010, _timing.STRICT_S), (0.060, _timing.STRICT_S)
    _timing.assert_fast_samples([slow] * 4 + [ok] * 36, what="40 polls")
    with pytest.raises(AssertionError, match="5 of 40"):
        _timing.assert_fast_samples([slow] * 5 + [ok] * 35, what="40 polls")
    _timing.assert_fast_samples([slow] + [ok] * 4, what="5 polls")
    with pytest.raises(AssertionError):
        _timing.assert_fast_samples([slow] * 2 + [ok] * 3, what="5 polls")
    _timing.assert_fast_samples([(0.080, _timing.STRICT_S)] * 5, extra=0.035, what="held db")
    with pytest.raises(AssertionError):
        _timing.assert_fast_samples([], what="nothing")
