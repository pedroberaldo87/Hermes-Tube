"""Plugin ``Settings``: the flat keys of ``SETTINGS_DEFAULTS`` (``config_schema`` in
``plugin.yaml``), stored by Hermes in ``plugins.entries.<PLUGIN_ID>.settings`` of the profile's
``config.yaml``.

Contract: the plugin reads and writes its settings only through the public ``ctx.get_config`` /
``ctx.set_config`` (``hermes_cli/plugins_context.py``). ``set_config`` is core's single writer
(``save_plugin_setting``): it refuses managed installs and administrator-managed keys, takes the
cross-process lock and fails closed on a malformed file, so none of that is repeated here. The
plugin never calls ``hermes_cli.config`` for its settings.

Works in the three places where the plugin runs:

- **gateway** (``register(ctx)``, tools, RPC, ``/tube``): ``ctx`` is the one of this profile's
  ``register(ctx)``; the profile path is **resolved in** ``build()`` (inside the gateway
  ``os.environ["HERMES_HOME"]`` is the launch profile, and a new thread does not inherit the
  contextvar), so the object always targets that profile. Hermes resolves the profile of
  ``ctx.get_config``/``ctx.set_config`` from ``get_hermes_home()`` **at call time**, so they are
  used only while the calling profile is the stored one. A thread running under another profile
  reads the stored profile's own file (below) and is refused a write (``PermissionError``): the
  plugin never sets core's ``HERMES_HOME`` override to force it;
- **plugin host** (``plugin_api``, no ``ctx``) and **routine scripts** (sanitized environment,
  maybe without an importable Hermes): pass ``home=<profile>`` (``routines/_header.resolve``);
  the plugin's own subtree is read from ``<home>/config.yaml`` with the plugin's ``_yaml``,
  read-only. No writes there.

Read on every use (the Desktop form writes without reloading the plugin). Invalid value in the
file → default (with a log); ``set`` validates and writes through ``ctx.set_config``.

Without a profile (tests, a detached database, outside Hermes): only defaults + values stored in
memory by ``set`` (also handed to ``ctx.set_config`` when there is one). No network and no
threads.
"""

from __future__ import annotations

import dataclasses
import logging
import os
import threading
from collections.abc import Mapping
from pathlib import Path
from typing import Any

from tube_pkg._id import PLUGIN_ID
from tube_pkg.core.types import (
    SETTINGS_DEFAULTS,
    Clock,
    Settings,
    SettingsSnapshot,
    ValidationError,
)

logger = logging.getLogger(__name__)

CHOICES: dict[str, tuple[str, ...]] = {"language": ("auto", "en", "pt-BR")}
"""Accepted values per text key with choices (same as ``config_schema``)."""

MIN_INT: dict[str, int] = {"rss_interval_min": 5, "ex_retention_days": 1, "theme_refresh_days": 1}
"""Minimum accepted per integer key (below it the value is invalid → default)."""

_RESOLVE: Any = object()


class _Invalid(Exception):
    pass


def _coerce(key: str, value: Any) -> Any:
    """Convert *value* to the type of *key*'s default; ``_Invalid`` if it cannot."""
    default = SETTINGS_DEFAULTS[key]
    if isinstance(default, bool):
        if isinstance(value, bool):
            return value
        if isinstance(value, str) and value.strip().lower() in ("true", "1", "yes", "on"):
            return True
        if isinstance(value, str) and value.strip().lower() in ("false", "0", "no", "off"):
            return False
        if isinstance(value, int) and value in (0, 1):
            return bool(value)
        raise _Invalid
    if isinstance(default, int):
        if isinstance(value, bool):
            raise _Invalid
        if isinstance(value, int):
            out = value
        elif isinstance(value, float) and value.is_integer():
            out = int(value)  # the Desktop form stores numbers as float
        elif isinstance(value, str) and value.strip().lstrip("-").isdigit():
            out = int(value.strip())
        else:
            raise _Invalid
        if out < MIN_INT.get(key, 0):
            raise _Invalid
        return out
    if not isinstance(value, str) or not value.strip():
        raise _Invalid
    value = value.strip()
    choices = CHOICES.get(key)
    if choices is not None and value not in choices:
        raise _Invalid
    return value


def calling_home() -> Path | None:
    """The profile Hermes resolves for a call made now (``get_hermes_home()``: contextvar, then
    env), or ``None`` outside Hermes. Only read here: the plugin never sets it."""
    try:
        from hermes_constants import get_hermes_home
    except ImportError:
        return None
    try:
        return Path(get_hermes_home())
    except Exception:  # noqa: BLE001
        return None


def same_profile(a: str | os.PathLike[str] | None, b: str | os.PathLike[str] | None) -> bool:
    """Do *a* and *b* name the same profile folder (``None`` never matches)?"""
    if a is None or b is None:
        return False
    return os.path.realpath(os.fspath(a)) == os.path.realpath(os.fspath(b))


def _settings_entry(config: Any) -> Mapping[str, Any]:
    node: Any = config
    for part in ("plugins", "entries", PLUGIN_ID, "settings"):
        if not isinstance(node, Mapping):
            return {}
        node = node.get(part)
    return node if isinstance(node, Mapping) else {}


