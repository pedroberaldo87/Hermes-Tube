/**
 * The client over the sealed channel v2 (contract/ext-protocol.md), against the fake network that
 * gates and seals like the real server (`setup-net.ts`): the request leaves without the token,
 * signed over the raw target and sealed; the reply is opened under the request's own counter; a
 * channel refusal proves again and repeats once; a pairing that has had the channel never falls
 * back to Bearer, and nothing in clear is accepted where a sealed answer was due.
 */
import { describe, expect, it } from 'vitest'
import { EXT_PORTS } from '../../shared/ids'
import { STORAGE_KEYS } from '../../shared/ext-messages'
import { ExtClient, chromeConnectionStore, type StoredConnection } from '../src/lib/client'
import { EXT_STATE_EXAMPLE } from './contract-examples'
import { chromeFake } from './setup-chrome'
import { FakeNet, type FakeRequest } from './setup-net'
import { storedPairing } from './stored-connection'

const PORT = EXT_PORTS[0]
const TOKEN = 'tok-channel'

async function seed(conn: Partial<StoredConnection> = {}) {
  chromeFake()
  const full: StoredConnection = { port: PORT, token: TOKEN, device_id: 'dev_1', paired_at: 1, ...conn }
  await chrome.storage.local.set({ [STORAGE_KEYS.connection]: full })
  return full
}

function setup(opts: { channel?: boolean } = {}) {
  const net = new FakeNet()
  const server = net.addServer(PORT, { token: TOKEN, deviceId: 'dev_1', ...opts })
  server.route('GET /ext/state', () => ({ body: { ok: true, data: EXT_STATE_EXAMPLE } }))
  return { net, server }
}

function client(net: FakeNet, fetchImpl: typeof fetch = net.fetch) {
  return new ExtClient({ fetch: fetchImpl, store: chromeConnectionStore(), ports: [PORT], proofRetryMs: 1, now: () => 1_000 })
}

const authed = (net: FakeNet): FakeRequest[] => net.log.filter((r) => r.path.startsWith('/ext/'))
const withAuthorization = (net: FakeNet): FakeRequest[] => net.log.filter((r) => r.headers.authorization !== undefined)

