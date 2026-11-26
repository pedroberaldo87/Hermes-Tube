"""Sealed channel v2 primitives against the frozen vectors (``contract/vectors/channel-v2.json``).

The extension's suite reads the same file and must reproduce every value; nothing here is typed by
hand except the refusals.
"""

from __future__ import annotations

import base64
import json
from pathlib import Path

import pytest

from plugin.core import secure_channel as sc

V = json.loads(
    (Path(__file__).resolve().parents[1] / "contract/vectors/channel-v2.json").read_text("utf-8")
)
SESSION = V["session"]["value"]
REQ = V["request"]
GET = V["request_without_body"]
RESP = V["response"]


def _keys() -> sc.Keys:
    return sc.keys_from_hash(V["ikm"], SESSION)


def test_the_token_hash_is_the_vector() -> None:
    assert sc.token_hash(V["token"]) == V["ikm"]


def test_the_session_nonce_is_the_vector() -> None:
    secret = bytes.fromhex(V["session"]["server_secret"])
    made = sc.make_session(secret, V["session"]["t_seconds"], bytes.fromhex(V["session"]["r"]))
    assert made == SESSION
    assert sc.session_time(secret, SESSION) == V["session"]["t_seconds"]


def test_a_session_in_another_shape_or_with_another_secret_is_refused() -> None:
    secret = bytes.fromhex(V["session"]["server_secret"])
    flipped = SESSION[:-1] + ("0" if SESSION[-1] != "0" else "1")
    assert sc.session_time(secret, SESSION.upper()) is None
    assert sc.session_time(secret, SESSION[:-2]) is None
    assert sc.session_time(secret, flipped) is None
    assert sc.session_time(bytes(32), SESSION) is None
    assert sc.session_time(secret, 7) is None  # type: ignore[arg-type]


def test_the_three_keys_are_the_vector() -> None:
    keys = _keys()
    assert keys.auth.hex() == V["keys"]["mac"]
    assert keys.c2s.hex() == V["keys"]["body_c2s"]
    assert keys.s2c.hex() == V["keys"]["body_s2c"]
    assert sc.derive_keys(V["token"], SESSION) == keys
    assert len({keys.auth, keys.c2s, keys.s2c}) == 3


def test_the_signed_text_and_the_tag_are_the_vector() -> None:
    text = sc.signed_text(
        "v2", REQ["method"], REQ["target"], REQ["device"], SESSION, REQ["counter"]
    )
    assert text == REQ["aad"]
    sealed_len = len(bytes.fromhex(REQ["sealed_hex"]))
    assert sc.auth_tag(_keys().auth, text, sealed_len) == REQ["tag"]
    assert REQ["tag_message"] == text + "\n" + str(sealed_len)


def test_the_tag_without_a_body_is_the_vector() -> None:
    text = sc.signed_text(
        "v2", GET["method"], GET["target"], REQ["device"], SESSION, GET["counter"]
    )
    assert sc.auth_tag(_keys().auth, text, 0) == GET["tag"]
    assert GET["tag_message"] == text + "\n0"


def test_the_tag_covers_the_raw_query() -> None:
    """L1.3 (A-14, C-08): another query, even an equivalent spelling, is another tag."""
    base = sc.signed_text("v2", "GET", "/ext/feed?a=1", "d", SESSION, 1)
    other = sc.signed_text("v2", "GET", "/ext/feed?a=2", "d", SESSION, 1)
    spelled = sc.signed_text("v2", "GET", "/ext/feed?a=%31", "d", SESSION, 1)
    tags = {sc.auth_tag(_keys().auth, t, 0) for t in (base, other, spelled)}
    assert len(tags) == 3


def test_the_sealed_request_is_the_vector_and_opens() -> None:
    keys = _keys()
    plaintext = REQ["plaintext"].encode()
    sealed = sc.seal(keys.c2s, REQ["counter"], plaintext, REQ["aad"])
    assert sealed.hex() == REQ["sealed_hex"]
    assert sc.open_sealed(keys.c2s, REQ["counter"], sealed, REQ["aad"]) == plaintext


def test_the_sealed_response_is_the_vector_and_opens() -> None:
    keys = _keys()
    aad = sc.signed_text(
        "v2-resp", REQ["method"], REQ["target"], REQ["device"], SESSION, REQ["counter"]
    )
    assert aad == RESP["aad"]
    sealed = sc.seal(keys.s2c, REQ["counter"], RESP["plaintext"].encode(), aad)
    assert sealed.hex() == RESP["sealed_hex"]
    assert sc.open_sealed(keys.s2c, REQ["counter"], sealed, aad) == RESP["plaintext"].encode()


