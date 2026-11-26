"""SSRF guard of ``core/http.py`` for direct requests, and the fake-IP range (plan item B2).

No real network: names resolve through a fake resolver (``H._resolve`` is replaced) and every
other ``connect`` is recorded and refused. Only direct requests are supported; the transport
checks the system policy before opening the URL. The fake-IP declaration is passed to
``UrllibTransport``; the operator's ``security.fake_ip_ranges`` is read through a stand-in
``hermes_cli.config`` module, never the real config.
"""

from __future__ import annotations

import io
import ipaddress
import socket
import sys
import types

import pytest

from tube_pkg.core import http as H
from tube_pkg.core import types as T

ADDRESSES = {
    "public.example": "8.8.8.8",
    "fake.example": "198.18.0.7",
    "127.0.0.1": "127.0.0.1",
}


class _Settings:
    def get(self, key, default=None):
        return default

    def snapshot(self):
        return {}

    def set(self, key, value):
        raise NotImplementedError


class _FakeSocket:
    """Just enough of a socket for ``http.client``: records what is sent, replays *response*."""

    def __init__(self, response: bytes) -> None:
        self.sent = bytearray()
        self._response = response

    def setsockopt(self, *args) -> None:
        pass

    def settimeout(self, value) -> None:
        pass

    def sendall(self, data) -> None:
        self.sent += data

    def makefile(self, mode="rb", *args, **kwargs):
        return io.BytesIO(self._response)

    def close(self) -> None:
        pass


class _Net:
    """The fake network: a resolver stand-in and every connect attempt recorded and refused."""

    def __init__(self) -> None:
        self.responses: list[bytes] = []
        self.dials: list[tuple] = []
        self.sockets: list[_FakeSocket] = []
        self.connects: list[tuple] = []

    def resolve(self, host, port):
        ip = ADDRESSES.get(str(host).lower())
        if ip is None:
            raise socket.gaierror(f"unknown test host {host!r}")
        family = socket.AF_INET6 if ":" in ip else socket.AF_INET
        return [(family, socket.SOCK_STREAM, 6, "", (ip, port))]

    def create_connection(self, address, timeout=None, source_address=None):
        self.dials.append((address[0], address[1]))
        sock = _FakeSocket(self.responses.pop(0) if self.responses else _ok(b"unexpected"))
        self.sockets.append(sock)
        return sock


def _ok(body: bytes) -> bytes:
    head = f"HTTP/1.1 200 OK\r\nContent-Length: {len(body)}\r\nConnection: close\r\n\r\n"
    return head.encode() + body


def _redirect(location: str) -> bytes:
    return (
        f"HTTP/1.1 302 Found\r\nLocation: {location}\r\nContent-Length: 0\r\n"
        "Connection: close\r\n\r\n"
    ).encode()


@pytest.fixture
def net(monkeypatch) -> _Net:
    fake = _Net()
    monkeypatch.setattr(H, "_resolve", fake.resolve)
    monkeypatch.setattr(socket, "create_connection", fake.create_connection)

    def refuse(self, address):
        fake.connects.append(tuple(address[:2]))
        raise ConnectionRefusedError("no network in tests")

    monkeypatch.setattr(socket.socket, "connect", refuse)
    return fake


@pytest.fixture
def hermes_config(monkeypatch):
    """A stand-in for core's published ``tools.url_safety.is_safe_url``, answering from a
    ``security.fake_ip_ranges`` declaration like core does; returns a setter for that config."""
    state: dict = {"config": {}}
    module = types.ModuleType("tools.url_safety")

    def is_safe_url(url: str) -> bool:
        block = state["config"].get("security") or {}
        ranges = H.parse_fake_ip_ranges(block.get("fake_ip_ranges"))
        host = url.split("//", 1)[1].split("/", 1)[0].strip("[]")
        return H.is_public_address(host, ranges)

    module.is_safe_url = is_safe_url  # type: ignore[attr-defined]
    monkeypatch.setitem(sys.modules, "tools.url_safety", module)

    def set_config(config: dict) -> None:
        state["config"] = config

    return set_config


def _client(transport) -> H.Client:
    return H.Client(
        settings=_Settings(),
        transport=transport,
        sleep=lambda _s: None,
        limiter=H.HostLimiter(4),
    )


def _get(transport, url: str) -> T.HttpResponse:
    return transport(H.TransportRequest("GET", url, {}, 2.0))


# ------------------------------------------------------------------ B2: fake-IP range


def test_fake_ip_blocked_by_default(net, hermes_config):
    """198.18.0.0/15 is a non-public range unless the operator declares it (core's
    ``security.fake_ip_ranges`` is empty by default)."""
    assert H.is_public_address("198.18.0.7") is False
    assert H.is_public_address("198.19.255.254") is False
    assert H.is_public_address("::ffff:198.18.0.7") is False
    hermes_config({"security": {}})
    with pytest.raises(H.AddressBlocked):
        _get(H.UrllibTransport(), "http://fake.example/")
    with pytest.raises(H.AddressBlocked):
        _get(H.UrllibTransport(), "http://fake.example/")
    assert net.dials == [] and net.connects == []


