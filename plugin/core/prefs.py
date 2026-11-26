"""Browser preferences: ``BrowserPrefsService`` over ``meta`` (key ``META_BROWSER_PREFS``).

- reads the JSON record tolerantly: missing, unreadable, or a field with a wrong type or an
  unknown value → that field's default; unknown keys are ignored; never raises on stored data
  (a database error is not stored data: it goes up to the caller);
- writes partially (only the keys sent), validates every value (``ValidationError`` with
  ``details.field``, nothing written) and stamps ``updated_at`` with the server clock; the
  read-merge-write runs in one transaction, so two writers never lose each other's keys;
- is not history: no ``ChangeLog`` entry and no undo (same as the Desktop's own panel options);
- ``RESERVED_FIELDS`` (``home_enabled``, ``home_replaces_youtube``, for a home on youtube.com that
  is not part of this version, review B-12): a write may send them with a boolean (an extension
  already does), and they are ignored: never stored, always read as ``false``. A write that only
  sends them changes nothing, not even ``updated_at``. A wrong type is still ``invalid``.

Built on the ``Db`` at the time of use, like the local playlists (``core/playlists.py``): the
Desktop routes (``plugin/api/prefs.py``), the extension routes (``plugin/ext/library.py``) and
``GET /ext/state`` (``plugin/ext/state.py``) call ``build(db=..., clock=...)``. No network, no
thread.
"""

from __future__ import annotations

import dataclasses
import json
import logging
from collections.abc import Mapping
from typing import Any

from tube_pkg.core import types as T

log = logging.getLogger(__name__)

PREFS_FIELDS: tuple[str, ...] = ("bar_position", "only_favorites")
"""Keys a ``PATCH`` may change (``updated_at`` belongs to the server)."""

RESERVED_FIELDS: tuple[str, ...] = ("home_enabled", "home_replaces_youtube")
"""Keys a ``PATCH`` may send and that are ignored (module docstring)."""

_BOOL_FIELDS = frozenset(PREFS_FIELDS) - {"bar_position"}


def _bar_position(value: Any) -> T.BarPosition | None:
    if not isinstance(value, str):
        return None
    try:
        return T.BarPosition(value)
    except ValueError:
        return None


def parse_record(raw: Any) -> T.BrowserPrefs:
    """``BrowserPrefs`` from the stored text; anything unusable falls back field by field."""
    defaults = T.BrowserPrefs()
    if not isinstance(raw, str) or not raw.strip():
        return defaults
    try:
        data = json.loads(raw)
    except ValueError:
        log.warning("browser preferences: unreadable record, using the defaults")
        return defaults
    if not isinstance(data, Mapping):
        return defaults
    values: dict[str, Any] = {}
    position = _bar_position(data.get("bar_position"))
    if position is not None:
        values["bar_position"] = position
    for key in _BOOL_FIELDS:
        if isinstance(data.get(key), bool):
            values[key] = data[key]
    stamp = data.get("updated_at")
    if isinstance(stamp, int) and not isinstance(stamp, bool) and stamp >= 0:
        values["updated_at"] = stamp
    return dataclasses.replace(defaults, **values)


def clean_patch(patch: Any) -> dict[str, Any]:
    """The validated values of a partial write (``ValidationError`` names the first bad field)."""
    if not isinstance(patch, Mapping):
        raise T.ValidationError("preferences: expected an object")
    if not patch:
        raise T.ValidationError("preferences: send at least one field")
    values: dict[str, Any] = {}
    for key, value in patch.items():
        if key == "bar_position":
            position = _bar_position(value)
            if position is None:
                allowed = ", ".join(p.value for p in T.BarPosition)
                raise T.ValidationError(f"bar_position: one of {allowed}", field=key)
            values[key] = position
        elif key in _BOOL_FIELDS:
            if not isinstance(value, bool):
                raise T.ValidationError(f"{key}: true or false", field=key)
            values[key] = value
        elif key in RESERVED_FIELDS:
            if not isinstance(value, bool):
                raise T.ValidationError(f"{key}: true or false", field=key)
            # reserved (B-12): checked, then dropped
        elif key == "updated_at":
            raise T.ValidationError("updated_at is set by the server", field=key)
        else:
            raise T.ValidationError(f"{key}: unknown preference", field=str(key))
    return values


class BrowserPrefsService:
    """``T.BrowserPrefsService`` over one ``Db`` (see the module docstring)."""

    def __init__(self, *, db: T.Db, clock: T.Clock | None = None) -> None:
        self.db = db
        self.clock = clock or T.SystemClock()

    def _raw(self) -> Any:
        row = self.db.query_one("SELECT value FROM meta WHERE key = ?", (T.META_BROWSER_PREFS,))
        return None if row is None else row.get("value")

    def get(self) -> T.BrowserPrefs:
        return parse_record(self._raw())

    def update(self, patch: Mapping[str, Any]) -> T.BrowserPrefs:
        values = clean_patch(patch)
        with self.db.transaction():
            current = parse_record(self._raw())
            if not values:  # only reserved keys: nothing to write
                return current
            new = dataclasses.replace(current, **values, updated_at=int(self.clock.now()))
            self.db.execute(
                "INSERT INTO meta (key, value) VALUES (?, ?)"
                " ON CONFLICT(key) DO UPDATE SET value = excluded.value",
                (
                    T.META_BROWSER_PREFS,
                    json.dumps(T.to_jsonable(new), sort_keys=True, ensure_ascii=False),
                ),
            )
        return new


def build(*, db: T.Db, clock: T.Clock | None = None) -> T.BrowserPrefsService:
    """Only stores the dependencies (no network, no thread, no write)."""
    return BrowserPrefsService(db=db, clock=clock)


__all__ = [
    "PREFS_FIELDS",
    "RESERVED_FIELDS",
    "BrowserPrefsService",
    "build",
    "clean_patch",
    "parse_record",
]
