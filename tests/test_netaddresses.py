"""The address list: filters, subnets and the platform shapes, without a real network."""

from __future__ import annotations

import dataclasses
import ipaddress
import json
import re
import socket
import sys

import pytest

from plugin.core import netaddresses as net

UP = net.IFF_UP


def _iface(address: str, prefix: int = 24, flags: int = UP, name: str = "en0") -> net.Interface:
    return net.Interface(name=name, address=address, prefix=prefix, flags=flags)


@pytest.mark.parametrize(
    ("address", "ok"),
    [
        ("192.168.0.10", True),
        ("10.1.2.3", True),
        ("172.16.0.1", True),
        ("172.31.255.254", True),
        ("172.32.0.1", False),
        ("198.51.100.1", False),
        ("100.64.0.1", False),
        ("203.0.113.9", False),
        ("8.8.8.8", False),
        ("169.254.10.10", False),
        ("127.0.0.1", False),
        ("0.0.0.0", False),
        ("255.255.255.255", False),
        ("nope", False),
        ("999.1.1.1", False),
        ("::1", False),
    ],
)
def test_is_private(address: str, ok: bool) -> None:
    assert net.is_private(address) is ok


def test_collect_keeps_only_private_ipv4_without_a_label() -> None:
    found = net.collect(
        [
            _iface("127.0.0.1", 8, UP | net.IFF_LOOPBACK, "lo0"),
            _iface("192.168.0.10"),
            _iface("192.168.0.10"),  # duplicate
            _iface("10.0.0.2"),
            _iface("169.254.1.1", 16),
            _iface("203.0.113.4"),  # public: never listed
            _iface("100.100.1.1", 10),
        ]
    )
    assert found == [net.Address(address="10.0.0.2"), net.Address(address="192.168.0.10")]
    assert [f.name for f in dataclasses.fields(net.Address)] == ["address"]


def test_point_to_point_and_down_interfaces_are_not_served() -> None:
    found = net.served(
        [
            _iface("10.8.0.5", 24, UP | net.IFF_POINTOPOINT, "p2p0"),
            _iface("192.168.7.2", 24, 0, "en3"),  # down
            _iface("192.168.1.20", 24),
        ]
    )
    assert found == [ipaddress.IPv4Interface("192.168.1.20/24")]


def test_admits_only_loopback_and_peers_of_the_served_subnets() -> None:
    subnets = net.served(
        [_iface("192.168.1.20", 24), _iface("10.8.0.5", 8, UP | net.IFF_POINTOPOINT)]
    )
    assert net.admits("127.0.0.1", subnets)
    assert net.admits("192.168.1.77", subnets)
    assert not net.admits("192.168.2.77", subnets)  # private, another subnet
    assert not net.admits("10.8.0.9", subnets)  # behind a point-to-point interface
    assert not net.admits("8.8.8.8", subnets)
    assert not net.admits("not-an-ip", subnets)
    assert not net.admits("192.168.1.77", [])


def test_family_and_address_reads_both_sockaddr_shapes(monkeypatch: pytest.MonkeyPatch) -> None:
    macos = b"\x10\x02\x00\x50" + bytes((192, 168, 0, 10)) + b"\x00" * 8
    linux = b"\x02\x00\x00\x50" + bytes((10, 0, 0, 5)) + b"\x00" * 8
    monkeypatch.setattr(net.sys, "platform", "darwin")
    assert net._family_and_address(macos) == (net.AF_INET, "192.168.0.10")
    monkeypatch.setattr(net.sys, "platform", "linux")
    assert net._family_and_address(linux) == (net.AF_INET, "10.0.0.5")


def test_family_and_address_refuses_short_input() -> None:
    assert net._family_and_address(b"\x02\x00") == (0, "")


