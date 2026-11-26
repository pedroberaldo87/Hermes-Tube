"""This machine's IPv4 subnets that the extension server may serve, for the pairing screen and for
the server's own admission rule.

What counts as the local network: a private IPv4 address (10/8, 172.16/12, 192.168/16) on an
interface that is up, not loopback and not point to point, together with that interface's netmask.
The server admits a peer only from loopback or from inside one of those subnets, and answers only to
a ``Host`` that is loopback or one of those addresses. IPv6 and link-local are not served.

One shape everywhere: a list of :class:`Interface` read from the system; ``served`` keeps the
subnets above, ``collect`` the addresses the screen lists (no label: only private addresses are
left). The native call differs by platform and nothing else does.

Which address to try first: the one the system's routing table would use toward the rest of the
network (``route_source``), when it is one of the served addresses. Nothing is filtered out by it:
a bridge can be the real network card (Linux servers, a Hermes inside a virtual machine) and an
address ending in ``.0`` is valid in a subnet wider than /24, so every served address stays listed
and the suggestion only puts one of them first. Without a route, or when the route leaves through
an interface that is not served (point to point), there is no suggestion and the list stays in
numeric order.

- macOS and Linux: ``getifaddrs`` through ``ctypes`` (address, netmask and flags).
- Windows: ``GetAdaptersAddresses`` through ``ctypes`` (address, prefix length, type and state).
- If the native call fails: nothing is served, with ``reason="unavailable"``.

Inside WSL the answer is empty with ``reason="wsl"``: the Hermes there sits behind the WSL 2 NAT, so
an address from this machine is not reachable from another computer, and pretending otherwise would
be worse than saying so.
"""

from __future__ import annotations

import ctypes
import ctypes.util
import ipaddress
import sys
from collections.abc import Iterable, Sequence
from dataclasses import dataclass

AF_INET = 2
IFF_UP = 0x1
IFF_LOOPBACK = 0x8
IFF_POINTOPOINT = 0x10
"""Interface flags (same values on macOS and Linux)."""
PRIVATE_NETWORKS = (
    ipaddress.IPv4Network("10.0.0.0/8"),
    ipaddress.IPv4Network("172.16.0.0/12"),
    ipaddress.IPv4Network("192.168.0.0/16"),
)


@dataclass(frozen=True)
class Interface:
    """One IPv4 address of one interface, as the system reports it."""

    name: str
    address: str
    prefix: int = 32
    """Netmask length (``32`` when the system gave none: only the address itself)."""
    flags: int = 0
    """``IFF_*`` bits."""


@dataclass(frozen=True)
class Address:
    """One private IPv4 address of this machine that another computer may dial."""

    address: str


def is_private(address: str) -> bool:
    """A literal IPv4 address inside 10/8, 172.16/12 or 192.168/16."""
    try:
        ip = ipaddress.IPv4Address(address)
    except ValueError:
        return False
    return any(ip in net for net in PRIVATE_NETWORKS)


def served(interfaces: Iterable[Interface]) -> list[ipaddress.IPv4Interface]:
    """The subnets the server may serve: private address, interface up, not loopback, not point to
    point. Sorted and without repeats."""
    out: set[ipaddress.IPv4Interface] = set()
    for item in interfaces:
        if not item.flags & IFF_UP or item.flags & (IFF_LOOPBACK | IFF_POINTOPOINT):
            continue
        if not is_private(item.address) or not 0 <= item.prefix <= 32:
            continue
        out.add(ipaddress.IPv4Interface(f"{item.address}/{item.prefix}"))
    return sorted(out, key=lambda i: (int(i.ip), i.network.prefixlen))


def collect(interfaces: Iterable[Interface]) -> list[Address]:
    """The addresses of the served subnets, one each, in numeric order. Pure, so the tests keep it
    honest."""
    seen: dict[int, Address] = {}
    for item in served(interfaces):
        seen.setdefault(int(item.ip), Address(address=str(item.ip)))
    return [seen[key] for key in sorted(seen)]


def suggest(found: Sequence[Address], source: str | None) -> str | None:
    """The address to try first: *source* when it is one of *found*, else ``None``. Pure."""
    if source is None:
        return None
    return source if any(item.address == source for item in found) else None


def ordered(found: Sequence[Address], suggested: str | None) -> list[Address]:
    """*found* with *suggested* first and the rest in their order. Nothing is dropped. Pure."""
    first = [item for item in found if item.address == suggested]
    return first + [item for item in found if item.address != suggested]


def admits(peer: str, subnets: Sequence[ipaddress.IPv4Interface]) -> bool:
    """May a TCP peer at *peer* talk to the server? Loopback, or a private address inside one of
    *subnets*."""
    try:
        ip = ipaddress.ip_address(peer)
    except ValueError:
        return False
    if ip.is_loopback:
        return True
    if not isinstance(ip, ipaddress.IPv4Address) or not is_private(str(ip)):
        return False
    return any(ip in item.network for item in subnets)