class PluginSettings:
    """``Settings`` implementation (see the module docstring)."""

    def __init__(self, *, home: Path | None, ctx: Any = None) -> None:
        self._home = home
        self._ctx = ctx
        self._memory: dict[str, Any] = {}
        self._lock = threading.Lock()
        self._yaml_cache: tuple[tuple[int, int], Mapping[str, Any]] | None = None

    @property
    def home(self) -> Path | None:
        """Hermes profile the configuration is read from (``None`` = defaults only)."""
        return self._home

    def _ctx_targets_home(self) -> bool:
        """``ctx.get_config``/``set_config`` would hit the stored profile right now."""
        return self._ctx is not None and same_profile(calling_home(), self._home)

    # ------------------------------------------------------------------ reading

    def _raw(self) -> Mapping[str, Any]:
        if self._home is None:
            return {}
        if not self._ctx_targets_home() or not callable(getattr(self._ctx, "get_config", None)):
            return self._raw_yaml()  # no ctx, or a thread under another profile
        try:
            return self._raw_ctx()
        except Exception:  # noqa: BLE001 — an unreadable config does not bring the plugin down
            logger.warning(
                "%s: unreadable plugin settings; using defaults", PLUGIN_ID, exc_info=True
            )
            return {}

    def _raw_ctx(self) -> Mapping[str, Any]:
        """The plugin's settings through the public ``ctx.get_config`` (one key at a time).

        No default is passed, and ``None`` means unset. Under ``plugins.isolation: host`` the call
        is an RPC: a sentinel ``object()`` default would cross the wire as an opaque placeholder
        and come back as a different object, so every unset key would look set and invalid
        (V01-F2)."""
        assert self._ctx is not None
        out: dict[str, Any] = {}
        for key in SETTINGS_DEFAULTS:
            value = self._ctx.get_config(key)
            if value is not None:
                out[key] = value
        return out

    def _raw_yaml(self) -> Mapping[str, Any]:
        assert self._home is not None
        path = self._home / "config.yaml"
        try:
            st = path.stat()
        except OSError:
            return {}
        sig = (st.st_mtime_ns, st.st_size)
        cached = self._yaml_cache
        if cached is not None and cached[0] == sig:
            return cached[1]
        try:
            from tube_pkg._yaml import safe_load  # the Hermes runtime has no PyYAML

            data = safe_load(path.read_text(encoding="utf-8")) or {}
        except Exception:  # noqa: BLE001
            logger.warning("%s: could not read %s; using defaults", PLUGIN_ID, path, exc_info=True)
            return {}
        entry = dict(_settings_entry(data))
        self._yaml_cache = (sig, entry)
        return entry

    def _values(self) -> dict[str, Any]:
        raw = self._raw()
        out = dict(SETTINGS_DEFAULTS)
        for key in SETTINGS_DEFAULTS:
            if key in self._memory:
                out[key] = self._memory[key]
                continue
            if key not in raw or raw[key] is None:
                continue
            try:
                out[key] = _coerce(key, raw[key])
            except _Invalid:
                logger.warning("%s: invalid value %s=%r; using default", PLUGIN_ID, key, raw[key])
        return out

    def get(self, key: str, default: Any = None) -> Any:
        if key not in SETTINGS_DEFAULTS:
            return default
        return self._values()[key]

    def snapshot(self) -> SettingsSnapshot:
        return SettingsSnapshot(**self._values())

    # ------------------------------------------------------------------ writing

    def set(self, key: str, value: Any) -> None:
        if key not in SETTINGS_DEFAULTS:
            raise ValidationError(f"unknown setting key: {key}", field=key)
        try:
            value = _coerce(key, value)
        except _Invalid:
            raise ValidationError(f"invalid value for {key}", field=key) from None
        with self._lock:
            if self._write(key, value):
                self._memory.pop(key, None)
            else:
                self._memory[key] = value

    def _write(self, key: str, value: Any) -> bool:
        """Write through ``ctx.set_config``; ``False`` = nothing persistent here (kept in memory).

        Core's writer raises ``PermissionError`` on a managed install or an
        administrator-managed key: that reaches the caller unchanged. A call under another
        profile is refused the same way, before anything is written."""
        set_config = getattr(self._ctx, "set_config", None) if self._ctx is not None else None
        if not callable(set_config):
            return False
        if self._home is None:
            set_config(key, value)
            return False
        if not self._ctx_targets_home():
            raise PermissionError(
                f"{PLUGIN_ID}: this call runs under another Hermes profile; the settings of "
                f"{self._home} are written only from that profile's own requests"
            )
        set_config(key, value)
        self._yaml_cache = None
        return True


def resolve_home() -> Path | None:
    """The active Hermes profile **now** (contextvar → env), or ``None`` when detached/outside
    Hermes. Detached (``adapters/storage.detach``, set in code by tests and dev tools, never from
    the environment: R3DATA, plan B4) = no profile: a real one is never touched."""
    from tube_pkg.adapters.storage import detached_db_path

    if detached_db_path() is not None:
        return None
    try:
        from hermes_constants import get_hermes_home
    except ImportError:
        env = os.environ.get("HERMES_HOME", "").strip()
        return Path(env) if env else None
    try:
        return Path(get_hermes_home())
    except Exception:  # noqa: BLE001
        return None


def build(
    *,
    ctx: Any = None,
    clock: Clock | None = None,
    home: str | os.PathLike[str] | None = _RESOLVE,
) -> Settings:
    """The profile's ``Settings``. *home* missing → ``resolve_home()`` now (call it in the
    request/handler context, before starting a thread); ``home=None`` → defaults only (and
    ``ctx``)."""
    del clock
    if home is _RESOLVE:
        resolved = resolve_home()
    else:
        resolved = Path(home) if home is not None else None
    return PluginSettings(home=resolved, ctx=ctx)


def snapshot_dict(settings: Settings) -> dict[str, Any]:
    """``SettingsSnapshot`` as a ``dict`` (useful for routes and diagnostics)."""
    return dataclasses.asdict(settings.snapshot())


__all__ = [
    "CHOICES",
    "MIN_INT",
    "PluginSettings",
    "build",
    "calling_home",
    "resolve_home",
    "same_profile",
    "snapshot_dict",
]
