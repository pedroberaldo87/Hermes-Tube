"""A5 (U03-F1): ``cleanup.clean_text`` stays linear on hostile text.

``clean_text`` checks a free-text reason (the REST ``reason`` of an unsubscribe, the model's
``why``) before storing it. Before A5 its ``<\\s*/?\\s*[a-z!]`` branch ran on the whole raw value
and backtracked quadratically on ``<`` followed by spaces (32,000 characters: about 20 s).
"""

from __future__ import annotations

import importlib

import pytest
from test_guard_regex import assert_fast_call

cleanup = importlib.import_module("tube_pkg.core.cleanup")

HOSTILE = {
    "lt + spaces": "<" + " " * 32_000,
    "lt + spaces + slash + spaces": "<" + " " * 16_000 + "/" + " " * 16_000,
    "lt + spaces, repeated": ("<" + " " * 100) * 320,
    "ignor + spaces": "ignore" + " " * 32_000 + "x",
    "ignor repeated": "ignore " * (32_000 // 7),
    "long word": "ignor" + "a" * 32_000,
    "colons and spaces": ": " * 16_000,
}


@pytest.mark.parametrize("name", sorted(HOSTILE))
def test_clean_text_linear(name: str) -> None:
    """32,000 hostile characters in under 100 ms."""
    assert_fast_call(cleanup.clean_text, HOSTILE[name], limit=0.100, what=f"clean_text({name})")


def test_unsafe_regex_linear_without_the_clip() -> None:
    """The pattern itself, on the raw text (fix the class, not only the caller)."""
    assert_fast_call(
        cleanup._UNSAFE_TEXT.search, "<" + " " * 200_000, limit=0.100, what="_UNSAFE_TEXT"
    )


@pytest.mark.parametrize(
    "value",
    [
        "<script>",
        "<   script>",
        "< / b>",
        "<\t/\tb>",
        "a < b",
        "<!-- x -->",
        "[INST] x",
        "javascript:alert(1)",
        "::tube-video",
        "line 1\nline 2",
        "<|im_start|>",
    ],
)
def test_clean_text_still_refuses_markup(value: str) -> None:
    assert cleanup.clean_text(value) is None


def test_clean_text_still_cuts_and_keeps_plain_text() -> None:
    assert cleanup.clean_text("  No new video   in 90 days. ") == "No new video in 90 days."
    assert cleanup.clean_text("a <3 b") == "a <3 b"
    long = "word " * 10_000
    out = cleanup.clean_text(long)
    assert out is not None and len(out) <= cleanup.WHY_MAX
    assert out == " ".join(long.split())[: cleanup.WHY_MAX]


def test_clean_text_markup_past_what_is_kept_is_not_read() -> None:
    """Only the start of the value can be kept, so only the start is checked: markup far past
    ``limit`` (after the clip) no longer refuses the whole reason; the part kept is plain."""
    value = "Plain reason. " + "x " * (cleanup.WHY_MAX * 4) + "<script>"
    out = cleanup.clean_text(value)
    assert out is not None and out.startswith("Plain reason.")
    assert "<" not in out
