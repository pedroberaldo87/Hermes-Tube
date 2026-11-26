"""Fixed import alias: registers ``tube_pkg`` as a synthetic package pointing at ``plugin/``.

Callers: ``plugin/__init__.py``, ``dashboard/plugin_api.py`` (loaded by path, no package),
``tests/conftest.py`` and the routine scripts. After ``ensure()``, everything imports through
``tube_pkg.<subpackage>.<module>``.

Rules:

- the package is an empty shell (``ModuleSpec(name, None, is_package=True)``), like Hermes'
  ``register_synthetic_package``: ``plugin/__init__.py`` is **never** executed here;
- idempotent through its presence in ``sys.modules``: two copies of this file loaded by path
  return the same object and never replace it;
- standard library only; no network and no threads.

Reload. Hermes keeps the process hosting the plugin alive across ``disable``/``enable``, profile
restarts and ``hermes plugins update``: it only forgets ``hermes_plugins.<id>`` and loads
``plugin_api.py`` **once** per process. Since ``tube_pkg`` is our own alias, it would keep the old
code forever. That is why ``refresh()`` compares the fingerprint of the ``.py`` files in
``plugin/`` with the one of the package in use and, if it changed, retires the old generation
(``wiring.shutdown(all_profiles=True)``: extension server and databases closed), removes
``tube_pkg*`` from ``sys.modules`` and registers a new package; each profile's Hermes ``ctx``
survives the swap. Callers: ``plugin/__init__.py`` when executed and on every
tool/hook/command/RPC; ``plugin_api.py`` on every REST request (the check is limited to one every
``CHECK_EVERY_S``). A caller that arrives while another one is swapping waits for the swap and then
runs the new code (never the generation being retired); ``import_current`` imports under the swap
lock, so a caller already past its check cannot import into the gap (V01-F6). Retiring waits, with
a limit, for the old generation's background work to stop (``wiring.shutdown`` →
``core/background``). ``TUBE_NO_RELOAD=1`` turns it off (the tests set it).

Only a complete, stable tree is swapped in (R3SYS, plan B14, U06-F6, decision D5). A changed
fingerprint is read again after ``SETTLE_S``: if it moved, files are still being written and the
code in memory stays. Then every ``.py`` that is new or changed since the generation in use was
registered must compile; a half-written file keeps the code in memory, with one warning per
change. The version in ``plugin.yaml`` cannot prove the tree is whole on its own (an update may
write it before the code), so the same checks apply when it changed; the swap is logged with the
old and new version and the number of files that changed.
"""

from __future__ import annotations

import importlib
import importlib.machinery
import importlib.util
import logging
import os
import sys
import threading
import time
from pathlib import Path
from types import ModuleType

PACKAGE_NAME = "tube_pkg"
PLUGIN_DIR = Path(__file__).resolve().parent

ENV_NO_RELOAD = "TUBE_NO_RELOAD"
CHECK_EVERY_S = 2.0
"""Minimum interval between two checks of the code fingerprint (per process)."""
SETTLE_S = 0.2
"""Wait between the two fingerprint reads that must agree before a swap."""

_STATE_NAME = "_tube_pkg_state"
_SKIP_DIRS = frozenset({"__pycache__", "desktop", "data", "skills", "node_modules"})

logger = logging.getLogger(PACKAGE_NAME)

_LOCK = threading.Lock()


def _state() -> ModuleType:
    """Process state shared by every copy of this file loaded by path."""
    state = sys.modules.get(_STATE_NAME)
    if state is None:
        fresh = ModuleType(_STATE_NAME)
        fresh.lock = threading.RLock()  # type: ignore[attr-defined]
        state = sys.modules.setdefault(_STATE_NAME, fresh)
    return state


def _shared_lock() -> threading.RLock:
    """Single process lock, shared by every copy of this file loaded by path."""
    return _state().lock  # type: ignore[attr-defined,no-any-return]


def _check_lock() -> threading.Lock:
    """Held by the one caller that is checking a changed tree (settle pause, compile pass); shared
    by every copy of this file loaded by path. The swap itself runs under ``_shared_lock``."""
    state = _state()
    lock = getattr(state, "check_lock", None)
    if lock is None:
        with _shared_lock():
            lock = getattr(state, "check_lock", None)
            if lock is None:
                lock = state.check_lock = threading.Lock()  # type: ignore[attr-defined]
    return lock  # type: ignore[no-any-return]


