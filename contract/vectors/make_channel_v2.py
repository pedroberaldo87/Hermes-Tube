"""Frozen test vectors for the sealed channel v2 (``contract/ext-protocol.md``).

Run once to write ``channel-v2.json``; both test suites (Python and the extension) read
that file and must reproduce every value. Never edit the JSON by hand: change the spec,
this script and both sides together.
"""

from __future__ import annotations

import base64
import hashlib
import hmac
import json
import struct
from pathlib import Path

from cryptography.hazmat.primitives import hashes
from cryptography.hazmat.primitives.ciphers.aead import AESGCM
from cryptography.hazmat.primitives.kdf.hkdf import HKDF

OUT = Path(__file__).with_name("channel-v2.json")


def hkdf(ikm: bytes, salt: bytes, info: str) -> bytes:
    return HKDF(algorithm=hashes.SHA256(), length=32, salt=salt, info=info.encode()).derive(ikm)


def signed(kind: str, method: str, target: str, device: str, session: str, counter: int) -> str:
    return "\n".join([kind, method.upper(), target, device, session, str(counter)])


def main() -> None:
    token = "tok_" + "a1" * 16
    token_hash = hashlib.sha256(token.encode()).hexdigest()
    ikm = bytes.fromhex(token_hash)

    secret = bytes(range(32))
    r = bytes.fromhex("00112233445566778899aabb")
    t = struct.pack(">I", 42)
    mac = hmac.new(secret, b"hermestube-session-v2|" + r + t, hashlib.sha256).digest()[:16]
    session = (r + t + mac).hex()

    salt = bytes.fromhex(session)
    k_auth = hkdf(ikm, salt, "hermestube-auth-v2")
    k_c2s = hkdf(ikm, salt, "hermestube-body-c2s-v2")
    k_s2c = hkdf(ikm, salt, "hermestube-body-s2c-v2")

    device = "dev_0123456789abcdef"
    method, target, counter = "POST", "/ext/folders?q=a%20b%7C%C3%A7", 7
    plaintext = b'{"name":"Weekend"}'
    nonce = b"\x00\x00\x00\x00" + struct.pack(">Q", counter)
    aad_req = signed("v2", method, target, device, session, counter)
    sealed_req = nonce + AESGCM(k_c2s).encrypt(nonce, plaintext, aad_req.encode())
    tag_message = aad_req + "\n" + str(len(sealed_req))
    tag = hmac.new(k_auth, tag_message.encode(), hashlib.sha256).hexdigest()

    get_target = "/ext/state?v=0.2.2&b=abc"
    get_message = signed("v2", "GET", get_target, device, session, 8) + "\n0"
    get_tag = hmac.new(k_auth, get_message.encode(), hashlib.sha256).hexdigest()

    reply = b'{"ok":true,"data":{"id":"f1"}}'
    aad_resp = signed("v2-resp", method, target, device, session, counter)
    sealed_resp = nonce + AESGCM(k_s2c).encrypt(nonce, reply, aad_resp.encode())

    client_nonce = "c" * 32
    port = 47615
    proof = hmac.new(
        token_hash.encode(),
        f"hermestube-server-v2|{client_nonce}|{port}|{session}".encode(),
        hashlib.sha256,
    ).hexdigest()
    proof_no_channel = hmac.new(
        token_hash.encode(), f"hermestube-server-v2|{client_nonce}|{port}|".encode(), hashlib.sha256
    ).hexdigest()

    pake_key = hashlib.sha256(b"fixed pake key for vectors").digest()
    k_wrap = hkdf(pake_key, b"", "hermestube-token-v2")
    iv = bytes.fromhex("0f0e0d0c0b0a090807060504")
    sealed_token = base64.b64encode(
        iv + AESGCM(k_wrap).encrypt(iv, token.encode(), device.encode())
    )

    data = {
        "spec": "contract/ext-protocol.md#sealed-channel-v2",
        "token": token,
        "ikm": token_hash,  # sha256(token) hex: the HKDF input
        "session": {
            "server_secret": secret.hex(),
            "r": r.hex(),
            "t_seconds": 42,
            "value": session,
        },
        "keys": {"mac": k_auth.hex(), "body_c2s": k_c2s.hex(), "body_s2c": k_s2c.hex()},
        "request": {
            "device": device,
            "method": method,
            "target": target,
            "counter": counter,
            "plaintext": plaintext.decode(),
            "aad": aad_req,
            "sealed_hex": sealed_req.hex(),
            "tag_message": tag_message,
            "tag": tag,
        },
        "request_without_body": {
            "method": "GET",
            "target": get_target,
            "counter": 8,
            "tag_message": get_message,
            "tag": get_tag,
        },
        "response": {"aad": aad_resp, "plaintext": reply.decode(), "sealed_hex": sealed_resp.hex()},
        "proof": {
            "client_nonce": client_nonce,
            "port": port,
            "channel_nonce": session,
            "value": proof,
            "value_without_channel": proof_no_channel,
        },
        "sealed_token": {
            "wrap_ikm": pake_key.hex(),  # the SPAKE2 key the token is sealed with
            "iv": iv.hex(),
            "device": device,
            "value_b64": sealed_token.decode(),
        },
    }
    OUT.write_text(json.dumps(data, indent=2) + "\n")


if __name__ == "__main__":
    main()
