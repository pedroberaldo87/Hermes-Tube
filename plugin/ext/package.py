"""Extension handler of ``plugin/ext/package.py``.

``get_package`` (``GET /ext/package``, Bearer): the files a paired extension writes into its own
folder to update itself (``core/extension_setup.update_files``) — the build shipped inside this
plugin plus the folder's marker, each with its relative path, ``sha256``, size and bytes, the
manifest last. Never the invitation, never anything outside the build; a paired device only (the
mount checks the token; an unpaired caller gets ``401``). Without a bundled extension:
``conflict``, ``reason: no_bundle``.

The manifest is shipped byte for byte as built. The extension writes into its own folder only,
after checking every file.

The extension downloads and checks everything before it writes anything (``contract/
ext-protocol.md`` §3 "Updating in place"). Mounted by ``_mount.py`` via ``wiring.ext_handlers``.
"""

from __future__ import annotations

import logging
from collections.abc import Mapping
from typing import Any

from tube_pkg._id import PLUGIN_ID
from tube_pkg.api._common import Envelope, contract, fail, ok
from tube_pkg.core import extension_setup
from tube_pkg.core import types as T

logger = logging.getLogger(__name__)


@contract.real
def get_package(
    device: T.Device | None,
    body: Mapping[str, Any] | None,
    query: Mapping[str, str],
) -> Envelope:
    """GET /ext/package.

    The files of the extension shipped in this plugin, for the extension to update itself
    """
    if device is None:
        return fail("unauthorized", "Bearer device token required")
    try:
        files = extension_setup.update_files(
            extension_setup.load_bundle(extension_setup.bundle_root())
        )
    except extension_setup.SetupRefused as exc:
        return fail("conflict", "this copy of the plugin has no built extension", reason=exc.reason)
    except (OSError, ValueError):
        logger.exception("%s: could not list the extension files", PLUGIN_ID)
        return fail("internal", "could not read the bundled extension")
    return ok(files)
