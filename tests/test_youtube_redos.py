"""A3 (U02-F1): the relative-age parser and the search payload parser stay linear on hostile text.

The extension posts a search payload (up to 4 MB) that a paired device controls; one long digit
run in one text field used to stall the plugin host for minutes (``_AGO_EN_RE`` backtracked
quadratically). The timing helpers are shared with the regex guard (``test_guard_regex``).
"""

from __future__ import annotations

import importlib
from typing import Any

import pytest
from test_guard_regex import assert_fast_call

Y = importlib.import_module("tube_pkg.core.youtube")

NOW = 1_800_000_000
DAY = 86_400
MILLION = 1_000_000
FOUR_MB = 4 * 1024 * 1024


@pytest.mark.parametrize(
    "text",
    [
        "1" * MILLION,
        "1" * MILLION + " days",
        "há " + "1" * MILLION,
        "1 " + "d" * MILLION,
        "1" + " " * MILLION + "x",
    ],
    ids=["digits", "digits-then-unit", "pt-digits", "long-unit", "spaces"],
)
def test_ago_parser_linear(text: str) -> None:
    """1,000,000 hostile characters in under 100 ms (it took minutes on 10,000 before A3)."""
    assert_fast_call(Y.parse_relative_time, text, NOW, limit=0.100, what="parse_relative_time")
    assert Y.parse_relative_time(text, NOW) is None


@pytest.mark.parametrize(
    "regex, text",
    [
        ("_AGO_EN_RE", "1" * MILLION),
        ("_AGO_EN_RE", "1" * MILLION + " a"),
        ("_AGO_PT_RE", "ha " + "1" * MILLION),
        ("_AGO_PT_RE", "ha 1 " * (MILLION // 5)),
    ],
)
def test_ago_regexes_linear(regex: str, text: str) -> None:
    """The patterns themselves, without the clip in ``parse_relative_time`` (fix the class)."""
    pattern = getattr(Y, regex)
    assert_fast_call(pattern.search, text, limit=0.100, what=f"{regex}.search")


@pytest.mark.parametrize(
    ("text", "ago"),
    [
        ("3 days ago", 3 * DAY),
        ("2y ago", 2 * 365 * DAY),
        ("Streamed  1 hour ago", 3600),
        ("123456 seconds ago", 123456),
        ("há 6 anos", 6 * 365 * DAY),
        ("há  2 dias", 2 * DAY),
        ("Transmitido há 10 minutos", 600),
        ("Title by Channel 1,234 views " + "x" * 150 + " 3 weeks ago 10 minutes", 21 * DAY),
    ],
)
def test_ago_parser_still_reads_real_ages(text: str, ago: int) -> None:
    assert Y.parse_relative_time(text, NOW) == NOW - ago


@pytest.mark.parametrize("text", ["1234567 days ago", "há 1234567 dias", "3 extraordinarily ago"])
def test_ago_parser_refuses_absurd_numbers_and_units(text: str) -> None:
    """More than six digits is not an age YouTube shows (it used to give an instant before 1970)."""
    assert Y.parse_relative_time(text, NOW) is None


def _lockup(part_text: Any, *, title: Any = "t") -> dict[str, Any]:
    part_channel = {"text": {"content": "Some Channel"}, "browseId": "UC" + "a" * 22}
    part_evil = {"text": {"content": part_text}}
    lockup = {
        "contentType": "LOCKUP_CONTENT_TYPE_VIDEO",
        "contentId": "abcdefghijk",
        "metadata": {
            "lockupMetadataViewModel": {
                "title": {"content": title},
                "metadata": {
                    "contentMetadataViewModel": {
                        "metadataRows": [{"metadataParts": [part_channel, part_evil]}]
                    }
                },
            }
        },
    }
    return {"contents": {"x": [{"lockupViewModel": lockup}]}}


def _video_renderer(field: str, value: str) -> dict[str, Any]:
    vr = {
        "videoId": "abcdefghijk",
        "title": {"runs": [{"text": "t"}]},
        "ownerText": {
            "runs": [
                {
                    "text": "Some Channel",
                    "navigationEndpoint": {"browseEndpoint": {"browseId": "UC" + "a" * 22}},
                }
            ]
        },
        field: {"simpleText": value},
    }
    return {"contents": {"x": [{"videoRenderer": vr}]}}


@pytest.mark.parametrize(
    "payload",
    [
        _lockup("1" * FOUR_MB),
        _lockup("1" * FOUR_MB + " views"),
        _lockup("3 days", title="1" * FOUR_MB),
        _video_renderer("publishedTimeText", "1" * FOUR_MB),
        _video_renderer("viewCountText", "1 " * (FOUR_MB // 2) + "x"),
        _video_renderer("lengthText", "1:" * (FOUR_MB // 2)),
        _video_renderer("descriptionSnippet", "<" + " " * FOUR_MB),
    ],
    ids=["lockup-part", "lockup-views", "lockup-title", "published", "views", "length", "desc"],
)
def test_search_payload_long_field(payload: dict[str, Any]) -> None:
    """``parse_search_payload`` with one 4 MB text field answers in under 500 ms."""
    assert_fast_call(
        lambda: Y.parse_search_payload(payload, now=NOW), limit=0.500, what="parse_search_payload"
    )
    hits = Y.parse_search_payload(payload, now=NOW)
    assert [h.video_id for h in hits] == ["abcdefghijk"]
    hit = hits[0]
    for text in (hit.title, hit.channel_title, hit.published_text, hit.description):
        assert text is None or len(text) <= Y.PAYLOAD_TEXT_MAX_CHARS


def test_search_payload_caps_text_without_touching_the_caller_data() -> None:
    payload = _lockup("3 days ago", title="T" * (Y.PAYLOAD_TEXT_MAX_CHARS + 10))
    before = repr(payload)
    hits = Y.parse_search_payload(payload, now=NOW)
    assert hits[0].title == "T" * Y.PAYLOAD_TEXT_MAX_CHARS
    assert hits[0].published_at == NOW - 3 * DAY
    assert repr(payload) == before, "the caller's payload must not be modified"
