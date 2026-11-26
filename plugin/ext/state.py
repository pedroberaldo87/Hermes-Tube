"""Extension handler of ``plugin/ext/state.py``.

``GET /ext/state`` → ``SyncIngest.ext_state(device_id)``: calls ``Refresher.kick_if_due()``
without waiting (the RSS cycle runs in its own thread) and answers at once (< 2 s; target
< 100 ms). Read by the extension's background every 30 s while paired.

Additive fields (ext-protocol.md §6): ``ExtState.prefs`` and, in each folder, ``favorite`` and
``sort``. ``prefs`` comes from ``BrowserPrefsService`` (built on ``db`` at every read, never
cached); ``favorite``/``sort`` come from ``taxonomy`` (the folders ``SyncIngest`` listed keep
their counts). Like every other field of the state, a part that fails becomes its default with a
log line: ``/ext/state`` never fails because of one field.

The optional query parameter ``v`` is the version of the extension's ``manifest.json``
(``N.N.N``): it is stored per device (``core/devices.report_ext_version``, at the state's
``server_time``) so the Desktop can tell which version the browser really runs. A malformed ``v``
is ignored, never an error; no new header (the preflight does not change). The optional ``b`` is
the build stamp compiled into the extension's service worker (64 lowercase hex): stored with the
version (``report_ext_version``), so the Desktop can tell a browser that runs other files under
the same version number; malformed or sent without ``v``, it is ignored the same way.

``ExtState.extension_version`` (additive) is the version of the extension shipped in this plugin:
the extension compares it with its own manifest and, when it runs an older one, offers the person
to update itself (it never does so on its own).

Mounted by ``_mount.py`` via ``wiring.ext_handlers``; dependencies by name (``x-deps``). Pure
function: never reads the environment to find the profile or database.
"""

from __future__ import annotations

import dataclasses
import logging
from collections.abc import Mapping
from typing import Any

from tube_pkg.api._common import Envelope, contract, error_envelope, fail, ok
from tube_pkg.core import devices as core_devices
from tube_pkg.core import extension_setup
from tube_pkg.core import prefs as core_prefs
from tube_pkg.core import types as T

log = logging.getLogger(__name__)


def _prefs(db: T.Db | None) -> T.BrowserPrefs:
    if db is None:
        return T.BrowserPrefs()
    try:
        return core_prefs.build(db=db).get()
    except Exception:  # noqa: BLE001 — /ext/state always answers
        log.warning("ext_state: browser preferences unavailable; using the defaults", exc_info=True)
        return T.BrowserPrefs()


def _folders(
    folders: tuple[T.FolderCount, ...], taxonomy: T.TaxonomyService | None
) -> tuple[T.FolderCount, ...]:
    if taxonomy is None or not folders:
        return folders
    try:
        by_id = {f.id: f for f in taxonomy.list_folders()}
    except Exception:  # noqa: BLE001 — /ext/state always answers
        log.warning("ext_state: folders unavailable; star and order left out", exc_info=True)
        return folders
    out = []
    for count in folders:
        folder = by_id.get(count.folder_id)
        if folder is not None:
            count = dataclasses.replace(
                count, favorite=bool(folder.favorite), sort=int(folder.sort or 0)
            )
        out.append(count)
    return tuple(out)


def _report_version(db: T.Db | None, device: T.Device, query: Mapping[str, str], now: int) -> None:
    """Remember the extension version in ``v`` and the build stamp in ``b`` (best effort: a
    malformed value is ignored and a failure is only logged; the state is answered anyway)."""
    version = core_devices.clean_ext_version((query or {}).get("v"))
    if db is None or version is None or now <= 0:
        return
    build = core_devices.clean_ext_build((query or {}).get("b"))
    try:
        core_devices.report_ext_version(db, device.id, version, now, build)
    except Exception:  # noqa: BLE001 — /ext/state always answers
        log.warning("ext_state: could not store the extension version", exc_info=True)


@contract.real
def get_state(
    device: T.Device | None,
    body: Mapping[str, Any] | None,
    query: Mapping[str, str],
    *,
    sync: T.SyncIngest,
    taxonomy: T.TaxonomyService | None = None,
    db: T.Db | None = None,
) -> Envelope:
    """GET /ext/state.

    State for the extension (chrome.alarms every 30 s while paired)
    """
    if device is None:
        return fail("unauthorized", "Bearer device token required")
    try:
        state = sync.ext_state(device.id)
    except T.TubeError as exc:
        return error_envelope(exc)
    if isinstance(state, T.ExtState):
        _report_version(db, device, query, int(state.server_time or 0))
        state = dataclasses.replace(
            state,
            prefs=_prefs(db),
            folders=_folders(tuple(state.folders), taxonomy),
            extension_version=_bundled_version(),
        )
    return ok(state)


def _bundled_version() -> str | None:
    """The extension version this plugin ships (the extension compares it with its own)."""
    try:
        return extension_setup.bundled_version()
    except Exception:  # noqa: BLE001 — /ext/state always answers
        log.warning("ext_state: bundled extension version unavailable", exc_info=True)
        return None
