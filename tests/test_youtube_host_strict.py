"""Strict YouTube host check and a truthful HTTP contract docstring (plan C2).

- The ``/shorts`` redirect check accepts only ``youtube.com`` and its subdomains:
  ``evilyoutube.com`` is not YouTube (U02-F8).
- The ``HttpClient`` contract docstring matches ``core/http.py``: no loopback allowance and 3
  attempts in total (U04-F4).
"""

from __future__ import annotations

import pytest
from fakes import FakeClock, FakeSettings

from tube_pkg.core import http as H
from tube_pkg.core import types as T
from tube_pkg.core import youtube as Y

VIDEO = "KfODG5REyss"


class _Redirect:
    def __init__(self, location: str) -> None:
        self.location = location

    def __call__(self, req: H.TransportRequest) -> T.HttpResponse:
        return T.HttpResponse(303, req.url, {"location": self.location}, b"")


def _client(location: str):
    st = FakeSettings()
    http = H.Client(settings=st, transport=_Redirect(location), sleep=lambda _s: None)
    return Y.build(http=http, settings=st, clock=FakeClock(1_794_225_600))


@pytest.mark.parametrize(
    "location",
    [
        f"https://www.youtube.com/watch?v={VIDEO}",
        f"https://youtube.com/watch?v={VIDEO}",
        f"https://m.youtube.com/watch?v={VIDEO}",
        f"/watch?v={VIDEO}",
    ],
)
def test_youtube_host_strict_accepts_youtube(location: str) -> None:
    assert _client(location).short_details(VIDEO) == (False, None)


@pytest.mark.parametrize(
    "location",
    [
        f"https://evilyoutube.com/watch?v={VIDEO}",
        f"https://youtube.com.evil.example/watch?v={VIDEO}",
        f"https://notyoutube.com/watch?v={VIDEO}",
    ],
)
def test_youtube_host_strict(location: str) -> None:
    with pytest.raises(T.YouTubeError, match="unexpected redirect"):
        _client(location).short_details(VIDEO)


def test_httpclient_doc_matches_policy() -> None:
    doc = T.HttpClient.__doc__ or ""
    assert "127.0.0.1" not in doc
    assert "hackertube" not in doc
    assert "3 retries" not in doc
    assert "3 attempts in total" in doc
