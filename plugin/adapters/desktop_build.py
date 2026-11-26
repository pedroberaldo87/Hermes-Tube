"""Which build of the Desktop half is on disk: ``{version, build}`` of this package's own
``desktop/plugin.js``.

Hermes Desktop does not run ``desktop/plugin.js`` from the plugin folder. It runs a copy that
Hermes makes when the app opens (and on "Reload desktop plugins"); ``hermes plugins update`` does
not renew it, so an update with the Desktop open leaves the old screen on. ``GET /status`` answers
this build (``desktop_build``); the screen compares it with its own and, when it is the older
one, shows a notice whose "Reload" reloads the window (the Desktop then makes a fresh copy).

- ``version``: the plugin version (``plugin.yaml``);
- ``build``: the fingerprint the Desktop build embeds in the bundle (``tube-build:<sha256 of the
  bundle>``, written by ``desktop-src/esbuild.config.mjs``).

Disk reads only: no Hermes API, no network, no threads.
"""

from __future__ import annotations

import logging
import re
import threading
from pathlib import Path

log = logging.getLogger(__name__)

PLUGIN_DIR = Path(__file__).resolve().parent.parent
"""This package's folder (the agent half; ``desktop/plugin.js`` inside it)."""

BUILD_MARK = re.compile(rb"tube-build:([0-9a-f]{64})")
"""The build fingerprint as the Desktop bundle carries it (``desktop-src/lib/build.ts``)."""

SOURCE_MAX_BYTES = 16 * 1024 * 1024
"""Largest ``plugin.js`` read for its fingerprint (the Desktop loader reads at most 16 MB)."""

_build_cache: dict[str, tuple[tuple[int, int, int], str | None]] = {}
_build_mx = threading.Lock()


def _entry(package: Path) -> Path:
    root = package / "plugin.js"
    return root if root.is_file() else package / "desktop" / "plugin.js"


def build_of(path: Path) -> str | None:
    """The build fingerprint ``path`` carries (``None``: no file, or a bundle without one).
    Read again only when the file changes (size, mtime, inode)."""
    try:
        st = path.stat()
    except OSError:
        return None
    key = (st.st_mtime_ns, st.st_size, st.st_ino)
    with _build_mx:
        hit = _build_cache.get(str(path))
        if hit is not None and hit[0] == key:
            return hit[1]
    build: str | None = None
    if st.st_size <= SOURCE_MAX_BYTES:
        try:
            m = BUILD_MARK.search(path.read_bytes())
        except OSError:
            m = None
        build = m.group(1).decode("ascii") if m else None
        if build is not None and not build.strip("0"):
            build = None  # the build's placeholder: a bundle that was never stamped
    with _build_mx:
        _build_cache[str(path)] = (key, build)
    return build


def disk_build(*, plugin_dir: Path | None = None) -> dict[str, str] | None:
    """``{"version", "build"}`` of the Desktop half on disk, or ``None`` when its bundle carries no
    build fingerprint (or cannot be read). Never raises."""
    try:
        package = plugin_dir or PLUGIN_DIR
        build = build_of(_entry(package))
        if build is None:
            return None
        from tube_pkg.core import desktop_texts

        return {"version": desktop_texts.plugin_version(root=package), "build": build}
    except Exception:  # noqa: BLE001 — unknown build: the screen does not compare
        log.debug("Desktop build of the code on disk unknown", exc_info=True)
        return None


__all__ = ["BUILD_MARK", "PLUGIN_DIR", "build_of", "disk_build"]