def test_the_response_never_reuses_the_request_key_and_nonce() -> None:
    """A-03: the same nonce under the same key in both directions breaks AES-GCM."""
    keys = _keys()
    req = bytes.fromhex(REQ["sealed_hex"])
    resp = bytes.fromhex(RESP["sealed_hex"])
    assert req[:12] == resp[:12]  # the nonce is the request counter on purpose
    assert keys.c2s != keys.s2c  # so the key must differ
    with pytest.raises(sc.ChannelError):  # a reply sent back as a request never opens
        sc.open_sealed(keys.c2s, REQ["counter"], resp, REQ["aad"])
    with pytest.raises(sc.ChannelError):
        sc.open_sealed(keys.c2s, REQ["counter"], resp, RESP["aad"])


def test_a_body_whose_nonce_is_not_the_header_counter_is_refused() -> None:
    sealed = bytes.fromhex(REQ["sealed_hex"])
    with pytest.raises(sc.ChannelError) as caught:
        sc.open_sealed(_keys().c2s, REQ["counter"] + 1, sealed, REQ["aad"])
    assert caught.value.reason == "counter"


def test_a_tampered_body_or_aad_is_refused() -> None:
    sealed = bytearray(bytes.fromhex(REQ["sealed_hex"]))
    sealed[-1] ^= 1
    with pytest.raises(sc.ChannelError):
        sc.open_sealed(_keys().c2s, REQ["counter"], bytes(sealed), REQ["aad"])
    with pytest.raises(sc.ChannelError):
        sc.open_sealed(
            _keys().c2s,
            REQ["counter"],
            bytes.fromhex(REQ["sealed_hex"]),
            REQ["aad"].replace("%20", "+"),
        )
    with pytest.raises(sc.ChannelError):
        sc.open_sealed(_keys().c2s, REQ["counter"], b"\x00" * 20, REQ["aad"])


def test_the_health_proof_is_the_vector() -> None:
    proof = V["proof"]
    assert proof["channel_nonce"] == SESSION
    got = sc.server_proof(V["ikm"], proof["client_nonce"], proof["port"], SESSION)
    assert got == proof["value"]
    bare = sc.server_proof(V["ikm"], proof["client_nonce"], proof["port"], "")
    assert bare == proof["value_without_channel"]


def test_the_sealed_token_is_the_vector_and_opens() -> None:
    st = V["sealed_token"]
    pake_key = bytes.fromhex(st["wrap_ikm"])
    made = sc.seal_token(pake_key, V["token"], st["device"], bytes.fromhex(st["iv"]))
    assert made == st["value_b64"]
    assert sc.open_token(pake_key, made, st["device"]) == V["token"]
    assert b"tok_" not in base64.b64decode(made)
    with pytest.raises(sc.ChannelError):
        sc.open_token(pake_key, made, "dev_other")


def test_a_random_iv_changes_the_sealed_token() -> None:
    st = V["sealed_token"]
    pake_key = bytes.fromhex(st["wrap_ikm"])
    first = sc.seal_token(pake_key, V["token"], st["device"])
    assert first != sc.seal_token(pake_key, V["token"], st["device"])


@pytest.mark.parametrize("counter", [-1, 2**53, "1", 1.0, True])
def test_a_counter_outside_the_range_is_refused(counter) -> None:
    with pytest.raises(sc.ChannelError):
        sc.signed_text("v2", "GET", "/ext/state", "dev_1", SESSION, counter)


def test_the_largest_counter_is_accepted() -> None:
    assert sc.signed_text("v2", "GET", "/x", "d", SESSION, 2**53 - 1).endswith(str(2**53 - 1))


def test_bad_material_is_refused() -> None:
    with pytest.raises(sc.ChannelError):
        sc.token_hash("")
    with pytest.raises(sc.ChannelError):
        sc.keys_from_hash("abc", SESSION)
    with pytest.raises(sc.ChannelError):
        sc.keys_from_hash("zz" * 32, SESSION)
    with pytest.raises(sc.ChannelError):
        sc.keys_from_hash(V["ikm"], "ab")
    with pytest.raises(sc.ChannelError):
        sc.auth_tag(b"short", REQ["aad"], 0)
    with pytest.raises(sc.ChannelError):
        sc.seal(b"short", 0, b"x", "aad")


def test_same_tag_compares_lowercase_hex_only() -> None:
    assert sc.same_tag(REQ["tag"], REQ["tag"]) is True
    assert sc.same_tag(REQ["tag"].upper(), REQ["tag"]) is False
    assert sc.same_tag(None, REQ["tag"]) is False
