/**
 * The sealed channel v2, extension side (contract/ext-protocol.md, "Sealed channel v2").
 *
 * Pairing already proves the code without sending it (`pake.ts`). This is what comes after: the
 * bodies and the token stop travelling in clear. Three keys (auth, body client-to-server, body
 * server-to-client) derive from `sha256(token)` plus the session the server issues on `GET /health`,
 * so nothing new is stored and a sniffed packet without the token derives nothing. The session is
 * opaque here: only the server can tell a live one from a stale one.
 *
 * Every seal is bound with AAD to the text the tag signs (method, raw target with its query,
 * device, session, counter), and a reply is sealed under the request's own counter with the s2c key,
 * so replies may arrive in any order and never reuse a (key, nonce) pair of a request.
 *
 * The Python side is `plugin/core/secure_channel.py`; `extension/test/channel.test.ts` reproduces
 * `contract/vectors/channel-v2.json`, so a change on one side breaks the other's test instead of the
 * wire.
 */

export const CHANNEL_VERSION = 2
const INFO_AUTH = 'hermestube-auth-v2'
const INFO_C2S = 'hermestube-body-c2s-v2'
const INFO_S2C = 'hermestube-body-s2c-v2'
const INFO_TOKEN = 'hermestube-token-v2'
const KEY_LEN = 32
const IV_LEN = 12
const TAG_LEN = 16
/** the session the server issues: 64 lowercase hex digits */
export const SESSION_RE = /^[0-9a-f]{64}$/
export const MAX_COUNTER = Number.MAX_SAFE_INTEGER

export const DEVICE_HEADER = 'X-HTBox-Device'
export const SESSION_HEADER = 'X-HTBox-Session'
export const COUNTER_HEADER = 'X-HTBox-Counter'
export const TAG_HEADER = 'X-HTBox-Auth'
export const SEALED_HEADER = 'X-HTBox-Sealed'
/** the value of `X-HTBox-Sealed` on a sealed reply */
export const SEALED_VALUE = '2'
/** the single answer of every channel failure, in clear (401) */
export const CHANNEL_REFUSED = 'channel: refused'

export interface Keys {
  auth: Uint8Array
  c2s: Uint8Array
  s2c: Uint8Array
}

const encoder = new TextEncoder()

/** A plain `ArrayBuffer` view of the bytes, which is what WebCrypto accepts without a cast fight. */
export function bufferOf(bytes: Uint8Array): ArrayBuffer {
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer
}

export function toHex(bytes: Uint8Array): string {
  let out = ''
  for (const byte of bytes) out += byte.toString(16).padStart(2, '0')
  return out
}

export function fromHex(hex: string): Uint8Array {
  if (hex.length % 2 !== 0 || /[^0-9a-f]/i.test(hex)) throw new Error('channel: bad hex')
  const out = new Uint8Array(hex.length / 2)
  for (let i = 0; i < out.length; i += 1) out[i] = Number.parseInt(hex.slice(i * 2, i * 2 + 2), 16)
  return out
}

/** `sha256(token)` in hex: what the server stores, and the material the keys come from. */
export async function tokenHash(token: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', encoder.encode(token))
  return toHex(new Uint8Array(digest))
}

async function hkdf(material: Uint8Array, salt: Uint8Array, info: string): Promise<Uint8Array> {
  const base = await crypto.subtle.importKey('raw', bufferOf(material), 'HKDF', false, ['deriveBits'])
  const bits = await crypto.subtle.deriveBits(
    { name: 'HKDF', hash: 'SHA-256', salt: bufferOf(salt), info: bufferOf(encoder.encode(info)) },
    base,
    KEY_LEN * 8,
  )
  return new Uint8Array(bits)
}

/** The three keys of a session, from the stored `token_hash` (hex) and the session the server issued. */
export async function deriveKeysFromHash(hashHex: string, session: string): Promise<Keys> {
  if (!SESSION_RE.test(session)) throw new Error('channel: bad session')
  const salt = fromHex(session)
  const material = fromHex(hashHex)
  return {
    auth: await hkdf(material, salt, INFO_AUTH),
    c2s: await hkdf(material, salt, INFO_C2S),
    s2c: await hkdf(material, salt, INFO_S2C),
  }
}

export async function deriveKeys(token: string, session: string): Promise<Keys> {
  return deriveKeysFromHash(await tokenHash(token), session)
}

function checkCounter(counter: number): void {
  if (!Number.isSafeInteger(counter) || counter < 0 || counter > MAX_COUNTER) {
    throw new Error('channel: bad counter')
  }
}

/** `4 zero bytes || counter (64-bit big-endian)`: the IV of both the request body and its reply. */
export function counterNonce(counter: number): Uint8Array {
  checkCounter(counter)
  const head = new Uint8Array(IV_LEN)
  new DataView(head.buffer).setBigUint64(4, BigInt(counter), false)
  return head
}

/**
 * The signed text `S`: `kind \n METHOD \n target \n device \n session \n counter`. `kind` is `v2` for a
 * request (tag and body AAD) and `v2-resp` for the reply's AAD. `target` is the raw path with query.
 */
