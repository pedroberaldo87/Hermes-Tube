"""Data REST routes: demo, MyTube import, JSON export/import.

Thin shell over ``wiring.get_data()`` (``DataOps``). No network: the demo comes from the committed
JSON, and an import carries the backup itself as ``{data}`` (the Desktop reads the file in the
page). The routes never take a file path, so they never open a file on the backend (plan B9):
a body with ``path`` is refused as ``invalid``.

Expected errors (``invalid``/``not_found``) and a dependency still stubbed (``NotImplementedError``
→ ``internal``) become envelopes right here — the route never raises.
"""

from __future__ import annotations

import functools
import logging
from collections.abc import Callable, Mapping
from typing import Any

from tube_pkg import wiring
from tube_pkg.api._common import Envelope, contract, error_envelope, ok
from tube_pkg.core import types as T

log = logging.getLogger(__name__)

RestFn = Callable[[Mapping[str, Any] | None, Mapping[str, str]], Envelope]


def _enveloped(fn: RestFn) -> RestFn:
    """Domain error or stubbed dependency → error envelope (never raises)."""

    @functools.wraps(fn)
    def wrapper(body: Mapping[str, Any] | None, query: Mapping[str, str]) -> Envelope:
        try:
            return fn(body, query)
        except (T.TubeError, NotImplementedError) as exc:
            return error_envelope(exc)

    return wrapper


def _import_payload(body: Mapping[str, Any] | None) -> Mapping[str, Any]:
    """``ImportBody``: exactly ``{"data": <object>}``. ``path`` is refused without touching
    the disk: a backend file path from the caller is not an import source (plan B9)."""
    if isinstance(body, Mapping) and "path" in body:
        raise T.ValidationError("path is not accepted: send the backup as data", field="path")
    if not isinstance(body, Mapping) or set(body) != {"data"}:
        raise T.ValidationError("send exactly one field: data", field="body")
    data = body["data"]
    if not isinstance(data, Mapping):
        raise T.ValidationError("data: expected an object", field="data")
    return data


def _kick_refresh() -> None:
    """Channels just arrived in bulk: fetch their videos now (non-blocking; if a cycle is running,
    the next ``kick_if_due`` picks up the new ones — ``COLD_RETRY_S``). Never breaks the route."""
    try:
        wiring.get_refresher().kick_if_due(force=True)
    except Exception:  # noqa: BLE001
        log.warning("kick_if_due after a bulk load failed", exc_info=True)


@contract.real
@_enveloped
def get_demo(body: Mapping[str, Any] | None, query: Mapping[str, str]) -> Envelope:
    """GET /demo — is the demo mode loaded?"""
    return ok({"loaded": bool(wiring.get_data().demo_loaded())})


@contract.real
@_enveloped
def post_demo_load(body: Mapping[str, Any] | None, query: Mapping[str, str]) -> Envelope:
    """POST /demo/load — ~40 public channels, 6 folders, ⭐ and a theme tab (idempotent)."""
    ui_locale = (body or {}).get("ui_locale")
    out = wiring.get_data().load_demo(ui_locale=ui_locale if isinstance(ui_locale, str) else None)
    _kick_refresh()
    return ok(out)


@contract.real
@_enveloped
def post_demo_clear(body: Mapping[str, Any] | None, query: Mapping[str, str]) -> Envelope:
    """POST /demo/clear — removes only what belongs to the demo."""
    return ok(wiring.get_data().clear_demo())


@contract.real
@_enveloped
def post_import_mytube(body: Mapping[str, Any] | None, query: Mapping[str, str]) -> Envelope:
    """POST /import/mytube ``{data}`` — MyTube backup."""
    out = wiring.get_data().import_mytube(_import_payload(body))
    _kick_refresh()
    return ok(out)


@contract.real
@_enveloped
def get_export(body: Mapping[str, Any] | None, query: Mapping[str, str]) -> Envelope:
    """GET /export — JSON without queue, jobs, searches or devices."""
    return ok(wiring.get_data().export_json())


@contract.real
@_enveloped
def post_import(body: Mapping[str, Any] | None, query: Mapping[str, str]) -> Envelope:
    """POST /import ``{data}`` — merges with dedup; never creates a queue item."""
    return ok(wiring.get_data().import_json(_import_payload(body)))