def _swapping() -> bool:
    """Is a generation swap under way in this process (another caller holds the lock for it)?"""
    return bool(getattr(sys.modules.get(_STATE_NAME), "swapping", False))


def _sources() -> dict[str, tuple[int, int]]:
    """Every ``.py`` of the plugin (relative path → ``(size, mtime_ns)``); stat only."""
    out: dict[str, tuple[int, int]] = {}
    for root, dirs, files in os.walk(PLUGIN_DIR):
        dirs[:] = [d for d in dirs if d not in _SKIP_DIRS]
        for name in files:
            if not name.endswith(".py"):
                continue
            path = os.path.join(root, name)
            try:
                st = os.stat(path)
            except OSError:
                continue
            out[os.path.relpath(path, PLUGIN_DIR)] = (st.st_size, st.st_mtime_ns)
    return out


def fingerprint() -> tuple[int, int, int, int]:
    """Fingerprint of the code on disk: (number of ``.py``, newest ``mtime_ns``, total size, hash
    of every path with its size and ``mtime_ns``).

    Changes on any edit, rename, ``git pull`` or folder swap; does not read contents (~1 ms).
    """
    files = _sources()
    newest = max((m for _s, m in files.values()), default=0)
    size = sum(s for s, _m in files.values())
    return (len(files), newest, size, hash(tuple(sorted(files.items()))))


def _version() -> str:
    """``version:`` of ``plugin.yaml`` (``"?"`` when unreadable); standard library only."""
    try:
        text = (PLUGIN_DIR / "plugin.yaml").read_text(encoding="utf-8")
    except (OSError, ValueError):
        return "?"
    for line in text.splitlines():
        key, sep, value = line.partition(":")
        if sep and key.strip() == "version" and not line[:1].isspace():
            return value.split("#", 1)[0].strip().strip("'\"") or "?"
    return "?"


def broken_sources(known: dict[str, tuple[int, int]] | None) -> tuple[list[str], int]:
    """``(files that do not compile, files checked)``: every ``.py`` new or changed since
    *known* (all of them without it). Compiling reads the file; nothing is imported or run."""
    bad: list[str] = []
    checked = 0
    for rel, stamp in sorted(_sources().items()):
        if known is not None and known.get(rel) == stamp:
            continue
        checked += 1
        try:
            with open(PLUGIN_DIR / rel, "rb") as fh:
                compile(fh.read(), str(PLUGIN_DIR / rel), "exec", dont_inherit=True)
        except (SyntaxError, ValueError, OSError):
            bad.append(rel)
    return bad, checked


def owner_check_available() -> bool:
    """POSIX: file owner and mode bits are there to check. Native Windows has neither through the
    standard library (``st_uid`` is 0 and the mode only says read-only; who may write is in the
    file's ACL), so the check below cannot run there."""
    return sys.platform != "win32" and hasattr(os, "getuid")


def unsafe_sources() -> list[str]:
    """Plugin ``.py`` files and folders that a hot reload must not trust: not owned by this user, or
    writable by group/others (someone else could put code in the gateway).

    Where the owner cannot be checked (native Windows) the rule is not relaxed: the whole plugin
    folder counts as untrusted, so a hot reload never happens there and new code loads the normal
    way, when Hermes restarts."""
    if not owner_check_available():
        return [str(PLUGIN_DIR)]
    uid = os.getuid()
    bad: list[str] = []

    def check(path: str) -> None:
        try:
            st = os.stat(path)
        except OSError:
            return
        if st.st_uid != uid or st.st_mode & 0o022:
            bad.append(path)

    for root, dirs, files in os.walk(PLUGIN_DIR):
        dirs[:] = [d for d in dirs if d not in _SKIP_DIRS]
        check(root)
        for name in files:
            if name.endswith(".py"):
                check(os.path.join(root, name))
    return bad


