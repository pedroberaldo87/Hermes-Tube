// Hermes on another computer of the local network (review-022 C-01, A-01, D-01; plan L2.1): the stored connection
// names its host, the client dials that host, `load()` keeps a private IPv4 address and drops anything else, and the
// discovery never scans this computer's ports for a pairing that lives on another one.
import { describe, expect, it } from 'vitest'
import { EXT_PORTS, PLUGIN_ID, extBaseUrl, isLoopback, isPrivateIPv4 } from '../../shared/ids'
import { STORAGE_KEYS } from '../../shared/ext-messages'
import { ExtClient, chromeConnectionStore, type StoredConnection } from '../src/lib/client'
import { serverRound, confirmOf, sameHex } from '../src/lib/pake'
import { uninstallUrl } from '../src/background/uninstall'

const LAN = '192.168.4.3'
const PORT = EXT_PORTS[1]
const CODE = '481516'
const TOKEN = 'tok-lan'

type Seen = { url: URL; method: string; headers: Record<string, string>; body: unknown }

/** A fetch that answers only at one host: everything else is "connection refused". */
function lanNet(handler: (req: Seen) => Promise<{ status?: number; body: unknown }> | { status?: number; body: unknown }) {
  const seen: Seen[] = []
  const fetchImpl = (async (input: RequestInfo | URL, init: RequestInit = {}) => {
    const url = new URL(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url)
    const headers: Record<string, string> = {}
    new Headers(init.headers ?? {}).forEach((v, k) => (headers[k.toLowerCase()] = v))
    const body = typeof init.body === 'string' ? JSON.parse(init.body) : null
    const req = { url, method: (init.method ?? 'GET').toUpperCase(), headers, body }
    seen.push(req)
    if (url.hostname !== LAN || Number(url.port) !== PORT) throw new TypeError('Failed to fetch')
    const res = await handler(req)
    return new Response(JSON.stringify(res.body), { status: res.status ?? 200, headers: { 'Content-Type': 'application/json' } })
  }) as typeof fetch
  return { seen, fetch: fetchImpl }
}

const health = { ok: true, data: { service: PLUGIN_ID, instance: 'inst-lan', pairing_open: true } }

async function seed(conn: Partial<StoredConnection> & Record<string, unknown>): Promise<void> {
  await chromeConnectionStore().save({ port: PORT, token: TOKEN, device_id: 'dev-lan', paired_at: 1, ...conn } as StoredConnection)
}

describe('shared/ids: the address of Hermes', () => {
  it('extBaseUrl keeps loopback by default and builds the address of another computer', () => {
    expect(extBaseUrl(PORT)).toBe(`http://127.0.0.1:${PORT}`)
    expect(extBaseUrl(PORT, LAN)).toBe(`http://${LAN}:${PORT}`)
  })

  it('isPrivateIPv4: only literal 10/8, 172.16/12 and 192.168/16', () => {
    for (const ok of ['10.0.0.1', '10.255.255.254', '172.16.0.1', '172.31.255.1', '192.168.0.1', '192.168.4.3']) {
      expect(isPrivateIPv4(ok), ok).toBe(true)
    }
    const no = ['203.0.113.9', '172.15.0.1', '172.32.0.1', '192.169.0.1', '127.0.0.1', '169.254.1.1', '100.64.0.1', '0.0.0.0',
      'mac.local', 'localhost', '192.168.4', '192.168.4.3.1', '192.168.04.3', '192.168.4.256', '0xc0.168.4.3', '3232236547',
      ' 192.168.4.3', '192.168.4.3 ', '']
    for (const bad of no) expect(isPrivateIPv4(bad), bad).toBe(false)
  })

  it('isLoopback: 127.0.0.1 and localhost only', () => {
    expect(isLoopback('127.0.0.1')).toBe(true)
    expect(isLoopback('localhost')).toBe(true)
    expect(isLoopback(LAN)).toBe(false)
    expect(isLoopback('127.0.0.1.example.com')).toBe(false)
  })
})

