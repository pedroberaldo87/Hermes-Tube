"""Guard: no regular expression in ``plugin/`` backtracks badly on hostile text (plan A6).

Python's ``re`` holds the GIL while it matches, so one pattern that goes quadratic on a long
string a third party controls (a YouTube description, an extension payload, a REST field) stalls
the whole Hermes process. This guard keeps that class of defect from coming back anywhere in
``plugin/``:

- **What is checked.** Every module under ``plugin/`` is imported through the ``tube_pkg`` alias
  (as the plugin itself and ``tests/conftest.py`` do), and every compiled ``re.Pattern`` reachable
  at module level is collected: module globals, and patterns inside tuples, lists, sets and dict
  values held by globals. On top of that, an AST pass collects every ``re.<function>("literal",
  ...)`` call in every ``.py`` file of ``plugin/`` (patterns compiled inside functions, and the two
  files Hermes loads by path and that are not imported here: ``plugin/__init__.py`` and
  ``dashboard/plugin_api.py``, whose import swaps the ``tube_pkg`` generation).
- **How.** Each pattern runs ``search`` against 50 KB adversarial texts: a long digit run, a long
  word run, a long whitespace run, repeated ``a=`` tokens, alternating word/space with no
  terminator, and, for each literal piece of the pattern (and the fixed prefix it must start
  with), that piece repeated, and that piece followed by a long run of spaces, digits or letters.
- **Limit.** A single search may take at most ``LIMIT_S`` of CPU time, best of ``RUNS``. See the
  comment there for why that number is both generous and meaningful.
- **Exceptions.** ``ALLOWED`` maps a pattern to the reason it may be slow; a pattern goes there only
  when it is proven to run solely on text the plugin itself writes. It is empty, and should stay so.
  ``KNOWN_FINDINGS`` is not an exception list: it holds slow patterns found by this guard in files
  the unit that wrote it could not change, and a test fails as soon as one of them is fast again.

The timing helpers (``capped_seconds``, ``assert_fast_call``) are shared with the ReDoS
acceptance tests of plan A3, A4 and A5 (``test_youtube_redos``, ``test_routines_redos`` and
``test_cleanup_redos``).
"""

from __future__ import annotations

import ast
import importlib
import re
import signal
import time
from collections.abc import Callable, Iterator
from pathlib import Path
from typing import Any

import _timing
import pytest

ROOT = Path(__file__).resolve().parents[1]
PLUGIN_DIR = ROOT / "plugin"
PACKAGE = "tube_pkg"

SIZE = 50_000
"""Length of every adversarial text (50 KB)."""

LIMIT_S = 0.100
"""Most one ``search`` may take, in CPU seconds, best of ``RUNS``.

Generous: every linear pattern in ``plugin/`` scans 50 KB in a few ms (about 20 ms for the
slowest, the bounded ``_INJECTION`` gaps; ``test_guard_regex_reports_slowest`` prints the top
ones), so 100 ms leaves about 5x headroom. The time is the thread's CPU time, so other processes on
a loaded CI runner do not count, the best of 3 runs drops one-off stalls (a GC cycle, a cache
flush), and a miss is checked once more against ``_timing.fast_budget``, which grows with the load
measured right then (up to 8x). Meaningful: a pattern that backtracks quadratically does about
SIZE**2 / 2 = 1.25e9 steps on 50 KB, which no machine does in 100 ms, nor in 800 ms; the patterns
this guard was written for each took from 2 s to several minutes."""

RUNS = 3
"""Timed runs per (pattern, text); the fastest counts. A pattern under the limit on the first run
is not run again."""

ABORT_S = 2.0
"""CPU seconds after which a run is interrupted (``SIGVTALRM``; ``re`` checks for signals while it
matches), so a quadratic pattern fails the guard in seconds instead of hanging the suite. Already
twenty times ``LIMIT_S``: an interrupted run is a failure."""

ALLOWED: dict[str, str] = {}
"""``pattern source -> reason`` for patterns allowed to exceed the limit. Only for a pattern proven
to run solely on text the plugin itself writes (never on YouTube, extension, REST or model text).
Empty on purpose."""

