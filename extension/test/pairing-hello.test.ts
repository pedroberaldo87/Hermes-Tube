// The pairing screen says hello: when the first-load tab or the popup opens while the extension is not paired, the
// service worker sends one `GET /health?seen=pairing` (no credential, no device, nothing about the person) to the
// local server it finds the same way it finds the port, so Hermes can move its welcome dialog to the code step.
import { describe, expect, it } from 'vitest'
import { STORAGE_KEYS, type ExtRequests } from '../../shared/ext-messages'
import { EXT_PORTS } from '../../shared/ids'
import { createBackground } from '../src/lib/background'
import { ExtClient, chromeConnectionStore } from '../src/lib/client'
import { BACKGROUND_MODULES } from '../src/lib/registry-background'
import { chromeFake } from './setup-chrome'
import { FakeNet } from './setup-net'

const P = EXT_PORTS
const CONN = { port: P[0], token: 'tok-A', device_id: 'dev-A', paired_at: 1 }

const hellos = (net: FakeNet) => net.requests({ path: '/health' }).filter((r) => r.query.seen === 'pairing')

function world(opts: { retryMs?: number; tries?: number } = {}) {
  const net = new FakeNet()
  const client = new ExtClient({ fetch: net.fetch, store: chromeConnectionStore(), now: () => 42_000 })
  const bg = createBackground({ client, modules: BACKGROUND_MODULES, now: () => 42_000, helloRetryMs: opts.retryMs ?? 5, helloTries: opts.tries })
  bg.start()
  return { net, client, bg }
}

const send = <K extends keyof ExtRequests>(type: K, payload: ExtRequests[K]['req']) =>
  chromeFake().chrome.runtime.sendMessage({ type, payload }) as Promise<unknown>

describe('client: the pairing hello', () => {
  it('one parallel round on the 10 ports: GET /health?seen=pairing, no credential, no device', async () => {
    const net = new FakeNet()
    net.addServer(P[2], { pairingCode: '123456' })
    const client = new ExtClient({ fetch: net.fetch, store: chromeConnectionStore() })

    expect(await client.helloPairing()).toBe('sent')

    const sent = hellos(net)
    expect(sent.map((r) => r.port).sort()).toEqual([...P].sort())
    for (const r of sent) {
      expect(r.method).toBe('GET')
      expect(r.query).toEqual({ seen: 'pairing' })
      expect(r.headers.authorization).toBeUndefined()
      expect(r.body).toBeNull()
    }
    expect(net.maxInflight).toBe(P.length)
  })

  it('tells apart: our server without an open code (closed) and nobody of ours (none)', async () => {
    const net = new FakeNet()
    const client = new ExtClient({ fetch: net.fetch, store: chromeConnectionStore() })
    expect(await client.helloPairing()).toBe('none')
    net.addServer(P[0], { service: 'another-program' })
    expect(await client.helloPairing()).toBe('none')
    net.addServer(P[1], { pairingOpen: false })
    expect(await client.helloPairing()).toBe('closed')
    net.addServer(P[4], { pairingOpen: true })
    expect(await client.helloPairing()).toBe('sent')
  })
})

describe('background: when the pairing screen opens', () => {
  it('not paired: the opening probe says hello once', async () => {
    const { net } = world()
    net.addServer(P[0], { pairingCode: '123456' })
    const st = (await send('conn.status', { probe: true })) as { ok: true; data: { state: string } }
    expect(st.data.state).toBe('unpaired')
    await expect.poll(() => hellos(net).length).toBe(P.length)
    // no retry once a server of ours answered
    await new Promise((r) => setTimeout(r, 40))
    expect(hellos(net)).toHaveLength(P.length)
  })

  it('paired: no hello (the opening probe only reads the state)', async () => {
    await chrome.storage.local.set({ [STORAGE_KEYS.connection]: CONN })
    const { net } = world()
    net.addServer(P[0], { token: 'tok-A', pairingOpen: true })
    await send('conn.status', { probe: true })
    await new Promise((r) => setTimeout(r, 40))
    expect(hellos(net)).toHaveLength(0)
  })

  it('a status read without the probe (a storage change, a tab) never says hello', async () => {
    const { net } = world()
    net.addServer(P[0], { pairingCode: '123456' })
    await send('conn.status', {})
    await new Promise((r) => setTimeout(r, 40))
    expect(hellos(net)).toHaveLength(0)
  })

  it('port not known yet (Hermes still starting the server): a short retry, then it stops', async () => {
    const { net } = world({ retryMs: 10, tries: 3 })
    await send('conn.status', { probe: true })
    await expect.poll(() => hellos(net).length).toBe(P.length * 3)
    await new Promise((r) => setTimeout(r, 60))
    expect(hellos(net)).toHaveLength(P.length * 3)
  })

  it('the retry stops as soon as the server shows up', async () => {
    const { net } = world({ retryMs: 15, tries: 5 })
    await send('conn.status', { probe: true })
    await expect.poll(() => hellos(net).length).toBeGreaterThanOrEqual(P.length)
    net.addServer(P[3], { pairingCode: '123456' })
    await expect.poll(() => hellos(net).filter((r) => r.port === P[3]).length, { timeout: 2000 }).toBeGreaterThanOrEqual(1)
    const after = hellos(net).length
    await new Promise((r) => setTimeout(r, 80))
    expect(hellos(net)).toHaveLength(after)
  })

  it('two screens opening together (popup + tab) share one round', async () => {
    const { net } = world()
    net.addServer(P[0], { pairingCode: '123456' })
    await Promise.all([send('conn.status', { probe: true }), send('conn.status', { probe: true })])
    await expect.poll(() => hellos(net).length).toBe(P.length)
    await new Promise((r) => setTimeout(r, 40))
    expect(hellos(net)).toHaveLength(P.length)
  })

  it('our server with no open code: one round, no retry (nothing would be recorded)', async () => {
    const { net } = world({ retryMs: 5, tries: 4 })
    net.addServer(P[0], { pairingOpen: false })
    await send('conn.status', { probe: true })
    await expect.poll(() => hellos(net).length).toBe(P.length)
    await new Promise((r) => setTimeout(r, 60))
    expect(hellos(net)).toHaveLength(P.length)
  })
})