def in_wsl() -> bool:
    """``True`` inside WSL, where another computer cannot reach this server."""
    import os
    from pathlib import Path

    if os.environ.get("WSL_DISTRO_NAME"):
        return True
    try:
        return "microsoft" in Path("/proc/version").read_text(errors="ignore").lower()
    except OSError:
        return False


class _IfAddrs(ctypes.Structure):
    pass


_IfAddrs._fields_ = [
    ("ifa_next", ctypes.POINTER(_IfAddrs)),
    ("ifa_name", ctypes.c_char_p),
    ("ifa_flags", ctypes.c_uint),
    ("ifa_addr", ctypes.c_void_p),
    ("ifa_netmask", ctypes.c_void_p),
]


def _family_and_address(raw: bytes) -> tuple[int, str]:
    """``(family, dotted)`` from a sockaddr.

    macOS starts with ``sin_len`` and Linux with the family, but both put the port at bytes 2..4 and
    the IPv4 address at bytes 4..8, which is all this needs.
    """
    if len(raw) < 8:
        return 0, ""
    family = raw[1] if sys.platform == "darwin" else int.from_bytes(raw[0:2], sys.byteorder)
    return family, ".".join(str(byte) for byte in raw[4:8])


def _prefix_of(mask: bytes) -> int:
    """Netmask length of four bytes; ``32`` (the address alone) for a mask that is not one."""
    bits = int.from_bytes(mask[:4].ljust(4, b"\x00"), "big")
    prefix = bin(bits).count("1")
    contiguous = bits == ((0xFFFFFFFF << (32 - prefix)) & 0xFFFFFFFF if prefix else 0)
    return prefix if contiguous else 32


def _mask_prefix(raw: bytes) -> int:
    """Netmask length from the netmask sockaddr of ``getifaddrs``.

    macOS cuts that sockaddr at its own ``sa_len`` (and leaves the family at zero), so the bytes
    past the length count as zero there."""
    if len(raw) < 5:
        return 32
    if sys.platform == "darwin":
        length = raw[0]
        raw = bytes(b if i < length else 0 for i, b in enumerate(raw[:8]))
    return _prefix_of(raw[4:8])


def _posix_interfaces() -> list[Interface]:
    libc = ctypes.CDLL(ctypes.util.find_library("c"), use_errno=True)
    head = ctypes.POINTER(_IfAddrs)()
    if libc.getifaddrs(ctypes.byref(head)) != 0:
        raise OSError(ctypes.get_errno(), "getifaddrs")
    try:
        found: list[Interface] = []
        node = head
        while node:
            entry = node.contents
            if entry.ifa_addr:
                family, address = _family_and_address(ctypes.string_at(entry.ifa_addr, 8))
                if family == AF_INET:
                    prefix = (
                        _mask_prefix(ctypes.string_at(entry.ifa_netmask, 8))
                        if entry.ifa_netmask
                        else 32
                    )
                    name = (entry.ifa_name or b"").decode("ascii", "replace")
                    found.append(Interface(name, address, prefix, int(entry.ifa_flags)))
            node = entry.ifa_next
        return found
    finally:
        libc.freeifaddrs(head)


_WIN_LOOPBACK_TYPE = 24
_WIN_POINT_TO_POINT_TYPES = frozenset({23, 131})
"""``IfType`` values of a point-to-point adapter (PPP, and type 131)."""
_WIN_OPER_UP = 1