KNOWN_FINDINGS: dict[str, str] = {}
"""``pattern source -> finding`` for slow patterns in files the R1RGX unit could not change: each
one is a finding for the coordinator, with a proposed fix in the unit report
(``docs/catalog/review-0.2.x/r1/R1RGX-REPORT.md``). Not an exception:
``test_exception_lists_are_justified_and_current`` fails as soon as one of them is fast, so the
entry goes away with the fix."""

SKIP_DIRS = frozenset({"__pycache__", "desktop", "data", "skills", "node_modules"})
"""Same folders ``_bootstrap`` leaves out of the code fingerprint: no plugin Python there."""

NOT_IMPORTED = frozenset({"__init__.py", "dashboard/plugin_api.py", "_bootstrap.py"})
"""Files covered by the AST pass only: ``__init__.py`` and ``plugin_api.py`` are loaded by path by
Hermes (importing ``plugin_api`` here would swap the ``tube_pkg`` generation under the other tests),
and ``_bootstrap.py`` is the alias itself."""

RE_FUNCTIONS = frozenset(
    {"compile", "search", "match", "fullmatch", "sub", "subn", "split", "findall", "finditer"}
)
FLAG_ARG = {"compile": 1, "search": 2, "match": 2, "fullmatch": 2, "findall": 2, "finditer": 2}
"""Position of ``flags`` in the ``re`` functions that take it positionally (``sub``/``subn``/
``split`` take it as a keyword in this code base)."""

MAX_SEEDS = 16
"""Literal pieces tried per pattern (the first ones in pattern order)."""


# =========================================================================== collecting patterns


def _plugin_files() -> list[Path]:
    out = []
    for path in sorted(PLUGIN_DIR.rglob("*.py")):
        rel = path.relative_to(PLUGIN_DIR)
        if any(part in SKIP_DIRS for part in rel.parts[:-1]):
            continue
        out.append(path)
    return out


def _module_name(path: Path) -> str | None:
    rel = path.relative_to(PLUGIN_DIR).as_posix()
    if rel in NOT_IMPORTED:
        return None
    parts = rel[: -len(".py")].split("/")
    if parts[-1] == "__init__":
        parts = parts[:-1]
    return ".".join([PACKAGE, *parts])


def _patterns_in(value: Any) -> Iterator[re.Pattern[str]]:
    if isinstance(value, re.Pattern):
        yield value
    elif isinstance(value, (tuple, list, set, frozenset)):
        for item in value:
            if isinstance(item, re.Pattern):
                yield item
    elif isinstance(value, dict):
        for item in value.values():
            if isinstance(item, re.Pattern):
                yield item


def _flags(node: ast.expr | None) -> int | None:
    """``re.I | re.M``-style flags → int; ``None`` when not a plain expression of ``re`` flags."""
    if node is None:
        return 0
    if isinstance(node, ast.Attribute) and isinstance(node.value, ast.Name):
        if node.value.id == "re" and isinstance(getattr(re, node.attr, None), int):
            return int(getattr(re, node.attr))
        return None
    if isinstance(node, ast.BinOp) and isinstance(node.op, ast.BitOr):
        left, right = _flags(node.left), _flags(node.right)
        return None if left is None or right is None else left | right
    if isinstance(node, ast.Constant) and isinstance(node.value, int):
        return node.value
    return None


def _literal(node: ast.expr) -> str | None:
    """A string literal, or a ``+`` of string literals (the pieces some patterns are built from)."""
    if isinstance(node, ast.Constant) and isinstance(node.value, str):
        return node.value
    if isinstance(node, ast.BinOp) and isinstance(node.op, ast.Add):
        left, right = _literal(node.left), _literal(node.right)
        return None if left is None or right is None else left + right
    return None