describe('load(): what a stored connection may name', () => {
  it('keeps a pairing with Hermes on another computer of the network (host kept)', async () => {
    await seed({ host: LAN })
    const conn = await chromeConnectionStore().load()
    expect(conn).toMatchObject({ host: LAN, port: PORT, token: TOKEN })
  })

  it('drops a pairing that names a public address or a name, with its token', async () => {
    for (const host of ['203.0.113.9', 'mac.local', 'hermes.example.com']) {
      await seed({ host })
      expect(await chromeConnectionStore().load(), host).toBeNull()
      expect(await chrome.storage.local.get(STORAGE_KEYS.connection)).toEqual({})
    }
  })

  it('a connection without host is this computer (127.0.0.1)', async () => {
    await seed({})
    const conn = await chromeConnectionStore().load()
    expect(conn?.host ?? '127.0.0.1').toBe('127.0.0.1')
  })
})

describe('ExtClient on another computer', () => {
  it('the address the browser opens after removal names the pairing host', () => {
    expect(uninstallUrl(PORT, 'dev', 'k', LAN)).toBe(`http://${LAN}:${PORT}/ext/uninstalled?d=dev&k=k`)
    expect(uninstallUrl(PORT, 'dev', 'k')).toBe(`http://127.0.0.1:${PORT}/ext/uninstalled?d=dev&k=k`)
  })

  it('asks the stored host for the proof, never 127.0.0.1', async () => {
    await seed({ host: LAN })
    const net = lanNet((req) => (req.url.pathname === '/health' ? { body: health } : { body: { ok: true, data: {} } }))
    const client = new ExtClient({ fetch: net.fetch, store: chromeConnectionStore(), proofRetryMs: 1 })
    await client.request('GET /ext/state')
    const first = net.seen[0]
    expect(`${first.url.origin}${first.url.pathname}`).toBe(`http://${LAN}:${PORT}/health`)
    expect(net.seen.filter((r) => r.url.hostname !== LAN)).toEqual([])
  })

  it('discover(): with a pairing on another computer, only its host and port, no scan of this computer', async () => {
    await seed({ host: LAN })
    const net = lanNet(() => ({ body: health }))
    const found = await new ExtClient({ fetch: net.fetch, store: chromeConnectionStore() }).discover()
    expect(found.map((s) => [s.host, s.port])).toEqual([[LAN, PORT]])
    expect(net.seen.map((r) => r.url.host)).toEqual([`${LAN}:${PORT}`])
  })

  it('discover(): without a pairing elsewhere, the 10 ports of this computer as before', async () => {
    const net = lanNet(() => ({ body: health }))
    await new ExtClient({ fetch: net.fetch, store: chromeConnectionStore() }).discover()
    expect(net.seen.map((r) => r.url.origin).sort()).toEqual(EXT_PORTS.map((p) => `http://127.0.0.1:${p}`).sort())
  })

  it('pairs with the typed address: PAKE bound to host:port, the connection stores the host', async () => {
    const sessions = new Map<string, Uint8Array>()
    const net = lanNet(async (req) => {
      if (req.url.pathname === '/health') return { body: health }
      const pake = (req.body as { pake: { x?: string; session?: string; confirm?: string } }).pake
      if (pake.x) {
        const r = await serverRound(CODE, pake.x, `${LAN}:${PORT}`)
        if (!r) return { status: 422, body: { ok: false, error: { code: 'invalid', message: 'x' } } }
        sessions.set('s1', r.key)
        return { body: { ok: true, data: { pake: { session: 's1', y: r.yHex, confirm: r.confirm, remaining: 5 } } } }
      }
      const key = sessions.get(pake.session ?? '')
      if (!key || !sameHex(pake.confirm, await confirmOf(key, 'client'))) {
        return { status: 400, body: { ok: false, error: { code: 'invalid_code', message: 'wrong' } } }
      }
      const device = { id: 'dev-lan', name: 'x', created_at: 1, last_seen: null, revoked_at: null, origin: null }
      return { body: { ok: true, data: { device, token: TOKEN, sealed_token: await sealToken(key, TOKEN, device.id) } } }
    })
    const client = new ExtClient({ fetch: net.fetch, store: chromeConnectionStore(), host: LAN, ports: [PORT] })
    const res = await client.pair(CODE, 'Chrome')
    expect(res.ok, JSON.stringify(res)).toBe(true)
    const pairs = net.seen.filter((r) => r.url.pathname === '/pair/complete')
    expect(pairs).toHaveLength(2) // round 2 only goes after the server proved the code for this host:port
    expect(net.seen.filter((r) => r.url.hostname !== LAN)).toEqual([])
    const stored = await chromeConnectionStore().load()
    expect(stored).toMatchObject({ host: LAN, port: PORT, device_id: 'dev-lan' })
    if (res.ok) expect(res.data).toMatchObject({ host: LAN, port: PORT })
  })
})

