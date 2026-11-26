"""REST routes of ``plugin/api/pair.py``.

- ``POST /pair/start`` — REST path of ``pair.start`` (plugin host): starts the extension server
  with ``wiring.ensure_ext_server(role="host")`` and only then creates the code (no server →
  ``ext_endpoint_down`` and no code is opened). ``start_pairing_envelope`` also serves the RPC.
- ``GET /devices`` — devices that are not revoked, each with ``ext_version`` (the extension
  version the browser last reported in ``GET /ext/state?v=``, ``null`` if never) and
  ``ext_build`` (the build stamp it reported with it in ``b``, ``null`` if none).
- ``POST /devices/{id}/revoke`` — revoke from the Desktop (``revoked: false`` = did not exist).
- ``GET /network`` — the stored network choice (``bind``), where the extension server listens now
  (``listening``, as its owner published it), ``pending`` while that owner has not moved to the
  choice yet, the port, and this computer's private addresses on its own subnets.
- ``POST /network`` — store the choice (``loopback`` or ``local_network``; the latter is refused
  with ``reason: needs_crypto`` without the ``cryptography`` package) and restart this process's
  server on it; a server owned by another process moves on its own within seconds.

Plain ``def`` routes, < 2 s (``ensure`` waits at most ~1.5 s for the owner's lock), no AI and no
event; services only through ``wiring``.

These routes sit behind the Hermes dashboard gate (the Desktop's own credential). The pairing
code is returned only here, never on the extension's server, and is never logged.
"""

from __future__ import annotations

from collections.abc import Mapping
from typing import Any

from tube_pkg import wiring
from tube_pkg.api._common import Envelope, contract, fail, ok
from tube_pkg.core import types as T


def start_pairing_envelope(role: str) -> Envelope:
    """Starts (or reuses) the extension server and opens a code → ``PairStartResponse``."""
    port = wiring.ensure_ext_server(role=role)
    if not port:
        return fail("ext_endpoint_down", "the extension server did not start; try again")
    code = wiring.get_devices().start_pairing()
    return ok({"code": code.code, "expires_at": code.expires_at, "port": int(port)})


@contract.real
def post_pair_start(body: Mapping[str, Any] | None, query: Mapping[str, str]) -> Envelope:
    """POST /pair/start.

    Pairing code (starts the extension server if needed)
    """
    return start_pairing_envelope("host")


@contract.real
def get_devices(body: Mapping[str, Any] | None, query: Mapping[str, str]) -> Envelope:
    """GET /devices.

    Paired devices (not revoked)
    """
    # ``ext_version`` and ``ext_build`` go out on every item, ``null`` when the browser never
    # reported one (the dataclass fields are optional so that the other places a Device travels
    # stay as they were)
    items = [
        {
            **T.to_jsonable(d),
            "ext_version": getattr(d, "ext_version", None),
            "ext_build": getattr(d, "ext_build", None),
        }
        for d in wiring.get_devices().list()
    ]
    return ok({"items": items})


@contract.real
def post_device_revoke(body: Mapping[str, Any] | None, query: Mapping[str, str]) -> Envelope:
    """POST /devices/{id}/revoke.

    Revoke a device from the Desktop
    """
    device_id = str((query or {}).get("id") or "")
    if not device_id:
        return ok({"revoked": False})
    return ok({"revoked": bool(wiring.get_devices().revoke(device_id))})


@contract.real
def get_ext_network(body: Mapping[str, Any] | None, query: Mapping[str, str]) -> Envelope:
    """GET /network.

    Where the extension server listens and the addresses another computer can dial
    """
    return ok(wiring.ext_network())


@contract.real
def post_ext_network(body: Mapping[str, Any] | None, query: Mapping[str, str]) -> Envelope:
    """POST /network.

    Choose where the extension server listens (loopback or the local network)
    """
    choice = str((body or {}).get("bind") or "").strip()
    if not choice:
        return fail("invalid", "bind is required")
    try:
        return ok(wiring.set_ext_network(choice))
    except T.ValidationError as error:
        return fail("invalid", error.message, reason=error.details.get("reason"))