def _inline_patterns(path: Path) -> Iterator[tuple[str, int, int]]:
    """``(source, flags, line)`` of every ``re.<fn>("literal", ...)`` call in *path*."""
    tree = ast.parse(path.read_text(encoding="utf-8"), filename=str(path))
    for node in ast.walk(tree):
        if not (
            isinstance(node, ast.Call)
            and isinstance(node.func, ast.Attribute)
            and isinstance(node.func.value, ast.Name)
            and node.func.value.id == "re"
            and node.func.attr in RE_FUNCTIONS
            and node.args
        ):
            continue
        source = _literal(node.args[0])
        if source is None:
            continue
        flag_node: ast.expr | None = None
        pos = FLAG_ARG.get(node.func.attr)
        if pos is not None and len(node.args) > pos:
            flag_node = node.args[pos]
        for kw in node.keywords:
            if kw.arg == "flags":
                flag_node = kw.value
        flags = _flags(flag_node)
        yield source, 0 if flags is None else flags, node.lineno


def collect() -> dict[tuple[str, int], tuple[re.Pattern[str], str]]:
    """``(source, flags) -> (pattern, where)``; the first place a pattern is found names it."""
    found: dict[tuple[str, int], tuple[re.Pattern[str], str]] = {}

    def add(pattern: re.Pattern[str], where: str) -> None:
        if not isinstance(pattern.pattern, str):
            return
        key = (pattern.pattern, pattern.flags)
        found.setdefault(key, (pattern, where))

    for path in _plugin_files():
        name = _module_name(path)
        if name is None:
            continue
        module = importlib.import_module(name)
        for attr, value in sorted(vars(module).items()):
            for pattern in _patterns_in(value):
                add(pattern, f"{name}.{attr}")
    for path in _plugin_files():
        rel = path.relative_to(PLUGIN_DIR).as_posix()
        for source, flags, line in _inline_patterns(path):
            try:
                pattern = re.compile(source, flags)
            except re.error:
                continue
            add(pattern, f"plugin/{rel}:{line}")
    return found


# =========================================================================== adversarial texts


def _parser() -> Any:
    try:
        return importlib.import_module("re._parser")  # 3.11+
    except ImportError:  # pragma: no cover
        return importlib.import_module("sre_parse")


def _literal_runs(seq: Any, out: list[str]) -> None:
    """Every maximal run of literal characters, anywhere in the parsed pattern."""
    consts = _parser()
    LITERAL = consts.LITERAL
    run: list[str] = []
    for op, av in seq:
        if op is LITERAL:
            run.append(chr(av))
            continue
        if run:
            out.append("".join(run))
            run = []
        for sub in _children(op, av):
            _literal_runs(sub, out)
    if run:
        out.append("".join(run))


def _children(op: Any, av: Any) -> list[Any]:
    names = op.name
    if names == "BRANCH":
        return list(av[1])
    if names == "SUBPATTERN":
        return [av[-1]]
    if names in ("MAX_REPEAT", "MIN_REPEAT", "POSSESSIVE_REPEAT"):
        return [av[2]]
    if names == "ATOMIC_GROUP":
        return [av]
    if names in ("ASSERT", "ASSERT_NOT"):
        return [av[1]]
    if names == "GROUPREF_EXISTS":
        return [x for x in av[1:] if x is not None]
    return []


_CATEGORY_CHAR = {
    "CATEGORY_DIGIT": "1",
    "CATEGORY_NOT_DIGIT": "a",
    "CATEGORY_SPACE": " ",
    "CATEGORY_NOT_SPACE": "a",
    "CATEGORY_WORD": "a",
    "CATEGORY_NOT_WORD": " ",
}


def _one_char(op: Any, av: Any) -> str | None:
    """A character the single-character item matches (``None`` if not a single-character item)."""
    name = op.name
    if name == "LITERAL":
        return chr(av)
    if name == "ANY":
        return "a"
    if name == "IN":
        for item_op, item_av in av:
            item = item_op.name
            if item == "LITERAL":
                return chr(item_av)
            if item == "RANGE":
                return chr(item_av[0])
            if item == "CATEGORY":
                return _CATEGORY_CHAR.get(item_av.name)
        return None
    return None