def refusal_reason(unsafe: list[str]) -> str:
    """Log line for a refused hot reload."""
    if not owner_check_available():
        return (
            f"reload refused: this system cannot check who owns the plugin files in {PLUGIN_DIR};"
            " restart Hermes to load the new code"
        )
    return (
        f"reload refused: {len(unsafe)} plugin file(s)/folder(s) in {PLUGIN_DIR} are not yours or"
        f" are writable by group/others: {', '.join(unsafe[:5])}"
    )


def ensure() -> ModuleType:
    """Register (once) and return the synthetic ``tube_pkg`` package.

    If ``tube_pkg`` already exists in ``sys.modules`` (registered by this or another copy of
    ``_bootstrap``), return the existing object without changing it.
    """
    existing = sys.modules.get(PACKAGE_NAME)
    if existing is not None:
        return existing
    with _LOCK:
        existing = sys.modules.get(PACKAGE_NAME)
        if existing is not None:
            return existing
        spec = importlib.machinery.ModuleSpec(PACKAGE_NAME, None, is_package=True)
        spec.submodule_search_locations = [str(PLUGIN_DIR)]
        module = importlib.util.module_from_spec(spec)
        module.__file__ = None  # like a namespace package: there is no source file
        module.__tube_fp__ = fingerprint()  # type: ignore[attr-defined]
        module.__tube_files__ = _sources()  # type: ignore[attr-defined]
        module.__tube_version__ = _version()  # type: ignore[attr-defined]
        module.__tube_checked__ = time.monotonic()  # type: ignore[attr-defined]
        module.__tube_ctx__ = {}  # type: ignore[attr-defined]
        # setdefault: if another copy (with another lock) registered meanwhile, its one wins
        return sys.modules.setdefault(PACKAGE_NAME, module)


def _retire(pkg: ModuleType) -> dict[str, object]:
    """Retire the generation in use: stop what it started and remove it from ``sys.modules``.
    Return the Hermes ``ctx`` per profile (Hermes objects, not ours) for the next generation."""
    carried: dict[str, object] = dict(getattr(pkg, "__tube_ctx__", None) or {})
    wiring = sys.modules.get(PACKAGE_NAME + ".wiring")
    if wiring is not None:
        try:
            carried.update(dict(getattr(wiring, "_CTX", None) or {}))
        except Exception:  # noqa: BLE001
            logger.exception("reload: could not read the old generation's ctx")
        try:
            wiring.shutdown(all_profiles=True)
        except Exception:  # noqa: BLE001 — a broken old generation does not block the new one
            logger.exception("reload: shutdown of the old generation failed")
    prefix = PACKAGE_NAME + "."
    for name in [m for m in list(sys.modules) if m == PACKAGE_NAME or m.startswith(prefix)]:
        sys.modules.pop(name, None)
    return carried


def refresh(*, force: bool = False, settle: bool = True) -> bool:
    """Make sure the ``tube_pkg`` in use is the code on disk. Return ``True`` if it was swapped.

    Cheap when nothing changed (at most one check every ``CHECK_EVERY_S``; *force* checks right
    away). One caller at a time checks a changed tree (``_check_lock``): another caller that
    arrives meanwhile goes on with the code in memory, which is still the generation in use, and
    only waits if the swap itself is under way. ``settle=False`` (the ``pre_llm_call`` hook) never
    runs the settle pause or the compile pass: a changed tree is left to the next ordinary
    caller (V01-F6). Never raises.
    """
    try:
        pkg = sys.modules.get(PACKAGE_NAME)
        if pkg is None:
            with _shared_lock():  # an absent package may be a swap under way: wait for it
                ensure()
            return False
        if os.environ.get(ENV_NO_RELOAD, "").strip():
            return False
        last = getattr(pkg, "__tube_checked__", None)
        if (
            not force
            and last is not None
            and time.monotonic() - last < CHECK_EVERY_S
            and not _swapping()
        ):
            return False
        checker = _check_lock()
        if not checker.acquire(blocking=force):
            # another caller is checking the tree: the code in memory is still the generation in
            # use, unless the swap already started, which this waits for
            with _shared_lock():
                return False
        try:
            return _check_and_swap(settle)
        finally:
            checker.release()
    except Exception:  # noqa: BLE001
        logger.exception("reload: check failed; keeping the code in memory")
        return False