def test_fake_ip_allowed_when_declared(net, hermes_config):
    declared = [ipaddress.ip_network("198.18.0.0/15")]
    assert H.is_public_address("198.18.0.7", fake_ip_ranges=declared) is True
    assert H.is_public_address("::ffff:198.18.0.7", fake_ip_ranges=declared) is True
    assert H.is_public_address("127.0.0.1", fake_ip_ranges=declared) is False

    # declared by the operator in config.yaml (security.fake_ip_ranges), read through the public
    # hermes_cli.config module
    hermes_config({"security": {"fake_ip_ranges": ["198.18.0.0/15"]}})
    with pytest.raises(H.TransportError) as info:
        _get(H.UrllibTransport(), "http://fake.example/")
    assert not isinstance(info.value, H.AddressBlocked)
    assert net.connects == [("198.18.0.7", 80)]  # the dial was allowed (and refused by the fake)

    # declared by the caller, which wins over the config
    hermes_config({"security": {}})
    with pytest.raises(H.TransportError) as info:
        _get(H.UrllibTransport(fake_ip_ranges=["198.18.0.0/15"]), "http://fake.example/")
    assert not isinstance(info.value, H.AddressBlocked)
    assert net.connects == [("198.18.0.7", 80), ("198.18.0.7", 80)]


@pytest.mark.parametrize(
    "entry", ["0.0.0.0/0", "127.0.0.0/8", "10.0.0.0/8", "169.254.0.0/16", "::/0", "fc00::/7"]
)
def test_a_declaration_cannot_excuse_internal_ranges(net, hermes_config, entry):
    """Like core, an entry that overlaps loopback, private, link-local or CGNAT is dropped."""
    assert H.parse_fake_ip_ranges([entry, "not-a-range"]) == ()
    transport = H.UrllibTransport(fake_ip_ranges=[entry])
    with pytest.raises(H.AddressBlocked):
        _get(transport, "http://127.0.0.1:9999/")
    hermes_config({"security": {"fake_ip_ranges": [entry]}})
    with pytest.raises(H.AddressBlocked):
        _get(H.UrllibTransport(), "http://fake.example/")
    assert net.connects == []


def test_core_is_asked_only_for_a_declarable_address(net, monkeypatch):
    """Loopback, private and link-local answers are refused without asking core at all."""
    reads = []
    module = types.ModuleType("tools.url_safety")
    module.is_safe_url = lambda url: reads.append(url) or True  # type: ignore[attr-defined]
    monkeypatch.setitem(sys.modules, "tools.url_safety", module)
    with pytest.raises(H.AddressBlocked):
        _get(H.UrllibTransport(), "http://127.0.0.1:9999/")
    assert reads == []


# V01-F5: every IPv6 form that carries an IPv4 address is judged by that IPv4, and a site-local
# address is internal. Each case: (form, address, embeds a public IPv4?).
_EMBEDDED_V4 = [
    ("ipv4_mapped", "::ffff:127.0.0.1", False),
    ("ipv4_mapped", "::ffff:8.8.8.8", True),
    ("ipv4_translated", "::ffff:0:7f00:1", False),  # RFC 2765 ::ffff:0:a.b.c.d
    ("ipv4_translated", "::ffff:0:a9fe:a9fe", False),  # cloud metadata
    ("ipv4_translated", "::ffff:0:808:808", True),
    ("ipv4_compatible", "::7f00:1", False),  # deprecated ::a.b.c.d
    ("ipv4_compatible", "::a00:1", False),
    ("ipv4_compatible", "::808:808", True),
    ("6to4", "2002:7f00:1::1", False),
    ("6to4", "2002:a9fe:a9fe::", False),
    ("6to4", "2002:808:808::1", True),
    ("teredo", "2001:0:4136:e378:8000:63bf:80ff:fffe", False),  # client 127.0.0.1
    ("teredo", "2001:0:4136:e378:8000:63bf:f5ff:fffe", False),  # client 10.0.0.1
    ("teredo", "2001:0:a00:1:8000:63bf:f7f7:f7f7", False),  # server 10.0.0.1
    ("teredo", "2001:0:4136:e378:8000:63bf:f7f7:f7f7", True),  # client 8.8.8.8
    ("nat64", "64:ff9b::7f00:1", False),
    ("nat64", "64:ff9b::a9fe:a9fe", False),
    ("nat64", "64:ff9b::808:808", True),
    ("site_local", "fec0::1", False),
]


@pytest.mark.parametrize(("form", "ip", "public"), _EMBEDDED_V4, ids=lambda v: str(v))
def test_translated_and_compatible_v6_are_judged_by_ipv4(form, ip, public):
    assert H.is_public_address(ip) is public, form


@pytest.mark.parametrize(
    ("form", "ip"), [(f, ip) for f, ip, public in _EMBEDDED_V4 if not public], ids=lambda v: str(v)
)
def test_embedded_internal_v4_cannot_be_excused(monkeypatch, form, ip):
    """Neither a caller's fake-IP block nor a permissive core excuses an internal IPv4 that hides
    inside IPv6, and core is not even asked."""
    reads = []
    module = types.ModuleType("tools.url_safety")
    module.is_safe_url = lambda url: reads.append(url) or True  # type: ignore[attr-defined]
    monkeypatch.setitem(sys.modules, "tools.url_safety", module)
    assert H._AddressPolicy().allows(ip) is False, form
    assert H._AddressPolicy(fake_ip_ranges=["2000::/3", "fec0::/10"]).allows(ip) is False, form
    assert reads == [], form


def test_loopback_and_unspecified_v6_stay_v6():
    """``::`` and ``::1`` sit inside ``::/96`` but are not IPv4-compatible addresses."""
    assert H._address("::1") == ipaddress.IPv6Address("::1")
    assert H._address("::") == ipaddress.IPv6Address("::")
    assert H.is_public_address("::1") is False and H.is_public_address("::") is False
