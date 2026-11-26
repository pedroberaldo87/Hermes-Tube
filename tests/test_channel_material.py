"""The server side of the channel: the device and the hash its keys derive from."""

from __future__ import annotations

from pathlib import Path

import pytest

from tube_pkg.core import db as core_db
from tube_pkg.core import devices as DV
from tube_pkg.core import secure_channel as sc


class FakeSettings:
    def __init__(self) -> None:
        self.values: dict[str, object] = {}

    def get(self, key: str, default: object = None) -> object:
        return self.values.get(key, default)

    def set(self, key: str, value: object) -> None:
        self.values[key] = value


class FakeClock:
    def now(self) -> int:
        return 1_700_000_000

    def __call__(self) -> int:
        return self.now()


@pytest.fixture
def auth(tmp_path: Path):
    db = core_db.build(path=str(tmp_path / "devices.db"))
    built = DV.build(db=db, settings=FakeSettings(), clock=FakeClock())
    yield built
    db.close()


def test_channel_material_matches_the_token_hash(auth) -> None:
    paired = auth.start_pairing()
    device = auth.complete_pairing(paired.code, "Chrome")
    found = auth.channel_material(device.device.id)
    assert found is not None
    stored, material = found
    assert stored.id == device.device.id
    assert material == sc.token_hash(device.token)


def test_unknown_device_has_no_material(auth) -> None:
    assert auth.channel_material("dev_does_not_exist") is None
    assert auth.channel_material("") is None
    assert auth.channel_material(None) is None


def test_revoked_device_has_no_material(auth) -> None:
    paired = auth.start_pairing()
    device = auth.complete_pairing(paired.code, "Chrome")
    assert auth.revoke(device.device.id) is True
    assert auth.channel_material(device.device.id) is None


def test_two_devices_derive_different_keys(auth) -> None:
    first = auth.complete_pairing(auth.start_pairing().code, "Chrome")
    second = auth.complete_pairing(auth.start_pairing().code, "Edge")
    nonce = "ab" * 32
    one = auth.channel_material(first.device.id)
    two = auth.channel_material(second.device.id)
    assert one is not None and two is not None
    assert sc.keys_from_hash(one[1], nonce) != sc.keys_from_hash(two[1], nonce)


def test_reading_the_material_never_touches_last_seen(auth) -> None:
    """L1.5 (F-09): ``last_seen`` moves only in ``touch``, after the channel checked the tag."""
    device = auth.complete_pairing(auth.start_pairing().code, "Chrome")
    auth.db.execute("UPDATE devices SET last_seen = NULL WHERE id = ?", (device.device.id,))
    assert auth.channel_material(device.device.id) is not None
    row = auth.db.query_one("SELECT last_seen FROM devices WHERE id = ?", (device.device.id,))
    assert row["last_seen"] is None
    auth.touch(device.device.id)
    row = auth.db.query_one("SELECT last_seen FROM devices WHERE id = ?", (device.device.id,))
    assert row["last_seen"] == 1_700_000_000