def _check_and_swap(settle: bool) -> bool:
    """The checks of a changed tree, then the swap under ``_shared_lock``; holds ``_check_lock``."""
    pkg = sys.modules.get(PACKAGE_NAME)
    if pkg is None:
        with _shared_lock():
            ensure()
        return False
    current = fingerprint()
    if getattr(pkg, "__tube_fp__", None) == current:
        pkg.__tube_checked__ = time.monotonic()  # type: ignore[attr-defined]
        return False
    if not settle:
        return False  # left to the next caller that may wait (the check time is not moved)
    unsafe = unsafe_sources()
    if unsafe:
        pkg.__tube_checked__ = time.monotonic()  # type: ignore[attr-defined]
        # keep the code in memory; warn once per change, check again on the next call (a fixed
        # permission does not change the fingerprint)
        if getattr(pkg, "__tube_refused__", None) != current:
            pkg.__tube_refused__ = current  # type: ignore[attr-defined]
            logger.warning("%s", refusal_reason(unsafe))
        return False
    # R3SYS (plan B14): swap only a stable tree (two reads agree) whose changed files all
    # compile; otherwise keep the code in memory and look again on the next call
    if getattr(pkg, "__tube_incomplete__", None) == current:
        pkg.__tube_checked__ = time.monotonic()  # type: ignore[attr-defined]
        return False  # the same broken tree as last time: nothing new to check
    time.sleep(SETTLE_S)
    if fingerprint() != current:
        pkg.__tube_checked__ = time.monotonic()  # type: ignore[attr-defined]
        logger.debug("reload: plugin files still changing; keeping the code in memory")
        return False
    broken, changed = broken_sources(getattr(pkg, "__tube_files__", None))
    if broken:
        pkg.__tube_checked__ = time.monotonic()  # type: ignore[attr-defined]
        if getattr(pkg, "__tube_incomplete__", None) != current:
            pkg.__tube_incomplete__ = current  # type: ignore[attr-defined]
            logger.warning(
                "reload refused: %d plugin file(s) in %s do not compile (an update still"
                " being written?): %s",
                len(broken),
                PLUGIN_DIR,
                ", ".join(broken[:5]),
            )
        return False
    # a caller arriving while the swap runs waits for it (``_shared_lock``), so it runs the new
    # code and never the generation being retired; imports go through ``import_current``
    with _shared_lock():
        if sys.modules.get(PACKAGE_NAME) is not pkg:
            return False  # another copy of this file swapped meanwhile
        old_version = getattr(pkg, "__tube_version__", "?")
        # the old generation's check time is left alone: until the new one is registered,
        # other callers must not take the shortcut above with the old package
        state = _state()
        state.swapping = True  # type: ignore[attr-defined]
        try:
            carried = _retire(pkg)
            fresh = ensure()
            fresh.__tube_ctx__ = carried  # type: ignore[attr-defined]
        finally:
            state.swapping = False  # type: ignore[attr-defined]
    logger.info(
        "reload: code in %s changed (%d file(s), version %s -> %s); tube_pkg reloaded",
        PLUGIN_DIR,
        changed,
        old_version,
        getattr(fresh, "__tube_version__", "?"),
    )
    return True


def import_current(name: str, *, settle: bool = True) -> ModuleType:
    """``refresh()``, then module *name* of the generation in use.

    The import runs under the swap lock, so a caller whose ``refresh()`` already returned can
    never import while another thread is between retiring the old generation (``tube_pkg*``
    gone from ``sys.modules``) and registering the new one: it waits for the swap instead of
    failing with ``ModuleNotFoundError`` or mixing old and new modules (V01-F6). The lock is
    reentrant and held for a dictionary lookup once a module is loaded."""
    refresh(settle=settle)
    with _shared_lock():
        if PACKAGE_NAME not in sys.modules:
            ensure()
        return importlib.import_module(name)


__all__ = [
    "CHECK_EVERY_S",
    "ENV_NO_RELOAD",
    "PACKAGE_NAME",
    "PLUGIN_DIR",
    "SETTLE_S",
    "broken_sources",
    "ensure",
    "fingerprint",
    "import_current",
    "owner_check_available",
    "refusal_reason",
    "unsafe_sources",
    "refresh",
]
