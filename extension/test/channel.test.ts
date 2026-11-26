/**
 * The channel v2 derives, signs and seals exactly what the Python side does: both suites read
 * `contract/vectors/channel-v2.json` and reproduce every value, so a change that only lands on one
 * side fails here instead of on the wire. The session is opaque to the client and is only read.
 */
import { describe, expect, it } from 'vitest'

import {
  authTag,
  deriveKeys,
  deriveKeysFromHash,
  fromHex,
  openSealedToken,
  openWith,
  sealToken,
  sealWith,
  signedText,
  toHex,
  tokenHash,
} from '../src/lib/channel'
import { serverProof } from '../src/lib/pake'
import vectors from '../../contract/vectors/channel-v2.json'

interface Vectors {
  token: string
  ikm: string
  session: { value: string }
  keys: { mac: string; body_c2s: string; body_s2c: string }
  request: {
    device: string
    method: string
    target: string
    counter: number
    plaintext: string
    aad: string
    sealed_hex: string
    tag_message: string
    tag: string
  }
  request_without_body: { method: string; target: string; counter: number; tag_message: string; tag: string }
  response: { aad: string; plaintext: string; sealed_hex: string }
  proof: { client_nonce: string; port: number; channel_nonce: string; value: string; value_without_channel: string }
  sealed_token: { wrap_ikm: string; iv: string; device: string; value_b64: string }
}

const V: Vectors = vectors
const S = V.session.value
const R = V.request
const text = (value: string): Uint8Array => new TextEncoder().encode(value)
const plain = (value: Uint8Array): string => new TextDecoder().decode(value)

describe('channel v2 vectors', () => {
  it('hashes the token the way the server stores it', async () => {
    expect(await tokenHash(V.token)).toBe(V.ikm)
  })

  it('derives the three keys from the token and the session', async () => {
    const keys = await deriveKeys(V.token, S)
    expect(toHex(keys.auth)).toBe(V.keys.mac)
    expect(toHex(keys.c2s)).toBe(V.keys.body_c2s)
    expect(toHex(keys.s2c)).toBe(V.keys.body_s2c)
    const fromHash = await deriveKeysFromHash(V.ikm, S)
    expect(toHex(fromHash.s2c)).toBe(V.keys.body_s2c)
  })

  it('refuses a session that is not 64 lowercase hex digits', async () => {
    await expect(deriveKeys(V.token, S.toUpperCase())).rejects.toThrow('session')
    await expect(deriveKeys(V.token, S.slice(0, 32))).rejects.toThrow('session')
  })

  it('builds the signed text over the raw target with its query', () => {
    expect(signedText('v2', R.method, R.target, R.device, S, R.counter)).toBe(R.aad)
    expect(signedText('v2', 'post', R.target, R.device, S, R.counter)).toBe(R.aad)
    expect(signedText('v2-resp', R.method, R.target, R.device, S, R.counter)).toBe(V.response.aad)
  })

  it('seals the request body exactly like the Python side', async () => {
    const keys = await deriveKeys(V.token, S)
    const sealed = await sealWith(keys.c2s, R.counter, R.aad, text(R.plaintext))
    expect(toHex(sealed)).toBe(R.sealed_hex)
  })

  it('signs a request with a body: the tag covers the sealed length', async () => {
    const keys = await deriveKeys(V.token, S)
    expect(`${R.aad}\n${fromHex(R.sealed_hex).length}`).toBe(R.tag_message)
    expect(await authTag(keys.auth, R.aad, fromHex(R.sealed_hex).length)).toBe(R.tag)
    const swapped = R.target.replace('q=a', 'q=b')
    const other = signedText('v2', R.method, swapped, R.device, S, R.counter)
    expect(await authTag(keys.auth, other, fromHex(R.sealed_hex).length)).not.toBe(R.tag)
    expect(await authTag(keys.auth, R.aad, 0)).not.toBe(R.tag)
  })

  it('signs a request without a body with length 0', async () => {
    const keys = await deriveKeys(V.token, S)
    const G = V.request_without_body
    const signed = signedText('v2', G.method, G.target, R.device, S, G.counter)
    expect(`${signed}\n0`).toBe(G.tag_message)
    expect(await authTag(keys.auth, signed, 0)).toBe(G.tag)
  })

  it('opens the sealed reply with the request counter and the s2c key', async () => {
    const keys = await deriveKeys(V.token, S)
    const body = fromHex(V.response.sealed_hex)
    expect(plain(await openWith(keys.s2c, R.counter, V.response.aad, body))).toBe(V.response.plaintext)
    await expect(openWith(keys.s2c, R.counter + 1, V.response.aad, body)).rejects.toThrow('counter')
    await expect(openWith(keys.c2s, R.counter, V.response.aad, body)).rejects.toThrow()
    await expect(openWith(keys.s2c, R.counter, R.aad, body)).rejects.toThrow()
  })

  it('never opens a request body as a reply', async () => {
    const keys = await deriveKeys(V.token, S)
    await expect(openWith(keys.s2c, R.counter, V.response.aad, fromHex(R.sealed_hex))).rejects.toThrow()
  })

  it('reproduces the /health proof with and without the channel nonce', async () => {
    const P = V.proof
    expect(await serverProof(V.token, P.client_nonce, P.port, P.channel_nonce)).toBe(P.value)
    expect(await serverProof(V.token, P.client_nonce, P.port, '')).toBe(P.value_without_channel)
    expect(await serverProof(V.token, P.client_nonce, P.port)).toBe(P.value_without_channel)
  })

  it('opens the sealed token of the pairing reply with the SPAKE2 key', async () => {
    const T = V.sealed_token
    const key = fromHex(T.wrap_ikm)
    expect(await openSealedToken(key, T.device, T.value_b64)).toBe(V.token)
    expect(await sealToken(key, T.device, V.token, fromHex(T.iv))).toBe(T.value_b64)
    await expect(openSealedToken(key, 'dev_other', T.value_b64)).rejects.toThrow()
    const wrong = new Uint8Array(key)
    wrong[0] ^= 1
    await expect(openSealedToken(wrong, T.device, T.value_b64)).rejects.toThrow()
  })
})
