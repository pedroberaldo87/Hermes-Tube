"""The sealed channel v2: keys, the signed request text, the sealed bodies and the session nonce.

Frozen spec: ``contract/ext-protocol.md`` ("Sealed channel v2") and the vectors in
``contract/vectors/channel-v2.json``, which this module and ``extension/src/lib/channel.ts`` both
reproduce. Pairing stays SPAKE2 over the 6-digit code (``plugin/ext/proof.py``); this module only
seals what travels after it.

- **Session**: the server issues it in ``GET /health`` as 64 lowercase hex digits,
  ``r(12) || t(4, BE, seconds since the server instance started) || HMAC-SHA256(secret,
  "hermestube-session-v2|" || r || t)[:16]``. The secret lives and dies with the server instance.
- **Keys**: HKDF-SHA256 over ``bytes.fromhex(token_hash)`` with the session bytes as salt, one key
  per purpose: ``auth`` signs the request, ``c2s`` seals request bodies, ``s2c`` seals replies.
- **Signed text**: ``"v2\\n" METHOD "\\n" target "\\n" device "\\n" session "\\n" counter``; the
  tag is ``HMAC(auth, text "\\n" len(sealed body))``. The target is the raw request target, query
  included.
- **Sealed body**: ``nonce12 = 4 zero bytes || counter BE64``, then AES-GCM with the text as AAD.
  A reply uses the request's own counter, the ``s2c`` key and ``"v2-resp"`` in the text, so a
  nonce never repeats under one key.
"""

from __future__ import annotations

import base64
import hashlib
import hmac
import os
import re
import struct
from dataclasses import dataclass

try:  # the host installs it (Hermes pins cryptography); without it the channel stays off
    from cryptography.hazmat.primitives import hashes
    from cryptography.hazmat.primitives.ciphers.aead import AESGCM
    from cryptography.hazmat.primitives.kdf.hkdf import HKDF
except ImportError:  # pragma: no cover - a host that dropped it keeps the loopback Bearer path
    hashes = AESGCM = HKDF = None  # type: ignore[assignment]

VERSION = "v2"
RESPONSE_KIND = "v2-resp"
INFO_AUTH = b"hermestube-auth-v2"
INFO_C2S = b"hermestube-body-c2s-v2"
INFO_S2C = b"hermestube-body-s2c-v2"
INFO_TOKEN = b"hermestube-token-v2"
SESSION_LABEL = b"hermestube-session-v2|"
PROOF_LABEL = "hermestube-server-v2"
KEY_LEN = 32
SECRET_LEN = 32
COUNTER_PREFIX = b"\x00\x00\x00\x00"
NONCE_LEN = 12
GCM_TAG_LEN = 16
MAX_COUNTER = 2**53 - 1
MAX_SKIP = 64
WINDOW = 64

_SESSION_RE = re.compile(r"[0-9a-f]{64}")
_TAG_RE = re.compile(r"[0-9a-f]{64}")


class ChannelError(ValueError):
    """A refusal with a reason (logs and tests only; the wire always says ``channel: refused``)."""

    def __init__(self, reason: str):
        super().__init__(reason)
        self.reason = reason


def available() -> bool:
    """Is ``cryptography`` importable? Without it the server never announces the channel."""
    return AESGCM is not None and HKDF is not None and hashes is not None


@dataclass(frozen=True)
class Keys:
    """The three keys of one session."""

    auth: bytes
    c2s: bytes
    s2c: bytes


def token_hash(token: str) -> str:
    """The hex ``sha256`` the server stores for a device; the extension computes the same."""
    if not token:
        raise ChannelError("key")
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


# ------------------------------------------------------------------ session


def valid_session(session: object) -> bool:
    return isinstance(session, str) and bool(_SESSION_RE.fullmatch(session))


def make_session(secret: bytes, t_seconds: int, r: bytes | None = None) -> str:
    """A session nonce for *t_seconds* since the instance started (``r`` random unless given)."""
    if len(secret) != SECRET_LEN or not 0 <= int(t_seconds) < 2**32:
        raise ChannelError("session")
    rand = os.urandom(12) if r is None else r
    if len(rand) != 12:
        raise ChannelError("session")
    t = struct.pack(">I", int(t_seconds))
    mac = hmac.new(secret, SESSION_LABEL + rand + t, hashlib.sha256).digest()[:16]
    return (rand + t + mac).hex()


def session_time(secret: bytes, session: object) -> int | None:
    """The ``t`` of a session this secret issued; ``None`` for any other shape or secret."""
    if not valid_session(session):
        return None
    raw = bytes.fromhex(str(session))
    rand, t, mac = raw[:12], raw[12:16], raw[16:]
    want = hmac.new(secret, SESSION_LABEL + rand + t, hashlib.sha256).digest()[:16]
    if not hmac.compare_digest(mac, want):
        return None
    return int(struct.unpack(">I", t)[0])


# ------------------------------------------------------------------ keys


def _hkdf(ikm: bytes, salt: bytes, info: bytes) -> bytes:
    if not available():  # pragma: no cover - host without cryptography
        raise ChannelError("key")
    return HKDF(algorithm=hashes.SHA256(), length=KEY_LEN, salt=salt, info=info).derive(ikm)