def _prefix(seq: Any) -> str:
    """The fixed text every match must start with: literals and single characters (``\\d``,
    ``[ea]``, ``\\s+``) up to the first optional or variable item."""
    out: list[str] = []
    for op, av in seq:
        name = op.name
        if name == "AT":
            continue
        char = _one_char(op, av)
        if char is not None:
            out.append(char)
            continue
        if name in ("MAX_REPEAT", "MIN_REPEAT", "POSSESSIVE_REPEAT") and av[0] >= 1:
            items = list(av[2])
            if len(items) == 1:
                char = _one_char(*items[0])
                if char is not None:
                    out.append(char * min(av[0], 8))
                    break
        if name == "SUBPATTERN":
            out.append(_prefix(av[-1]))
        break
    return "".join(out)


def seeds(pattern: re.Pattern[str]) -> list[str]:
    """Literal pieces of *pattern*: its fixed prefix (one per top-level alternative) and every
    run of literal characters, in pattern order, without duplicates."""
    parsed = _parser().parse(pattern.pattern, pattern.flags)
    tops = list(parsed)
    prefixes: list[str] = []
    if len(tops) == 1 and tops[0][0].name == "BRANCH":
        prefixes = [_prefix(branch) for branch in tops[0][1][1]]
    else:
        prefixes = [_prefix(parsed)]
    runs: list[str] = []
    _literal_runs(parsed, runs)
    out: list[str] = []
    for piece in [*prefixes, *runs]:
        if piece and piece not in out:
            out.append(piece)
    return out[:MAX_SEEDS]