export function signedText(
  kind: 'v2' | 'v2-resp',
  method: string,
  target: string,
  device: string,
  session: string,
  counter: number,
): string {
  checkCounter(counter)
  return [kind, method.toUpperCase(), target, device, session, String(counter)].join('\n')
}

async function hmac(key: Uint8Array, message: Uint8Array): Promise<string> {
  const base = await crypto.subtle.importKey('raw', bufferOf(key), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  const tag = await crypto.subtle.sign('HMAC', base, bufferOf(message))
  return toHex(new Uint8Array(tag))
}

/** `X-HTBox-Auth`: hex HMAC over `S + "\n" + length of the sealed body (0 without one)`. */
export async function authTag(authKey: Uint8Array, signed: string, sealedLength: number): Promise<string> {
  return hmac(authKey, encoder.encode(`${signed}\n${sealedLength}`))
}

/** `nonce12 || AES-GCM(key, nonce12, plaintext, AAD = aad)`; the counter is the one of the request. */
export async function sealWith(key: Uint8Array, counter: number, aad: string, plaintext: Uint8Array): Promise<Uint8Array> {
  const iv = counterNonce(counter)
  const k = await crypto.subtle.importKey('raw', bufferOf(key), 'AES-GCM', false, ['encrypt'])
  const sealed = new Uint8Array(
    await crypto.subtle.encrypt(
      { name: 'AES-GCM', iv: bufferOf(iv), additionalData: bufferOf(encoder.encode(aad)) },
      k,
      bufferOf(plaintext),
    ),
  )
  const out = new Uint8Array(iv.length + sealed.length)
  out.set(iv, 0)
  out.set(sealed, iv.length)
  return out
}

/**
 * Opens what `sealWith` sealed, only under `counter`: a reply carrying any other counter than the
 * request it answers is refused before decrypting.
 */
export async function openWith(key: Uint8Array, counter: number, aad: string, body: Uint8Array): Promise<Uint8Array> {
  if (body.length < IV_LEN + TAG_LEN) throw new Error('channel: short body')
  const iv = body.slice(0, IV_LEN)
  if (toHex(iv) !== toHex(counterNonce(counter))) throw new Error('channel: wrong counter')
  const k = await crypto.subtle.importKey('raw', bufferOf(key), 'AES-GCM', false, ['decrypt'])
  return new Uint8Array(
    await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: bufferOf(iv), additionalData: bufferOf(encoder.encode(aad)) },
      k,
      bufferOf(body.slice(IV_LEN)),
    ),
  )
}

/** The key that wraps the token in the pairing reply: HKDF of the SPAKE2 session key, empty salt. */
export function tokenWrapKey(pakeKey: Uint8Array): Promise<Uint8Array> {
  return hkdf(pakeKey, new Uint8Array(0), INFO_TOKEN)
}

function fromBase64(text: string): Uint8Array {
  const bin = atob(text)
  const out = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i += 1) out[i] = bin.charCodeAt(i)
  return out
}

function toBase64(bytes: Uint8Array): string {
  let bin = ''
  for (const byte of bytes) bin += String.fromCharCode(byte)
  return btoa(bin)
}

/**
 * The token of pairing round 2: `sealed_token = base64(iv12 || AES-GCM(wrap key, iv12, token, AAD =
 * device id))`. Throws when it does not open (another key, another device, tampered bytes).
 */
export async function openSealedToken(pakeKey: Uint8Array, deviceId: string, sealedB64: string): Promise<string> {
  const raw = fromBase64(sealedB64)
  if (raw.length < IV_LEN + TAG_LEN) throw new Error('channel: short token')
  const key = await crypto.subtle.importKey('raw', bufferOf(await tokenWrapKey(pakeKey)), 'AES-GCM', false, ['decrypt'])
  const plain = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: bufferOf(raw.slice(0, IV_LEN)), additionalData: bufferOf(encoder.encode(deviceId)) },
    key,
    bufferOf(raw.slice(IV_LEN)),
  )
  return new TextDecoder().decode(plain)
}

/** Server side of `openSealedToken` (only for the test servers: the real one is plugin/ext/pair.py). */
export async function sealToken(pakeKey: Uint8Array, deviceId: string, token: string, iv?: Uint8Array): Promise<string> {
  const nonce = iv ?? crypto.getRandomValues(new Uint8Array(IV_LEN))
  const key = await crypto.subtle.importKey('raw', bufferOf(await tokenWrapKey(pakeKey)), 'AES-GCM', false, ['encrypt'])
  const sealed = new Uint8Array(
    await crypto.subtle.encrypt(
      { name: 'AES-GCM', iv: bufferOf(nonce), additionalData: bufferOf(encoder.encode(deviceId)) },
      key,
      bufferOf(encoder.encode(token)),
    ),
  )
  const out = new Uint8Array(nonce.length + sealed.length)
  out.set(nonce, 0)
  out.set(sealed, nonce.length)
  return toBase64(out)
}

/** A fresh session as a test server issues one (the real server's is `r || t || HMAC`). */
export function newSession(): string {
  return toHex(crypto.getRandomValues(new Uint8Array(32)))
}
