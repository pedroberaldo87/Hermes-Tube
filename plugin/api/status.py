"""REST routes of ``plugin/api/status.py``: ``GET /status`` and ``GET /texts`` (the Desktop
interface texts of one language, see ``get_texts``; the rest of this text is about ``/status``).

The Desktop polls every ≤ 5 s while the window is visible; the answer has to come out in
milliseconds even with an RSS cycle running and with SQLite busy in another process. That is why
the route does **no** database work on its own thread:

1. resolves the ``Refresher`` in the request context (the right profile);
2. fires three single tasks per profile (``api.refresh.run_once``, daemon threads with the copied
   context):

   - **extension server** — ``wiring.ensure_ext_server(role="host")`` (on demand, here and in
     ``pair.start``/``tube_status``; never in ``register()``). It may wait up to ~1.5 s for
     another owner's lock: that is why it stays off the answer path.
   - **read** — ``Refresher.kick_if_due()`` (non-blocking: only checks/takes the lock and starts
     the cycle thread), ``Refresher.channel_totals()`` (``channels_total`` and
     ``subscribed_total``, one query) and right after ``Refresher.status()``. If ``status()``
     fails, the cheap fields (``last_rss_at``, ``refresh_running``, RSS outage) are read one by
     one. ``Refresher.details_pending()`` → ``details_pending`` (videos still without a duration
     or type that the background lookup will request; absent when the lookup is turned off).
     ``ext_last_sync_at`` = instant of the last subscription read the extension delivered
     (``ext.sync.last_subscription_read`` on the Refresher's ``db``; ``null`` = never; absent when
     the Refresher has no ``db``). ``ext_pairing_seen_at`` = instant of the last pairing hello
     of the extension (its pairing screen opened while a code was active; ``ext._server``),
     same rules.
   - **settings** — the plugin option ``mascot_favorites`` (``Settings`` reads ``config.yaml``,
     so it stays off the answer path too).

3. waits for them at most ``STATUS_WAIT_S`` and builds the answer **field by field**: what
   arrived now, else the last known value for this profile, else the default
   (zero/``null``/``false``). A task that did not finish carries on alone and updates the cache
   for the next poll; a new poll does not pile up threads (it reuses the running task).

Never raises: any failure becomes a degraded field (``ok: true``).

``texts=<locale>`` (optional): the answer also carries ``texts``, the same ``DesktopTexts`` as
``GET /texts?locale=<locale>`` (see ``get_texts``). A Hermes left open while the plugin was updated
from its first version still holds that version's router, which mounted one route per entry of its
own table when Hermes started: ``GET /texts`` is a bare 404 there until Hermes restarts, while
``GET /status`` reaches the current code. An unknown locale is ``invalid`` (``details.field =
texts``) before anything else runs; a texts file that cannot be read is ``internal``, as in
``GET /texts``. Without ``texts`` the answer is exactly what it was before.

``rss_unreachable`` (only while it holds): this computer is set to send web requests another way,
so no RSS check can reach YouTube (``core/http.direct_requests_available``); the text says so.
Read on every call, never cached.

``desktop_build`` (when known): ``{version, build}`` of the Desktop half on disk
(``adapters/desktop_build.disk_build``). The screen compares it with its own build to tell that
the Desktop still runs an older copy of it.
"""

from __future__ import annotations

import logging
import threading
import time
from collections.abc import Callable, Mapping
from typing import Any

from tube_pkg import wiring
from tube_pkg.adapters import desktop_build
from tube_pkg.api._common import Envelope, contract, error_envelope, ok
from tube_pkg.api.refresh import profile_key, run_once
from tube_pkg.core import desktop_texts
from tube_pkg.core import http as core_http
from tube_pkg.core import types as T
from tube_pkg.ext._server import pairing_seen_at
from tube_pkg.ext.sync import last_subscription_read

log = logging.getLogger(__name__)

STATUS_WAIT_S = 0.035
"""Total budget the route waits for the tasks (the whole answer stays < 50 ms)."""

STATUS_COLD_WAIT_S = 1.0
"""First poll of the process (nothing known yet): wait this long for the read, so as not to answer
zero counts that the screen would show as "0 new"."""

TEXTS_PARAM = "texts"
"""``GET /status?texts=<locale>``: also answer the Desktop texts of that locale."""

ENSURE_ROLE = "host"
"""``GET /status`` is REST: it runs in the plugin host, like ``POST /pair/start``."""