def _fill(unit: str) -> str:
    return (unit * (SIZE // len(unit) + 1))[:SIZE]


BASE_TEXTS = {
    "digit run": "1" * SIZE,
    "word run": "a" * SIZE,
    "whitespace run": " " * SIZE,
    "repeated 'a='": _fill("a="),
    "word/space, no terminator": _fill("ab "),
}


def texts_for(pattern: re.Pattern[str]) -> Iterator[tuple[str, str]]:
    yield from BASE_TEXTS.items()
    for seed in seeds(pattern):
        yield f"{seed!r} repeated", _fill(seed)
        yield f"{seed!r} + space, repeated", _fill(seed + " ")
        for name, run in (("spaces", " "), ("digits", "1"), ("letters", "a")):
            yield f"{seed!r} + {name}", seed + run * (SIZE - len(seed))


# =========================================================================== timing


class _Aborted(Exception):
    pass


def _on_alarm(signum: int, frame: Any) -> None:
    raise _Aborted


def capped_seconds(fn: Callable[..., Any], *args: Any) -> float:
    """CPU seconds this thread spent in one ``fn(*args)``; ``inf`` when interrupted after
    ``ABORT_S`` CPU seconds. CPU time, not wall time: on a loaded runner other processes stretch the
    wall clock but not the work ``re`` does (that is what a backtracking pattern multiplies).
    Without ``SIGVTALRM`` (Windows) the call runs to its end."""
    can_abort = hasattr(signal, "SIGVTALRM") and hasattr(signal, "setitimer")
    previous = signal.signal(signal.SIGVTALRM, _on_alarm) if can_abort else None
    try:
        if can_abort:
            signal.setitimer(signal.ITIMER_VIRTUAL, ABORT_S)
        t0 = time.thread_time()
        try:
            fn(*args)
        except _Aborted:
            return float("inf")
        return time.thread_time() - t0
    finally:
        if can_abort:
            signal.setitimer(signal.ITIMER_VIRTUAL, 0)
            signal.signal(signal.SIGVTALRM, previous)


def within(seconds: float, limit: float) -> bool:
    """*seconds* fits *limit*, grown with the load measured right now (``_timing.fast_budget``:
    at most ``MAX_FACTOR`` times, still far below what a backtracking pattern takes)."""
    if seconds <= limit:
        return True
    return seconds != float("inf") and seconds <= _timing.fast_budget(limit)


def best_seconds(fn: Callable[..., Any], *args: Any, limit: float = LIMIT_S) -> float:
    """Fastest of up to ``RUNS`` runs; stops at the first run within *limit* (or interrupted)."""
    best = capped_seconds(fn, *args)
    for _ in range(RUNS - 1):
        if within(best, limit) or best == float("inf"):
            break
        best = min(best, capped_seconds(fn, *args))
    return best


def assert_fast_call(fn: Callable[..., Any], *args: Any, limit: float, what: str) -> None:
    """Timing acceptance shared by the ReDoS tests (A3, A4, A5)."""
    seconds = best_seconds(fn, *args, limit=limit)
    assert within(seconds, limit), f"{what}: {_ms(seconds)}, limit {limit * 1000:.0f} ms"


Row = tuple[float, bool, str, str, str]
"""``(seconds, slow, where, pattern source, text name)`` for the slowest text of one pattern."""


def measure() -> list[Row]:
    rows: list[Row] = []
    for (source, _flags), (pattern, where) in collect().items():
        worst: Row = (0.0, False, where, source, "")
        for name, text in texts_for(pattern):
            seconds = best_seconds(pattern.search, text)
            slow = not within(seconds, LIMIT_S)
            if (slow, seconds) > (worst[1], worst[0]):
                worst = (seconds, slow, where, source, name)
            if seconds == float("inf"):
                break
        rows.append(worst)
    return sorted(rows, key=lambda row: (row[1], row[0]), reverse=True)


_ROWS: list[Row] = []


def _rows() -> list[Row]:
    if not _ROWS:
        _ROWS.extend(measure())
    return _ROWS


def _ms(seconds: float) -> str:
    if seconds == float("inf"):
        return f"> {ABORT_S * 1000:.0f} ms CPU (interrupted)"
    return f"{seconds * 1000:.1f} ms"


# =========================================================================== tests


def test_guard_collects_the_plugin_patterns() -> None:
    """The collector sees the patterns this guard was written for (a broken collector would make
    the guard pass on nothing)."""
    wheres = {row[2] for row in _rows()}
    for name in (
        "tube_pkg.core.youtube._AGO_EN_RE",
        "tube_pkg.core.youtube._AGO_PT_RE",
        "tube_pkg.routines.compose._INJECTION",
        "tube_pkg.core.cleanup._UNSAFE_TEXT",
    ):
        assert name in wheres, f"{name} not collected"
    assert len(_rows()) > 50


def test_no_plugin_regex_backtracks_on_hostile_text() -> None:
    slow = [
        f"{where}: {_ms(seconds)} on {text} — {source!r}"
        for seconds, is_slow, where, source, text in _rows()
        if is_slow and source not in ALLOWED and source not in KNOWN_FINDINGS
    ]
    assert not slow, (
        f"{len(slow)} pattern(s) took more than {LIMIT_S * 1000:.0f} ms on a 50 KB hostile text "
        "(bound the repetition and clip the text before matching):\n" + "\n".join(slow)
    )


def test_exception_lists_are_justified_and_current() -> None:
    """Every exception has a reason and still matches a pattern of ``plugin/``; a known finding
    that is fast now must leave ``KNOWN_FINDINGS`` (so the guard covers it again)."""
    by_source = {row[3]: row for row in _rows()}
    for listing in (ALLOWED, KNOWN_FINDINGS):
        for source, reason in listing.items():
            assert reason.strip(), f"{source!r}: the exception needs a reason"
            assert source in by_source, f"{source!r} is no longer in plugin/: drop the entry"
    for source in KNOWN_FINDINGS:
        assert by_source[source][1], f"{source!r} is fast now: drop it from KNOWN_FINDINGS"


def test_guard_regex_reports_slowest(capsys: pytest.CaptureFixture[str]) -> None:
    """Prints the five slowest patterns (``-s``), to keep the margin under ``LIMIT_S`` visible."""
    with capsys.disabled():
        print()
        for seconds, is_slow, where, _source, text in _rows()[:8]:
            mark = "SLOW" if is_slow else "ok"
            print(f"  {mark:>4} {_ms(seconds):>34}  {where}  ({text})")