describe('sealed channel v2', () => {
  it('signs a request without a body, leaves the token out and marks the pairing channel: 2', async () => {
    await seed()
    const { net } = setup()
    const res = await client(net).request('GET /ext/state', { query: { v: '0.2.2' } })
    expect(res.ok).toBe(true)
    const [req] = authed(net)
    expect(req.via).toMatchObject({ kind: 'channel', token: TOKEN })
    expect(req.target).toBe('/ext/state?v=0.2.2')
    expect(req.headers.authorization).toBeUndefined()
    expect(req.headers['content-type']).toBeUndefined()
    expect(req.rawBody).toBeUndefined()
    expect((await storedPairing())?.channel).toBe(2)
  })

  it('seals a POST body and opens the sealed reply', async () => {
    await seed()
    const { net, server } = setup()
    server.route('POST /ext/queue/{id}/result', (req) => ({ body: { ok: true, data: { got: req.body } } }))
    const res = await client(net).request('POST /ext/queue/{id}/result', { path: { id: 'q1' }, body: { status: 'running' } })
    expect(res).toEqual({ ok: true, data: { got: { status: 'running' } } })
    const [req] = authed(net)
    expect(req.via?.kind).toBe('channel')
    expect(req.headers['content-type']).toBe('application/octet-stream')
    expect(new TextDecoder().decode(req.rawBody)).not.toContain('running')
  })

  it('5 parallel requests answered out of order: 5 ok, one /health', async () => {
    await seed()
    const { net, server } = setup()
    let n = 0
    server.route('GET /ext/state', () => {
      n += 1
      return { body: { ok: true, data: { ...EXT_STATE_EXAMPLE, n } }, delayMs: 60 - n * 10 }
    })
    const c = client(net)
    const all = await Promise.all([0, 1, 2, 3, 4].map(() => c.request('GET /ext/state')))
    expect(all.map((r) => r.ok)).toEqual([true, true, true, true, true])
    expect(new Set(authed(net).map((r) => r.via?.counter)).size).toBe(5)
    expect(net.requests({ path: '/health' })).toHaveLength(1)
    expect(server.channelRefusals).toBe(0)
  })

  it('a server that changes its secret mid-session (restart): ok, with 2 /health', async () => {
    await seed()
    const { net, server } = setup()
    const c = client(net)
    expect((await c.request('GET /ext/state')).ok).toBe(true)
    server.restart()
    const res = await c.request('GET /ext/state')
    expect(res.ok).toBe(true)
    expect(server.channelRefusals).toBe(1)
    expect(net.requests({ path: '/health' })).toHaveLength(2)
    expect(withAuthorization(net)).toEqual([])
  })

  it('a revoked device: unauthorized, without a loop', async () => {
    await seed()
    const { net, server } = setup()
    const c = client(net)
    expect((await c.request('GET /ext/state')).ok).toBe(true)
    server.opts.token = null // Hermes forgot the device: no proof, the gate refuses
    const res = await c.request('GET /ext/state')
    expect(res.ok).toBe(false)
    expect(res.ok ? null : res.error.code).toBe('unauthorized')
    expect((await c.status()).state).toBe('unauthorized')
    expect(authed(net)).toHaveLength(2)
    expect(net.requests({ path: '/health' }).length).toBeLessThanOrEqual(4)
    expect(withAuthorization(net)).toEqual([])
  })

  it('a channel: 2 pairing and a /health without channel: server_unverified, no Authorization', async () => {
    await seed({ channel: 2 })
    const { net } = setup({ channel: false })
    const res = await client(net).request('GET /ext/state')
    expect(res.ok ? null : res.error.reason).toBe('server_unverified')
    expect(authed(net)).toEqual([])
    expect(withAuthorization(net)).toEqual([])
  })

  it('a channel stripped from /health on the way: the proof fails, no Authorization', async () => {
    await seed()
    const { net } = setup()
    const strip = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const res = await net.fetch(input, init)
      if (!String(input).includes('/health')) return res
      const body = (await res.json()) as { data: Record<string, unknown> }
      delete body.data.channel
      return new Response(JSON.stringify(body), { status: res.status, headers: { 'content-type': 'application/json' } })
    }) as typeof fetch
    const res = await client(net, strip).request('GET /ext/state')
    expect(res.ok ? null : res.error.reason).toBe('server_unverified')
    expect(authed(net)).toEqual([])
    expect(withAuthorization(net)).toEqual([])
  })

  it('a 2xx in clear on an authenticated route: internal', async () => {
    await seed()
    const { net, server } = setup()
    server.route('GET /ext/state', () => ({ body: { ok: true, data: EXT_STATE_EXAMPLE }, unsealed: true }))
    const res = await client(net).request('GET /ext/state')
    expect(res.ok ? null : res.error.code).toBe('internal')
    expect((await storedPairing())?.channel).toBeUndefined()
  })

  it('a sealed reply that does not open: internal, not "Hermes is closed"', async () => {
    await seed()
    const { net } = setup()
    const tamper = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const res = await net.fetch(input, init)
      if (!res.headers.get('x-htbox-sealed')) return res
      const bytes = new Uint8Array(await res.arrayBuffer())
      bytes[bytes.length - 1] ^= 1
      return new Response(bytes, { status: res.status, headers: res.headers })
    }) as typeof fetch
    const res = await client(net, tamper).request('GET /ext/state')
    expect(res.ok ? null : res.error.code).toBe('internal')
    expect((await storedPairing())?.status?.state).toBe('error')
  })

  it('a loopback pairing from before the channel, on a server without it: still Bearer', async () => {
    await seed()
    const { net } = setup({ channel: false })
    const res = await client(net).request('GET /ext/state')
    expect(res.ok).toBe(true)
    expect(authed(net)[0].via).toEqual({ kind: 'bearer', token: TOKEN })
  })
})

describe('pairing round 2 with the sealed token', () => {
  it('the token never travels in clear; the client opens it with the SPAKE2 key', async () => {
    chromeFake()
    const net = new FakeNet()
    net.addServer(PORT, { pairingCode: '123456', issuedToken: 'tok_issued_secret', deviceId: 'dev_1' })
    const seen: string[] = []
    const spy = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const res = await net.fetch(input, init)
      if (String(input).includes('/pair/complete')) seen.push(await res.clone().text())
      return res
    }) as typeof fetch
    const res = await client(net, spy).pair('123456')
    expect(res.ok).toBe(true)
    expect(seen).toHaveLength(2)
    expect(seen.join('')).not.toContain('tok_issued_secret')
    expect(seen[1]).toContain('sealed_token')
    const stored = await storedPairing()
    expect(stored?.token).toBe('tok_issued_secret')
    expect(stored?.channel).toBe(2)
  })

  it('a token in clear from this computer (a server without the cipher) is still taken', async () => {
    chromeFake()
    const net = new FakeNet()
    net.addServer(PORT, { pairingCode: '123456', issuedToken: 'tok_clear', clearPairToken: true, channel: false })
    const res = await client(net).pair('123456')
    expect(res.ok).toBe(true)
    const stored = await storedPairing()
    expect(stored?.token).toBe('tok_clear')
    expect(stored?.channel).toBeUndefined()
  })
})
