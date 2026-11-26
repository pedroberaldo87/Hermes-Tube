"""Parse integrity of YouTube pages (plan B7, U02-F2).

``extract_json_var`` only accepts ``ytInitialData``/``ytInitialPlayerResponse`` assigned inside a
``<script>`` element, so a channel or video name in ``<title>`` cannot stand in for the page data.
"""

from __future__ import annotations

import json
from pathlib import Path

import pytest

from tube_pkg.core import youtube as Y

CHANNEL = "UCsBjURrPoezykLs9EqgamOA"
VIDEO = "KfODG5REyss"


def _channel_data() -> dict:
    return {
        "metadata": {
            "channelMetadataRenderer": {
                "externalId": CHANNEL,
                "title": "Real channel",
                "channelUrl": f"https://www.youtube.com/channel/{CHANNEL}",
            }
        }
    }


def test_title_cannot_spoof_initial_data() -> None:
    real = _channel_data()
    html = (
        "<html><head><title>ytInitialData = {} - YouTube</title>"
        '<meta name="title" content="var ytInitialData = {}"></head><body>'
        f'<script nonce="x">var ytInitialData = {json.dumps(real)};</script></body></html>'
    )
    assert Y.extract_json_var(html, "ytInitialData") == real
    assert Y.parse_channel_page(html).id == CHANNEL


def test_title_cannot_spoof_player_response() -> None:
    real = {"videoDetails": {"videoId": VIDEO, "lengthSeconds": "754"}}
    html = (
        "<html><head><title>var ytInitialPlayerResponse = {} - YouTube</title></head><body>"
        f"<script>var ytInitialPlayerResponse = {json.dumps(real)};</script></body></html>"
    )
    assert Y.extract_json_var(html, "ytInitialPlayerResponse") == real


def test_assignment_outside_any_script_is_ignored() -> None:
    html = '<html><body><div>var ytInitialData = {"a": 1}</div></body></html>'
    assert Y.extract_json_var(html, "ytInitialData") is None


def test_window_form_inside_script_still_read() -> None:
    html = '<html><body><script>window["ytInitialData"] = {"b": 2};</script></body></html>'
    assert Y.extract_json_var(html, "ytInitialData") == {"b": 2}


# V01-F1: ``str.lower()`` is not length-preserving (``İ`` U+0130 becomes two code points), so
# offsets taken from the page must never be used on a Unicode-lowered copy of it.

_FIXTURE = Path(__file__).parent / "fixtures" / "youtube" / "channel" / "handle.Fireship.html"


def _with_dotted_i(page: str, count: int) -> str:
    return page.replace("<title>", "<title>" + "\u0130" * count, 1)


@pytest.mark.parametrize("count", [5, 10])
def test_dotted_capital_i_in_head_keeps_initial_data(count: int) -> None:
    page = _FIXTURE.read_text(encoding="utf-8")
    baseline = Y.extract_initial_data(page)
    assert isinstance(baseline, dict) and baseline
    assert Y.extract_initial_data(_with_dotted_i(page, count)) == baseline


@pytest.mark.parametrize("count", [5, 10])
def test_dotted_capital_i_cannot_promote_body_text(count: int) -> None:
    html = (
        "<html><head><script>var a = 1;</script>"
        f"<title>{chr(0x130) * count}</title></head><body>"
        "<div>var ytInitialData = {}</div>"
        '<script>var ytInitialData = {"real": 1};</script></body></html>'
    )
    assert Y.extract_json_var(html, "ytInitialData") == {"real": 1}
