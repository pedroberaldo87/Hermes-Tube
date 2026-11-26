"""REST routes of ``plugin/api/prefs.py``.

Desktop side of the browser preferences (``BrowserPrefsService``, ``core/prefs.py``): the
"In the browser" section of the connection dialog reads and writes them here; the extension
reads and writes the same record through ``/ext/prefs``.

Plain ``def`` routes (< 2 s, no AI, no events, no network). The service is built on the active
profile's database at the time of use (never cached), so a change made by the browser shows up on
the next read. A ``TubeError`` becomes the error envelope right in the handler.
"""

from __future__ import annotations

import functools
from collections.abc import Mapping
from typing import Any

from tube_pkg import wiring
from tube_pkg.api._common import Envelope, RestHandler, contract, error_envelope, ok
from tube_pkg.core import prefs as core_prefs
from tube_pkg.core import types as T


def service() -> T.BrowserPrefsService:
    """The preferences service on the active profile's database (built at the time of use)."""
    return core_prefs.build(db=wiring.get_db(), clock=wiring.get_clock())


def guard(fn: RestHandler) -> RestHandler:
    @functools.wraps(fn)
    def wrapper(body: Mapping[str, Any] | None, query: Mapping[str, str]) -> Envelope:
        try:
            return fn(body, query)
        except T.TubeError as exc:
            return error_envelope(exc)

    return wrapper


@contract.real
@guard
def get_browser_prefs(body: Mapping[str, Any] | None, query: Mapping[str, str]) -> Envelope:
    """GET /prefs/browser.

    Preferences of the HermesTube bar and home in the browser (shared with the extension)
    """
    return ok(service().get())


@contract.real
@guard
def patch_browser_prefs(body: Mapping[str, Any] | None, query: Mapping[str, str]) -> Envelope:
    """PATCH /prefs/browser.

    Change the browser preferences (only the keys sent)
    """
    if not isinstance(body, Mapping):
        raise T.ValidationError("body must be a JSON object")
    return ok(service().update(body))