def keys_from_hash(material: str, session: str) -> Keys:
    """The server side: it holds ``token_hash``, not the token, and that is enough."""
    if not isinstance(material, str) or len(material) != 64 or not valid_session(session):
        raise ChannelError("key")
    try:
        ikm = bytes.fromhex(material)
    except ValueError as exc:
        raise ChannelError("key") from exc
    salt = bytes.fromhex(session)
    return Keys(
        auth=_hkdf(ikm, salt, INFO_AUTH),
        c2s=_hkdf(ikm, salt, INFO_C2S),
        s2c=_hkdf(ikm, salt, INFO_S2C),
    )


def derive_keys(token: str, session: str) -> Keys:
    """The client side (tests and reference): the same keys from the token."""
    return keys_from_hash(token_hash(token), session)


# ------------------------------------------------------------------ signed text and tag


def valid_counter(counter: object) -> bool:
    if isinstance(counter, bool) or not isinstance(counter, int):
        return False
    return 0 <= counter <= MAX_COUNTER


def signed_text(
    kind: str, method: str, target: str, device_id: str, session: str, counter: object
) -> str:
    """The text the tag signs and the AEAD binds (``kind`` = ``v2`` or ``v2-resp``)."""
    if kind not in (VERSION, RESPONSE_KIND) or not valid_counter(counter):
        raise ChannelError("auth")
    return "\n".join([kind, method.upper(), target, device_id, session, str(counter)])


def auth_tag(auth_key: bytes, text: str, sealed_len: int) -> str:
    """Hex HMAC over the signed text and the length of the sealed body (0 without one)."""
    if len(auth_key) != KEY_LEN or not isinstance(sealed_len, int) or sealed_len < 0:
        raise ChannelError("key")
    message = f"{text}\n{sealed_len}".encode()
    return hmac.new(auth_key, message, hashlib.sha256).hexdigest()


def same_tag(left: object, right: str) -> bool:
    """Constant-time comparison; only 64 lowercase hex digits can match."""
    if not isinstance(left, str) or not _TAG_RE.fullmatch(left):
        return False
    return hmac.compare_digest(left, right)


# ------------------------------------------------------------------ bodies


def nonce_for(counter: int) -> bytes:
    if not valid_counter(counter):
        raise ChannelError("auth")
    return COUNTER_PREFIX + struct.pack(">Q", counter)


def seal(key: bytes, counter: int, plaintext: bytes, aad: str) -> bytes:
    """``nonce12 || AES-GCM(key, nonce12, plaintext, aad)``."""
    if not available():  # pragma: no cover - host without cryptography
        raise ChannelError("key")
    if len(key) != KEY_LEN:
        raise ChannelError("key")
    nonce = nonce_for(counter)
    return nonce + AESGCM(key).encrypt(nonce, plaintext, aad.encode())


def open_sealed(key: bytes, counter: int, body: bytes, aad: str) -> bytes:
    """The plaintext of a body sealed under *counter* (the authenticated one, from the tag)."""
    if not available():  # pragma: no cover - host without cryptography
        raise ChannelError("key")
    if len(key) != KEY_LEN:
        raise ChannelError("key")
    if len(body) < NONCE_LEN + GCM_TAG_LEN:
        raise ChannelError("short")
    if body[:NONCE_LEN] != nonce_for(counter):
        raise ChannelError("counter")
    try:
        return AESGCM(key).decrypt(body[:NONCE_LEN], body[NONCE_LEN:], aad.encode())
    except Exception as exc:  # InvalidTag and anything the backend raises
        raise ChannelError("bad_tag") from exc


# ------------------------------------------------------------------ /health proof


def server_proof(token_hash_hex: str, client_nonce: str, port: int, channel_nonce: str) -> str:
    """``HMAC(token_hash as text, "hermestube-server-v2|" nonce "|" port "|" channel_nonce)``."""
    message = f"{PROOF_LABEL}|{client_nonce}|{int(port)}|{channel_nonce}".encode()
    return hmac.new(token_hash_hex.encode(), message, hashlib.sha256).hexdigest()


# ------------------------------------------------------------------ pairing, round 2


def _token_key(pake_key: bytes) -> bytes:
    return _hkdf(pake_key, b"", INFO_TOKEN)


def seal_token(pake_key: bytes, token: str, device_id: str, iv: bytes | None = None) -> str:
    """``base64(iv12 || AES-GCM(HKDF(pake_key, "", token-v2), iv12, token, AAD = device_id))``."""
    if not available():  # pragma: no cover - host without cryptography
        raise ChannelError("key")
    nonce = os.urandom(NONCE_LEN) if iv is None else iv
    if len(nonce) != NONCE_LEN:
        raise ChannelError("key")
    sealed = AESGCM(_token_key(pake_key)).encrypt(nonce, token.encode(), device_id.encode())
    return base64.b64encode(nonce + sealed).decode("ascii")


def open_token(pake_key: bytes, value: str, device_id: str) -> str:
    """The client side (tests and reference)."""
    if not available():  # pragma: no cover - host without cryptography
        raise ChannelError("key")
    try:
        raw = base64.b64decode(value, validate=True)
        plain = AESGCM(_token_key(pake_key)).decrypt(
            raw[:NONCE_LEN], raw[NONCE_LEN:], device_id.encode()
        )
    except Exception as exc:  # noqa: BLE001 - any failure is the same refusal
        raise ChannelError("bad_tag") from exc
    return plain.decode()


def new_secret() -> bytes:
    """The 32-byte secret of one server instance."""
    return os.urandom(SECRET_LEN)