def test_mask_prefix_reads_full_and_truncated_masks(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(net.sys, "platform", "linux")
    assert net._mask_prefix(b"\x02\x00\x00\x00" + bytes((255, 255, 255, 0))) == 24
    assert net._mask_prefix(b"\x02\x00\x00\x00" + bytes((255, 0, 255, 0))) == 32  # not contiguous
    monkeypatch.setattr(net.sys, "platform", "darwin")
    # macOS cuts the mask's sockaddr at its own length: the bytes past it are zero
    assert net._mask_prefix(bytes((6, 0, 0, 0, 255, 255, 99, 99))) == 16
    assert net._mask_prefix(b"") == 32


def test_in_wsl_reads_the_environment(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("WSL_DISTRO_NAME", "Ubuntu")
    assert net.in_wsl() is True
    monkeypatch.delenv("WSL_DISTRO_NAME")
    monkeypatch.setattr(net.sys, "platform", "darwin")
    assert net.in_wsl() is False


def test_addresses_in_wsl_returns_the_reason(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(net, "in_wsl", lambda: True)
    assert net.addresses() == ([], "wsl")
    assert net.local_network() == ([], "wsl")


def test_a_failed_native_call_is_unavailable(monkeypatch: pytest.MonkeyPatch) -> None:
    def boom() -> list[net.Interface]:
        raise OSError("getifaddrs")

    monkeypatch.setattr(net, "in_wsl", lambda: False)
    monkeypatch.setattr(net, "_interfaces", boom)
    assert net.local_network() == ([], "unavailable")
    assert net.addresses() == ([], "unavailable")


def test_no_private_address_is_unavailable(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(net, "in_wsl", lambda: False)
    monkeypatch.setattr(net, "_interfaces", lambda: [_iface("203.0.113.4")])
    assert net.addresses() == ([], "unavailable")


def test_local_hosts_has_no_machine_name_and_no_public_address(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setattr(net, "in_wsl", lambda: False)
    monkeypatch.setattr(net, "_interfaces", lambda: [_iface("192.168.1.20"), _iface("203.0.113.4")])
    monkeypatch.setattr(socket, "gethostname", lambda: "Pedros-Mac.local")
    assert net.local_hosts() == {"127.0.0.1", "localhost", "192.168.1.20"}
    assert net.validate_authority("pedros-mac.local", 47615) is None
    assert net.validate_authority("192.168.1.20", 47615) == "192.168.1.20:47615"


def test_addresses_on_this_machine_are_private_ipv4_only() -> None:
    if sys.platform not in {"darwin", "linux"}:
        pytest.skip("POSIX only")
    found, reason = net.addresses()
    assert reason in {"", "unavailable"}
    assert all(net.is_private(item.address) for item in found)
    # nothing in the answer is a word for the screen (English first: the Desktop translates)
    assert not re.search(
        r"[A-Za-z]", json.dumps([dataclasses.asdict(i) for i in found]).replace('"address"', "")
    )


def test_posix_interfaces_carry_mask_and_flags() -> None:
    if sys.platform not in {"darwin", "linux"}:
        pytest.skip("POSIX only")
    found = net._posix_interfaces()
    lo = next(item for item in found if item.address == "127.0.0.1")
    assert lo.flags & net.IFF_LOOPBACK
    assert lo.prefix == 8
    assert all(0 <= item.prefix <= 32 for item in found)


# --------------------------------------------------------------------------- the suggested address


def _found(*addresses: str) -> list[net.Address]:
    return [net.Address(address=a) for a in addresses]


def test_suggest_only_names_a_listed_address() -> None:
    found = _found("192.168.4.3", "192.168.97.0")
    assert net.suggest(found, "192.168.4.3") == "192.168.4.3"
    assert net.suggest(found, None) is None
    assert net.suggest(found, "10.8.0.5") is None  # the route leaves through a point-to-point link
    assert net.suggest([], "192.168.4.3") is None


def test_ordered_puts_the_suggestion_first_and_drops_nothing() -> None:
    found = _found("192.168.4.3", "192.168.97.0", "192.168.139.3")
    assert net.ordered(found, "192.168.139.3") == _found(
        "192.168.139.3", "192.168.4.3", "192.168.97.0"
    )
    assert net.ordered(found, None) == found
    assert net.ordered(found, "10.0.0.9") == found


def _listing(monkeypatch: pytest.MonkeyPatch, interfaces: list, source: str | None) -> tuple:
    monkeypatch.setattr(net, "in_wsl", lambda: False)
    monkeypatch.setattr(net, "_interfaces", lambda: interfaces)
    monkeypatch.setattr(net, "route_source", lambda: source)
    return net.listing()


def test_a_bridge_that_is_the_real_card_is_listed_and_suggested(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """Linux servers and hypervisors carry the real network on a bridge: never filter by name."""
    found, suggested, reason = _listing(
        monkeypatch,
        [_iface("10.0.0.2", 24, UP, "docker0"), _iface("192.168.1.40", 24, UP, "br0")],
        "192.168.1.40",
    )
    assert suggested == "192.168.1.40" and reason == ""
    assert found == _found("192.168.1.40", "10.0.0.2")


def test_an_address_ending_in_zero_is_valid_in_a_wide_subnet(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    found, suggested, _reason = _listing(
        monkeypatch, [_iface("10.0.1.0", 16, UP, "en0"), _iface("192.168.97.0", 24)], "10.0.1.0"
    )
    assert suggested == "10.0.1.0"
    assert found == _found("10.0.1.0", "192.168.97.0")


def test_without_a_route_every_address_stays_in_numeric_order(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """A home network with no internet has no route out: no suggestion, the list as before."""
    found, suggested, _reason = _listing(
        monkeypatch, [_iface("192.168.139.3", 24), _iface("192.168.4.3", 24)], None
    )
    assert suggested is None
    assert found == _found("192.168.4.3", "192.168.139.3")


def test_a_route_through_an_unserved_interface_suggests_nothing(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    found, suggested, _reason = _listing(
        monkeypatch,
        [_iface("10.8.0.5", 24, UP | net.IFF_POINTOPOINT, "p2p0"), _iface("192.168.1.20", 24)],
        "10.8.0.5",
    )
    assert suggested is None
    assert found == _found("192.168.1.20")


def test_the_suggestion_never_changes_what_is_served_or_admitted(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    interfaces = [_iface("192.168.4.3", 24), _iface("192.168.97.0", 24), _iface("192.168.139.3")]
    found, _suggested, _reason = _listing(monkeypatch, interfaces, "192.168.139.3")
    listed, _reason = net.addresses()
    assert sorted(a.address for a in found) == sorted(a.address for a in listed)
    subnets, _reason = net.local_network()
    assert net.admits("192.168.97.7", subnets) and net.admits("192.168.4.7", subnets)


def test_no_suggestion_is_looked_for_when_nothing_is_served(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    def boom() -> str:
        raise AssertionError("route_source must not run without an address")

    monkeypatch.setattr(net, "in_wsl", lambda: True)
    monkeypatch.setattr(net, "route_source", boom)
    assert net.listing() == ([], None, "wsl")


def test_route_source_asks_the_routing_table_without_sending(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """A UDP connect to the documentation address, then ``getsockname``; ``send`` never runs."""
    calls: list[object] = []

    class FakeSocket:
        def __init__(self, family: int, kind: int) -> None:
            calls.append((family, kind))

        def __enter__(self) -> FakeSocket:
            return self

        def __exit__(self, *_exc: object) -> None:
            calls.append("closed")

        def connect(self, target: tuple[str, int]) -> None:
            calls.append(target)

        def getsockname(self) -> tuple[str, int]:
            return ("192.168.4.3", 50000)

        def send(self, _data: bytes) -> int:  # pragma: no cover - must never run
            raise AssertionError("nothing is sent")

    monkeypatch.setattr(socket, "socket", FakeSocket)
    assert net.route_source() == "192.168.4.3"
    assert calls == [
        (socket.AF_INET, socket.SOCK_DGRAM),
        (net.PROBE_ADDRESS, 9),
        "closed",
    ]
    assert not ipaddress.IPv4Address(net.PROBE_ADDRESS).is_global


@pytest.mark.parametrize("answer", [OSError("no route"), ("0.0.0.0", 0)])
def test_route_source_without_a_route_is_none(
    monkeypatch: pytest.MonkeyPatch, answer: object
) -> None:
    class FakeSocket:
        def __init__(self, *_args: object) -> None:
            pass

        def __enter__(self) -> FakeSocket:
            return self

        def __exit__(self, *_exc: object) -> None:
            pass

        def connect(self, _target: object) -> None:
            if isinstance(answer, OSError):
                raise answer

        def getsockname(self) -> object:
            return answer

    monkeypatch.setattr(socket, "socket", FakeSocket)
    assert net.route_source() is None