/** `sealed_token` of the v2 pairing (plan §1.1), so this test holds after the token stops travelling in clear. */
async function sealToken(pakeKey: Uint8Array, token: string, deviceId: string): Promise<string> {
  const base = await crypto.subtle.importKey('raw', pakeKey as BufferSource, 'HKDF', false, ['deriveKey'])
  const key = await crypto.subtle.deriveKey(
    { name: 'HKDF', hash: 'SHA-256', salt: new Uint8Array(0), info: new TextEncoder().encode('hermestube-token-v2') },
    base,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt']
  )
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const enc = new TextEncoder()
  const ct = new Uint8Array(
    await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: enc.encode(deviceId) }, key, enc.encode(token))
  )
  const all = new Uint8Array(iv.length + ct.length)
  all.set(iv)
  all.set(ct, iv.length)
  return btoa(String.fromCharCode(...all))
}

// ------------------------------------------------------------------ texts (review-022 C-10, plan L2.11)

type Fs = { readFileSync(p: string, enc: 'utf8'): string }
const fs = (): Promise<Fs> => import('node:fs' as string) as Promise<Fs>
// the base in a variable: Vite rewrites `new URL(<template>, import.meta.url)` as an asset import
const HERE = import.meta.url
const src = (rel: string) => decodeURIComponent(new URL('../src/', HERE).pathname) + rel

describe('no text says "only this computer" where the local network counts', () => {
  it('popup texts of the address, the search and the unverified server', async () => {
    const f = await fs()
    for (const lang of ['en', 'pt-BR']) {
      const t = JSON.parse(f.readFileSync(src(`locales/${lang}/popup.json`), 'utf8')) as Record<string, string>
      // the invalid-address text shows both forms: another computer of the network and this one
      expect(t.address_invalid, lang).toMatch(/192\.168\.1\.20:47615/)
      expect(t.address_invalid, lang).toMatch(/127\.0\.0\.1:47615/)
      expect(t.another_computer, lang).toBeTruthy()
      for (const key of ['err_ext_endpoint_down', 'err_server_unverified']) {
        expect(t[key], `${lang} ${key}`).not.toMatch(/on this computer|neste computador/)
      }
    }
  })

  it('comments of the client, the pairing and the invitation', async () => {
    const f = await fs()
    const client = f.readFileSync(src('lib/client.ts'), 'utf8')
    const pairing = f.readFileSync(src('background/pairing.ts'), 'utf8')
    const invite = f.readFileSync(src('lib/invite.ts'), 'utf8')
    expect(client).not.toMatch(/Only Hermes on this computer/)
    expect(pairing).not.toMatch(/only listens on loopback/)
    expect(invite).toMatch(/another computer of the local network/)
  })
})