def _windows_interfaces() -> list[Interface]:
    """``GetAdaptersAddresses`` with the unicast list only, read through ``ctypes``."""
    from ctypes import wintypes

    class SOCKET_ADDRESS(ctypes.Structure):
        _fields_ = [("lpSockaddr", ctypes.c_void_p), ("iSockaddrLength", ctypes.c_int)]

    class UNICAST(ctypes.Structure):
        pass

    UNICAST._fields_ = [
        ("Length", wintypes.ULONG),
        ("Flags", wintypes.DWORD),
        ("Next", ctypes.POINTER(UNICAST)),
        ("Address", SOCKET_ADDRESS),
        ("PrefixOrigin", ctypes.c_int),
        ("SuffixOrigin", ctypes.c_int),
        ("DadState", ctypes.c_int),
        ("ValidLifetime", wintypes.ULONG),
        ("PreferredLifetime", wintypes.ULONG),
        ("LeaseLifetime", wintypes.ULONG),
        ("OnLinkPrefixLength", ctypes.c_uint8),
    ]

    class ADAPTER(ctypes.Structure):
        pass

    ADAPTER._fields_ = [
        ("Length", wintypes.ULONG),
        ("IfIndex", wintypes.DWORD),
        ("Next", ctypes.POINTER(ADAPTER)),
        ("AdapterName", ctypes.c_char_p),
        ("FirstUnicastAddress", ctypes.POINTER(UNICAST)),
        ("FirstAnycastAddress", ctypes.c_void_p),
        ("FirstMulticastAddress", ctypes.c_void_p),
        ("FirstDnsServerAddress", ctypes.c_void_p),
        ("DnsSuffix", ctypes.c_wchar_p),
        ("Description", ctypes.c_wchar_p),
        ("FriendlyName", ctypes.c_wchar_p),
        ("PhysicalAddress", ctypes.c_ubyte * 8),
        ("PhysicalAddressLength", wintypes.ULONG),
        ("Flags", wintypes.ULONG),
        ("Mtu", wintypes.ULONG),
        ("IfType", wintypes.DWORD),
        ("OperStatus", ctypes.c_int),
    ]

    iphlpapi = ctypes.WinDLL("iphlpapi.dll")  # type: ignore[attr-defined]
    size = wintypes.ULONG(0)
    flags = 0x0002 | 0x0004 | 0x0008  # skip anycast, multicast and DNS servers
    iphlpapi.GetAdaptersAddresses(AF_INET, flags, None, None, ctypes.byref(size))
    buffer = ctypes.create_string_buffer(size.value)
    if iphlpapi.GetAdaptersAddresses(AF_INET, flags, None, buffer, ctypes.byref(size)) != 0:
        raise OSError("GetAdaptersAddresses")
    found: list[Interface] = []
    adapter = ctypes.cast(buffer, ctypes.POINTER(ADAPTER))
    while adapter:
        entry = adapter.contents
        name = (entry.AdapterName or b"").decode("ascii", "replace")
        bits = IFF_UP if entry.OperStatus == _WIN_OPER_UP else 0
        if entry.IfType == _WIN_LOOPBACK_TYPE:
            bits |= IFF_LOOPBACK
        if entry.IfType in _WIN_POINT_TO_POINT_TYPES:
            bits |= IFF_POINTOPOINT
        unicast = entry.FirstUnicastAddress
        while unicast:
            item = unicast.contents
            if item.Address.lpSockaddr:
                raw = ctypes.string_at(item.Address.lpSockaddr, 8)
                family, address = _family_and_address(raw)
                if family == AF_INET:
                    found.append(Interface(name, address, int(item.OnLinkPrefixLength), bits))
            unicast = item.Next
        adapter = entry.Next
    return found


def _interfaces() -> list[Interface]:
    return _windows_interfaces() if sys.platform == "win32" else _posix_interfaces()


def local_network() -> tuple[list[ipaddress.IPv4Interface], str]:
    """``(served subnets, reason)``. ``reason`` is ``""``, ``wsl`` or ``unavailable`` (the
    system could not be read, or no interface has a private address)."""
    if in_wsl():
        return [], "wsl"
    try:
        found = served(_interfaces())
    except Exception:  # noqa: BLE001 — any native failure: nothing is served
        return [], "unavailable"
    return found, "" if found else "unavailable"


def addresses() -> tuple[list[Address], str]:
    """``(addresses, reason)`` for the screen: the served subnets' own addresses."""
    subnets, reason = local_network()
    seen: dict[int, Address] = {}
    for item in subnets:
        seen.setdefault(int(item.ip), Address(address=str(item.ip)))
    return [seen[key] for key in sorted(seen)], reason


PROBE_ADDRESS = "192.0.2.1"
"""A documentation address (TEST-NET-1, RFC 5737), never a real host. ``route_source`` connects a
UDP socket to it only to ask the system which local address its routing table would use toward the
rest of the network; a UDP connect sends nothing."""


def route_source() -> str | None:
    """The local IPv4 address the routing table picks toward the rest of the network, or ``None``
    when there is no such route (or the system refuses the question)."""
    import socket

    try:
        with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as sock:
            sock.connect((PROBE_ADDRESS, 9))
            address = sock.getsockname()[0]
    except OSError:
        return None
    return address if isinstance(address, str) and address != "0.0.0.0" else None


def listing() -> tuple[list[Address], str | None, str]:
    """``(addresses, suggested, reason)`` for the pairing screen: every served address, the
    suggested one first (``None`` when there is none), and the reason of ``addresses``."""
    found, reason = addresses()
    suggested = suggest(found, route_source()) if found else None
    return ordered(found, suggested), suggested, reason


def local_hosts() -> set[str]:
    """Hosts this server answers on, for validating a pairing transcript: loopback and the served
    addresses. Never the machine's name: the extension dials a literal address."""
    hosts = {"127.0.0.1", "localhost"}
    found, _reason = addresses()
    hosts.update(item.address for item in found)
    return hosts


def validate_authority(host: object, port: int) -> str | None:
    """``host:port`` when ``host`` is one this machine answers on, else ``None``."""
    if not isinstance(host, str) or not host or not 0 < port < 65536:
        return None
    if host.lower() not in local_hosts():
        return None
    return f"{host.lower()}:{port}"


__all__ = [
    "Address",
    "Interface",
    "addresses",
    "admits",
    "collect",
    "in_wsl",
    "is_private",
    "local_hosts",
    "listing",
    "local_network",
    "ordered",
    "route_source",
    "served",
    "suggest",
    "validate_authority",
]
