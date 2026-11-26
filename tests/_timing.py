"""Wall-clock budgets for the "answers without waiting" tests.

A timing test asks two different questions; the tests keep them apart:

- **Did the call wait for the work?** Proved by structure, not by the clock: the call comes back
  while the work it must not wait for is still parked (a gate the test holds, a lock another
  process holds) and the answer shows it (``refresh_running``, nothing fetched yet). Where only
  the clock can tell, the limit is a clear fraction of the blocking work the test controls.
- **Is the call fast?** A performance budget, measured with :func:`timed` and checked with
  :func:`assert_fast` (one sample: a miss measures the call again, not the whole test) or
  :func:`assert_fast_samples` (a series: the 90th percentile has to fit, not the maximum).

The budget is the strict one (50 ms) on an idle machine. It grows with the contention measured
right before and right after each sample (:func:`contention_factor`: the wall time a fixed piece
of CPU work took per unit of CPU time it actually got), with the 1-minute load average per core
(it lags behind a burst, so it is only one of the inputs), inside a container (whose load average
is the VM's, not the host's: there the budget starts at ``CONTAINER_FACTOR`` times the strict one)
and when asked for by hand (``TUBE_TIMING_FACTOR``, a number from 1 up). The growth is capped at
``MAX_FACTOR``, still far below what a blocking implementation would take.
"""

from __future__ import annotations

import math
import os
import statistics
import time
from collections.abc import Callable, Sequence
from pathlib import Path
from typing import Any

STRICT_S = 0.05
MAX_FACTOR = 8.0
CONTAINER_FACTOR = 2.0
FACTOR_ENV = "TUBE_TIMING_FACTOR"

PROBE_LOOPS = 50_000
"""Size of the reference work behind :func:`contention_factor` (about 2 ms of pure Python)."""

PROBE_RUNS = 3
"""Runs of the reference work per measure; the median counts."""

FAST_TRIES = 3
"""Samples :func:`assert_fast` takes at most (the first one included)."""

OUTLIERS_PER = 10
""":func:`assert_fast_samples` forgives one sample in this many, and at least one."""

Sample = tuple[float, float]
"""``(seconds, budget)``: a measured duration and the budget measured around it."""


def _in_container() -> bool:
    if Path("/.dockerenv").exists() or Path("/run/.containerenv").exists():
        return True
    try:
        cgroup = Path("/proc/1/cgroup").read_text(encoding="utf-8", errors="replace")
    except OSError:
        return False
    return any(word in cgroup for word in ("docker", "containerd", "kubepods", "libpod"))


def _env_factor() -> float:
    try:
        value = float(os.environ.get(FACTOR_ENV, "") or 1.0)
    except ValueError:
        return 1.0
    return value if math.isfinite(value) and value >= 1.0 else 1.0


def floor_factor() -> float:
    """The factor every budget starts from: ``TUBE_TIMING_FACTOR``, or ``CONTAINER_FACTOR`` inside
    a container, capped at ``MAX_FACTOR`` (contention and load can only raise it)."""
    return min(MAX_FACTOR, max(_env_factor(), CONTAINER_FACTOR if _in_container() else 1.0))


def factor_summary() -> str:
    """One line for the run's summary (``scripts/check``): the floor in force and the cap."""
    return f"timing factor {floor_factor():g} (max {MAX_FACTOR:g})"


def load_factor() -> float:
    """1-minute load average per core (1.0 where the platform has none)."""
    try:
        return os.getloadavg()[0] / (os.cpu_count() or 1)
    except (AttributeError, OSError):
        return 1.0


def _probe_once() -> tuple[float, float]:
    """``(wall, cpu)`` seconds of the reference work on this thread."""
    wall0 = time.perf_counter()
    cpu0 = time.thread_time()
    x = 0
    for i in range(PROBE_LOOPS):
        x ^= i * i
    return time.perf_counter() - wall0, time.thread_time() - cpu0


def contention_factor() -> float:
    """How starved this thread is right now (>= 1): wall time over CPU time of the reference
    work, median of ``PROBE_RUNS`` runs. On an idle machine the thread has the CPU the whole time
    (about 1.0); when the machine, or this process through the GIL, is oversubscribed, the same
    work takes longer than the CPU it got."""
    ratios = []
    for _ in range(PROBE_RUNS):
        wall, cpu = _probe_once()
        ratios.append(wall / cpu if cpu > 0 else 1.0)
    return max(1.0, statistics.median(ratios))


def fast_budget(base: float = STRICT_S, *, measured: float | None = None) -> float:
    """Seconds a non-blocking call may take right now.

    ``measured``: a :func:`contention_factor` the caller already took around its sample; without
    it the contention is measured here, right away."""
    contention = contention_factor() if measured is None else measured
    return base * min(MAX_FACTOR, max(floor_factor(), load_factor(), contention))


def timed(fn: Callable[..., Any], *args: Any, base: float = STRICT_S) -> tuple[Any, float, float]:
    """Run ``fn(*args)``; return ``(result, seconds, budget)``. The budget uses the larger of the
    contentions measured right before and right after the call."""
    before = contention_factor()
    t0 = time.perf_counter()
    out = fn(*args)
    seconds = time.perf_counter() - t0
    after = contention_factor()
    return out, seconds, fast_budget(base, measured=max(before, after))


def _fits(sample: Sample, extra: float) -> bool:
    seconds, budget = sample
    return seconds < extra + budget


def _ms(samples: Sequence[Sample], extra: float) -> str:
    return ", ".join(f"{s * 1000:.1f}/{(extra + b) * 1000:.1f} ms" for s, b in samples)


def assert_fast(
    fn: Callable[..., Any],
    *args: Any,
    first: Sample | None = None,
    extra: float = 0.0,
    tries: int = FAST_TRIES,
    what: str = "the call",
) -> None:
    """Performance budget of one call: passes as soon as a sample fits ``extra`` plus the budget
    measured around it. ``first``: a sample the test already took (it counts as the first try);
    otherwise ``fn(*args)`` is measured here. A miss measures the call again, up to ``tries``
    samples: a burst that stole the CPU from one sample does not fail the test, a call that is
    slow every time does. ``extra``: a wait the call does by design (a route's own deadline)."""
    samples: list[Sample] = [first] if first is not None else []
    while not any(_fits(s, extra) for s in samples) and len(samples) < tries:
        _, seconds, budget = timed(fn, *args)
        samples.append((seconds, budget))
    assert any(_fits(s, extra) for s in samples), (
        f"{what} missed its budget on every try (took/budget): {_ms(samples, extra)}"
    )


def assert_fast_samples(samples: Sequence[Sample], *, extra: float = 0.0, what: str) -> None:
    """Performance budget of a series: all samples but one in ``OUTLIERS_PER`` (at least one)
    fit ``extra`` plus their own budget — the 90th percentile, not the maximum."""
    assert samples, f"{what}: no samples"
    allowed = max(1, len(samples) // OUTLIERS_PER)
    over = [s for s in samples if not _fits(s, extra)]
    assert len(over) <= allowed, (
        f"{what}: {len(over)} of {len(samples)} samples over budget (allowed {allowed});"
        f" took/budget: {_ms(over, extra)}"
    )