DEFAULTS: dict[str, Any] = {
    "new_total": 0,
    "new_by_tab": [],
    "fav_new": [],
    "ext_endpoint_up": False,
    "last_rss_at": None,
    "refresh_running": False,
    "queue_pending": 0,
    "search_pending": 0,
    "devices_online": 0,
    "ext_port": None,
    "rss_down_since": None,
    "rss_fallback_channels": 0,
}
"""Value of each ``StatusResponse`` field when nothing is known yet (contract shape)."""

OPTIONAL_FIELDS: tuple[str, ...] = (
    "channels_total",
    "subscribed_total",
    "details_pending",
    "ext_last_sync_at",
    "ext_pairing_seen_at",
    "mascot_favorites",
)
"""Optional ``StatusResponse`` fields (``Refresher.channel_totals``,
``Refresher.details_pending``, the ``mascot_favorites`` option): only sent when known — "don't
know" never becomes 0 (Home would decide on the welcome screen from a false zero).
``ext_last_sync_at`` may be ``null`` (known: no read yet). Without ``mascot_favorites`` the screen
keeps the mascot on (its default)."""

_CACHE: dict[str, dict[str, Any]] = {}
_CACHE_MX = threading.Lock()


def reset() -> None:
    """Forget the last known values (tests)."""
    with _CACHE_MX:
        _CACHE.clear()


def _remember(key: str, fields: Mapping[str, Any]) -> None:
    with _CACHE_MX:
        _CACHE.setdefault(key, {}).update(fields)


def _known(key: str) -> dict[str, Any]:
    with _CACHE_MX:
        return dict(_CACHE.get(key, {}))


def _try(name: str, fn: Callable[[], Any]) -> tuple[bool, Any]:
    try:
        return True, fn()
    except Exception:  # noqa: BLE001 — degraded field, never 500
        log.exception("GET /status: %s failed", name)
        return False, None


def _read_fields(refresher: Any) -> dict[str, Any]:
    """Read task: kicks the overdue RSS and reads the ``StatusSnapshot`` (or the cheap fields,
    one by one, if the snapshot fails)."""
    _try("kick_if_due", refresher.kick_if_due)
    fields: dict[str, Any] = {}
    totals_fn = getattr(refresher, "channel_totals", None)
    if callable(totals_fn):
        good, totals = _try("channel_totals", totals_fn)
        if good and isinstance(totals, Mapping):
            fields.update(
                {k: int(totals[k]) for k in OPTIONAL_FIELDS if isinstance(totals.get(k), int)}
            )
    pending_fn = getattr(refresher, "details_pending", None)
    if callable(pending_fn):
        good, pending = _try("details_pending", pending_fn)
        if good and isinstance(pending, int) and not isinstance(pending, bool):
            fields["details_pending"] = max(pending, 0)
    db = getattr(refresher, "db", None)
    if db is not None:
        good, last_read = _try("ext_last_sync_at", lambda: last_subscription_read(db))
        if good:
            fields["ext_last_sync_at"] = last_read
        good, seen = _try("ext_pairing_seen_at", lambda: pairing_seen_at(db))
        if good:
            fields["ext_pairing_seen_at"] = seen
    good, snap = _try("status", refresher.status)
    if good and isinstance(snap, T.StatusSnapshot):
        fields.update(T.to_jsonable(snap))
        fields.pop("ext_port", None)  # the port comes from ensure
        return fields
    good, value = _try("last_rss_at", refresher.last_rss_at)
    if good:
        fields["last_rss_at"] = value
    good, value = _try("is_running", refresher.is_running)
    if good:
        fields["refresh_running"] = bool(value)
    outage_fn = getattr(refresher, "rss_outage", None)
    if callable(outage_fn):
        good, outage = _try("rss_outage", outage_fn)
        if good:
            outage = outage or {}
            fields["rss_down_since"] = outage.get("down_since")
            fields["rss_fallback_channels"] = int(outage.get("fallback_channels") or 0)
    return fields


def _settings_fields(settings: Any) -> dict[str, Any]:
    """Settings task: the plugin options the screen needs (``mascot_favorites``)."""
    good, value = _try("mascot_favorites", lambda: settings.get("mascot_favorites"))
    return {"mascot_favorites": value} if good and isinstance(value, bool) else {}


def _ensure_fields() -> dict[str, Any]:
    port = wiring.ensure_ext_server(role=ENSURE_ROLE)
    port = int(port) if port else None
    return {"ext_port": port, "ext_endpoint_up": port is not None}


