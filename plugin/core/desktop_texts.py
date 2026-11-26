"""Desktop interface texts, read from the copy shipped inside the plugin.

The Desktop plugin (``plugin.js``) does not carry its texts: it asks ``GET /texts?locale=…`` for the
language the app shows and registers the answer with ``ctx.i18n.register``. The texts live in small
files, one per namespace: ``plugin/locales/<locale>/<namespace>.json``, a byte-for-byte copy of
``desktop-src/locales`` (the source of truth) written by the Desktop build and compared by
``scripts/check`` and the tests.

Safety: the locale is matched against :data:`LOCALES` (a fixed list) and only the canonical folder
name from that list is joined to the path. Nothing from the request is ever used as a path, and only
``<lowercase-name>.json`` regular files directly inside that folder are read.
"""

from __future__ import annotations

import json
import re
from pathlib import Path
from typing import Any

PLUGIN_ROOT = Path(__file__).resolve().parents[1]
"""The plugin folder (``plugin/``)."""

LOCALES_DIR = PLUGIN_ROOT / "locales"
"""Where the copy of the Desktop texts lives."""

LOCALES: tuple[str, ...] = ("en", "pt-BR")
"""Known locales (folder names). Anything else is ``invalid``."""

_NAMESPACE_FILE = re.compile(r"^[a-z][a-z0-9-]{0,63}\.json$")

_BY_KEY: dict[str, str] = {loc.lower(): loc for loc in LOCALES}


def known_locale(value: object) -> str | None:
    """The canonical folder name for *value* (case-insensitive); ``None`` when it is unknown."""
    if not isinstance(value, str):
        return None
    return _BY_KEY.get(value.strip().lower())


def read_locale(locale: str, *, root: Path | None = None) -> dict[str, Any]:
    """Every namespace of *locale*: ``{namespace: messages}``, in name order.

    *locale* must already be one of :data:`LOCALES`. A namespace file that is not a JSON object
    raises ``ValueError`` (the route answers ``internal``; a half-read language is never served).
    """
    if locale not in LOCALES:
        raise ValueError(f"unknown locale: {locale!r}")
    folder = (root or LOCALES_DIR) / locale
    out: dict[str, Any] = {}
    if not folder.is_dir():
        raise FileNotFoundError(f"texts for {locale} missing")
    for path in sorted(folder.iterdir(), key=lambda p: p.name):
        if not _NAMESPACE_FILE.match(path.name) or not path.is_file() or path.is_symlink():
            continue
        data = json.loads(path.read_text(encoding="utf-8"))
        if not isinstance(data, dict):
            raise ValueError(f"{locale}/{path.name}: not a JSON object")
        out[path.name[: -len(".json")]] = data
    return out


def plugin_version(*, root: Path | None = None) -> str:
    """``version`` of ``plugin.yaml`` (empty string when it cannot be read)."""
    path = (root or PLUGIN_ROOT) / "plugin.yaml"
    try:
        from tube_pkg._yaml import safe_load  # the Hermes runtime has no PyYAML

        data = safe_load(path.read_text(encoding="utf-8")) or {}
    except Exception:  # noqa: BLE001 — unreadable manifest (I/O, parser, no parser): no version
        return ""
    version = data.get("version") if isinstance(data, dict) else None
    return str(version) if version is not None else ""


__all__ = ["LOCALES", "LOCALES_DIR", "known_locale", "plugin_version", "read_locale"]
