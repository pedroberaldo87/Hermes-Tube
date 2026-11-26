"""REST routes of ``plugin/api/extension.py`` — the \"Set up the extension\" button.

- ``GET /extension/setup`` — what the button offers (set up, update, already there, a folder that
  is not ours, no bundled extension) and the Chromium browsers installed on the computer where
  Hermes runs (with Hermes inside WSL: the Windows browsers, ``platform: windows`` and a ``wsl``
  object). Reads only.
- ``POST /extension/setup`` — the click: copies the extension shipped in the plugin to the fixed
  folder in the home folder and opens the browser's Extensions page and the file manager
  (``core/extension_setup.py``). The body may hold ``browser``: a key of the closed list
  (``chrome``, ``edge``…), never a path or a command; and ``open_folder``: a boolean, ``false``
  to open only the Extensions page (the file manager never opens after an update in place
  anyway). Any other field or value is refused (``invalid``) before anything is written. The
  query is ignored.

- ``GET /extension/download`` — the extension as a zip, for a browser on another computer of the
  network: the build shipped in the plugin plus the folder's marker (so the unpacked copy updates
  itself), never the invitation. The router only answers JSON, so the zip travels base64 inside
  the envelope (``{file_name, size, sha256, zip_b64}``) and the Desktop saves it as a file.
  Reads only.

- Every ``POST /extension/setup`` that goes through puts a new single-use invitation in the folder
  (``core/ext_invite``), with this Hermes's loopback address for the extension; the previous unused
  one stops working. The extension exchanges it for a pairing by itself (``POST /pair/invite``).
  A setup that is refused or fails takes its invitation back, so the previous one stays open and
  a folder copied earlier keeps pairing by itself (review B-11).

Only the Desktop calls these routes (behind the dashboard gate): no tool, routine, command or
messaging surface reaches them. Errors are generic outside; the details go to the log.
"""

from __future__ import annotations

import base64
import hashlib
import io
import json
import logging
import time
import zipfile
from collections.abc import Callable, Mapping
from typing import Any

from tube_pkg import wiring
from tube_pkg._id import PLUGIN_ID
from tube_pkg.api._common import Envelope, contract, fail, ok
from tube_pkg.core import ext_invite, extension_setup

logger = logging.getLogger(__name__)

_REFUSED = {
    "not_ours": "a folder with this name already exists and was not created by Hermes",
    "no_bundle": "this copy of the plugin has no built extension",
}
_BODY_FIELDS = frozenset({"browser", "open_folder"})


@contract.real
def get_extension_setup(body: Mapping[str, Any] | None, query: Mapping[str, str]) -> Envelope:
    """GET /extension/setup.

    Extension folder status and the browsers found (reads only)
    """
    try:
        return ok(extension_setup.status())
    except OSError:
        logger.exception("%s: could not read the extension folder status", PLUGIN_ID)
        return fail("internal", "could not read the extension folder", reason="read_failed")


@contract.real
def post_extension_setup(body: Mapping[str, Any] | None, query: Mapping[str, str]) -> Envelope:
    """POST /extension/setup.

    Set up (or update) the extension folder and open the browser
    """
    data = dict(body or {})
    extra = sorted(set(data) - _BODY_FIELDS)
    if extra:
        return fail("invalid", "unknown field", details={"field": extra[0]})
    try:
        browser = extension_setup.check_browser_key(data.get("browser"))
    except ValueError:
        return fail("invalid", "unknown browser", details={"field": "browser"})
    open_folder = data.get("open_folder", True)
    if not isinstance(open_folder, bool):
        return fail(
            "invalid", "open_folder must be true or false", details={"field": "open_folder"}
        )
    invite, withdraw = _issue_invite(_local_address())
    try:
        return ok(extension_setup.run(browser, open_folder=open_folder, invite=invite.file_bytes()))
    except extension_setup.SetupRefused as exc:
        withdraw()
        return fail("conflict", _REFUSED.get(exc.reason, "refused"), reason=exc.reason)
    except OSError:
        withdraw()
        logger.exception("%s: could not prepare the extension folder", PLUGIN_ID)
        return fail("internal", "could not prepare the extension folder", reason="write_failed")
    except BaseException:
        withdraw()
        raise


@contract.real
def get_extension_download(body: Mapping[str, Any] | None, query: Mapping[str, str]) -> Envelope:
    """GET /extension/download.

    The extension as a zip for a browser on another computer (reads only)
    """
    try:
        files = extension_setup.update_files(
            extension_setup.load_bundle(extension_setup.bundle_root())
        )
    except extension_setup.SetupRefused as exc:
        return fail("conflict", _REFUSED.get(exc.reason, "refused"), reason=exc.reason)
    except (OSError, ValueError):
        logger.exception("%s: could not read the bundled extension", PLUGIN_ID)
        return fail("internal", "could not read the bundled extension", reason="read_failed")
    raw = _zip_bytes(files["files"])
    return ok(
        {
            "file_name": f"HermesTube-extension-{files['version']}.zip",
            "size": len(raw),
            "sha256": hashlib.sha256(raw).hexdigest(),
            "zip_b64": base64.b64encode(raw).decode("ascii"),
        }
    )


_ZIP_TIME = (2020, 1, 1, 0, 0, 0)
"""Fixed date of every entry: the same build gives the same zip (and the same ``sha256``)."""


def _zip_bytes(files: list[dict[str, Any]]) -> bytes:
    """The files of ``update_files`` (marker included, invitation never there) at the root of a
    zip, in its order, with a fixed date and mode."""
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", compression=zipfile.ZIP_DEFLATED) as zf:
        for item in files:
            info = zipfile.ZipInfo(item["path"], date_time=_ZIP_TIME)
            info.compress_type = zipfile.ZIP_DEFLATED
            info.external_attr = 0o644 << 16
            zf.writestr(info, base64.b64decode(item["data"]))
    return buf.getvalue()


def _local_address() -> str | None:
    """``http://127.0.0.1:<port>`` of the extension server (started if needed), or ``None``: the
    extension then looks for Hermes on the ports of this computer."""
    port = wiring.ensure_ext_server(role="host")
    return f"http://127.0.0.1:{int(port)}" if port else None


def _invite_row(db: Any) -> str | None:
    row = db.query_one("SELECT value FROM meta WHERE key = ?", (ext_invite.META_INVITE,))
    return None if row is None else str(row["value"])


def _issue_invite(address: str | None) -> tuple[ext_invite.Invite, Callable[[], None]]:
    """A new invitation and the call that takes it back (review B-11). Taking it back puts the
    invitation state as it was before, but only while the new invitation is still the open one:
    a later issue or a pairing that used it is never undone."""
    db = wiring.get_db()
    before = _invite_row(db)
    invite = ext_invite.issue(db, address=address, now=int(time.time()))
    mine = ext_invite.ticket_hash(invite.ticket)

    def withdraw() -> None:
        try:
            with db.transaction():
                raw = _invite_row(db)
                try:
                    active = (json.loads(raw) if raw else {}).get("active") or {}
                except (TypeError, ValueError, AttributeError):
                    return
                if not isinstance(active, dict) or active.get("hash") != mine:
                    return
                if before is None:
                    db.execute("DELETE FROM meta WHERE key = ?", (ext_invite.META_INVITE,))
                else:
                    db.execute(
                        "UPDATE meta SET value = ? WHERE key = ?", (before, ext_invite.META_INVITE)
                    )
        except Exception:  # noqa: BLE001 - the answer still reports the setup failure
            logger.warning("%s: could not take the invitation back", PLUGIN_ID, exc_info=True)

    return invite, withdraw