@contract.real
def get_status(body: Mapping[str, Any] | None, query: Mapping[str, str]) -> Envelope:
    """GET /status.

    Counters for the chip, dashboard and mascot; starts the extension server and fires an
    overdue RSS (without waiting for the cycle; degrades field by field, never an error).
    With ``texts=<locale>`` the answer also carries the Desktop texts (``invalid`` locale only).
    """
    texts: dict[str, Any] | None = None
    if TEXTS_PARAM in query:
        locale = desktop_texts.known_locale(query.get(TEXTS_PARAM))
        if locale is None:
            return _unknown_locale(TEXTS_PARAM)
        texts = _texts_data(locale)
    key = profile_key()
    cold = "new_total" not in _known(key)
    deadline = time.monotonic() + STATUS_WAIT_S
    read_deadline = time.monotonic() + (STATUS_COLD_WAIT_S if cold else STATUS_WAIT_S)
    try:
        refresher = wiring.get_refresher()
    except Exception:  # noqa: BLE001
        log.exception("GET /status: Refresher unavailable")
        refresher = None
    try:
        settings = wiring.get_settings()
    except Exception:  # noqa: BLE001
        log.exception("GET /status: Settings unavailable")
        settings = None

    def ensure_task() -> dict[str, Any]:
        fields = _ensure_fields()
        _remember(key, fields)
        return fields

    ensure = run_once(("status-ensure", key), ensure_task, name="tube-status-ensure")
    read = None
    if refresher is not None:

        def read_task() -> dict[str, Any]:
            fields = _read_fields(refresher)
            _remember(key, fields)
            return fields

        read = run_once(("status-read", key, id(refresher)), read_task, name="tube-status-read")
    prefs = None
    if settings is not None:

        def prefs_task() -> dict[str, Any]:
            fields = _settings_fields(settings)
            _remember(key, fields)
            return fields

        prefs = run_once(
            ("status-settings", key, id(settings)), prefs_task, name="tube-status-settings"
        )

    if read is not None:
        read.wait(read_deadline - time.monotonic())
    if prefs is not None:
        prefs.wait(read_deadline - time.monotonic())
    ensure.wait(max(0.0, deadline - time.monotonic()))

    data = dict(DEFAULTS)
    data.update({k: v for k, v in _known(key).items() if k in DEFAULTS or k in OPTIONAL_FIELDS})
    if read is not None:
        data.update(read.result({}) or {})
    if prefs is not None:
        data.update(prefs.result({}) or {})
    ensure_now = ensure.result(None)
    if ensure_now is not None:
        data.update(ensure_now)
    elif ensure.done.is_set():  # ensure just broke: no port
        data.update({"ext_port": None, "ext_endpoint_up": False})
    if texts is not None:
        data["texts"] = texts
    build = desktop_build.disk_build()
    if build is not None:
        data["desktop_build"] = build
    if not core_http.direct_requests_available():  # read now, never cached (review B-10)
        data["rss_unreachable"] = core_http.UNREACHABLE_MESSAGE
    return ok(data)


def _unknown_locale(field: str) -> Envelope:
    return error_envelope(
        T.ValidationError(f"locale must be one of {', '.join(desktop_texts.LOCALES)}", field=field)
    )


def _texts_data(locale: str) -> dict[str, Any]:
    """``DesktopTexts`` of a known *locale*, read from disk now (an update serves its own texts).
    A file that cannot be read raises (the route answers ``internal``)."""
    return {
        "locale": locale,
        "version": desktop_texts.plugin_version(),
        "namespaces": desktop_texts.read_locale(locale),
    }


@contract.real
def get_texts(body: Mapping[str, Any] | None, query: Mapping[str, str]) -> Envelope:
    """``GET /texts?locale=…``: every namespace of the Desktop interface texts of one known
    locale (``core/desktop_texts.py``), with the plugin version. Another locale → ``invalid``; the
    locale is never used as a path. Read from disk on each call (an update serves its own texts)."""
    locale = desktop_texts.known_locale(query.get("locale"))
    if locale is None:
        return _unknown_locale("locale")
    return ok(_texts_data(locale))


__all__ = [
    "DEFAULTS",
    "ENSURE_ROLE",
    "OPTIONAL_FIELDS",
    "STATUS_COLD_WAIT_S",
    "STATUS_WAIT_S",
    "TEXTS_PARAM",
    "get_status",
    "get_texts",
    "reset",
]
