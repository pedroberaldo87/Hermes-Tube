// Removing the extension tells Hermes, and pairing again replaces the old pairing:
//   - background/uninstall: while paired, the browser keeps `http://127.0.0.1:<port>/ext/uninstalled?d=&k=` as the
//     address to open after removal (`chrome.runtime.setUninstallURL`), with a key from `POST /ext/uninstall-key`;
//     asked when the service worker starts paired, when it pairs and when the port changes; cleared on unpairing;
//   - background/pairing: a new pairing sends `POST /ext/unpair` with the previous token, without waiting for it and
//     without touching the new credential.
import { describe, expect, it } from 'vitest'
import type { Envelope } from '../../shared/api-types'
import { STORAGE_KEYS, type ConnectionStatus, type ExtRequests } from '../../shared/ext-messages'
import { EXT_PORTS } from '../../shared/ids'
import { createPairing } from '../src/background/pairing'
import { createUninstall, ROUTES, uninstallUrl } from '../src/background/uninstall'
import { createBackground, type BackgroundModule } from '../src/lib/background'
import { ExtClient, chromeConnectionStore, memoryConnectionStore, type StoredConnection } from '../src/lib/client'
import { BACKGROUND_MODULES } from '../src/lib/registry-background'
import { UNAUTHENTICATED_ROUTES } from '../src/lib/routes'
import { EXT_STATE_EXAMPLE } from './contract-examples'
import { chromeFake } from './setup-chrome'
import { FakeNet, errorBody, type FakeServer } from './setup-net'
import { rawConnection, storedPairing } from './stored-connection'

const PORT = EXT_PORTS[1]
const OTHER_PORT = EXT_PORTS[4]
const CODE = '481516'
const TOKEN = 'tok_new_pairing_0123456789abcdefghijklmnopq'
const OLD_TOKEN = 'tok_old_pairing_0123456789abcdefghijklmnopq'
const KEY = 'k3y_only_disconnects_this_device_0123456'

/** fake `sync.now` (the real one opens a tab) */
const syncProbe: BackgroundModule = {
  MODULE: 'background/sync',
  ROUTES: [],
  REAL_ROUTES: [],
  MESSAGES: ['sync.now'],
  register(ctx) {
    ctx.router.on('sync.now', () => ({ started: true }))
  }
}

function server(net: FakeNet, port: number, opts: Parameters<FakeNet['addServer']>[1]): FakeServer {
  const s = net.addServer(port, opts)
  let n = 0
  s.route('GET /ext/state', () => ({ body: { ok: true, data: EXT_STATE_EXAMPLE } }))
  s.route('POST /ext/unpair', () => ({ body: { ok: true, data: { revoked: true } } }))
  s.route('POST /ext/uninstall-key', () => ({ body: { ok: true, data: { key: `${KEY}${n++ ? n : ''}`.slice(0, 64) } } }))
  return s
}

async function storeConnection(conn: Partial<StoredConnection> = {}): Promise<void> {
  await chrome.storage.local.set({
    [STORAGE_KEYS.connection]: { port: PORT, token: TOKEN, device_id: 'dev_1', paired_at: 1, ...conn }
  })
}

function start(net: FakeNet, opts: { previous?: boolean } = {}) {
  const client = new ExtClient({ fetch: net.fetch, store: chromeConnectionStore() })
  const pairing = createPairing({
    firstSyncDelayMs: 0,
    deviceName: () => 'Chrome — macOS',
    clientFor: (ports) => new ExtClient({ fetch: net.fetch, store: chromeConnectionStore(), ports }),
    previousClient: opts.previous === false ? undefined : (conn) => new ExtClient({ fetch: net.fetch, store: memoryConnectionStore(conn) })
  })
  const bg = createBackground({ client, modules: [pairing, createUninstall(), syncProbe] })
  bg.start()
  return bg
}

const send = <K extends keyof ExtRequests>(type: K, payload: ExtRequests[K]['req']) =>
  chromeFake().chrome.runtime.sendMessage({ type, payload }) as Promise<Envelope<ExtRequests[K]['res']>>

/** Waits until `check` passes (never a fixed number of turns). */
async function until(check: () => void, ms = 8000): Promise<void> {
  const end = Date.now() + ms
  for (;;) {
    try {
      check()
      return
    } catch (e) {
      if (Date.now() > end) throw e
      await new Promise((r) => setTimeout(r, 5))
    }
  }
}

const keyRequests = (net: FakeNet) => net.requests({ method: 'POST', path: '/ext/uninstall-key' })
const lastUrl = () => chromeFake().uninstallUrls.at(-1)

describe('the address the browser opens after removing the extension', () => {
  it('is in the contract and registered as a background module', () => {
    expect(ROUTES).toEqual(['POST /ext/uninstall-key', 'GET /ext/uninstalled'])
    expect(UNAUTHENTICATED_ROUTES).toContain('GET /ext/uninstalled')
    expect(UNAUTHENTICATED_ROUTES).not.toContain('POST /ext/uninstall-key')
    expect(BACKGROUND_MODULES.map((m) => m.MODULE)).toContain('background/uninstall')
    expect(uninstallUrl(47616, 'dev_a b', 'k+/=')).toBe('http://127.0.0.1:47616/ext/uninstalled?d=dev_a%20b&k=k%2B%2F%3D')
  })

  it('a service worker that starts paired asks for a key and registers the address', async () => {
    const net = new FakeNet()
    server(net, PORT, { token: TOKEN, deviceId: 'dev_1' })
    await storeConnection()
    start(net)
    await until(() => expect(lastUrl()).toBe(`http://127.0.0.1:${PORT}/ext/uninstalled?d=dev_1&k=${KEY}`))
    const [req] = keyRequests(net)
    expect(req.via).toMatchObject({ kind: 'channel', token: TOKEN })
    expect(req.port).toBe(PORT)
  })

  it('not paired: nothing is asked and nothing registered', async () => {
    const net = new FakeNet()
    server(net, PORT, { token: TOKEN, deviceId: 'dev_1' })
    start(net)
    await chromeFake().flush()
    await new Promise((r) => setTimeout(r, 20))
    expect(keyRequests(net)).toHaveLength(0)
    expect(chromeFake().uninstallUrls).toEqual([])
  })

  it('pairing registers the address of the new pairing', async () => {
    const net = new FakeNet()
    server(net, PORT, { pairingCode: CODE, issuedToken: TOKEN, deviceId: 'dev_new' })
    start(net)
    const res = await send('pair.submit', { code: CODE })
    expect(res.ok).toBe(true)
    await until(() => expect(lastUrl()).toBe(`http://127.0.0.1:${PORT}/ext/uninstalled?d=dev_new&k=${KEY}`))
    expect(keyRequests(net)[0].via).toMatchObject({ kind: 'channel', token: TOKEN })
  })

  it('a new port asks for a new key and registers the new address', async () => {
    const net = new FakeNet()
    server(net, PORT, { token: TOKEN, deviceId: 'dev_1' })
    server(net, OTHER_PORT, { token: TOKEN, deviceId: 'dev_1' })
    await storeConnection()
    start(net)
    await until(() => expect(keyRequests(net)).toHaveLength(1))
    // Hermes moved: the client stores the port it found
    await storeConnection({ port: OTHER_PORT })
    await until(() => expect(lastUrl()).toMatch(new RegExp(`^http://127\\.0\\.0\\.1:${OTHER_PORT}/ext/uninstalled\\?d=dev_1&k=`)))
    expect(keyRequests(net).at(-1)?.port).toBe(OTHER_PORT)
  })

  it('a key asked at the old port is never registered under the new address', async () => {
    const net = new FakeNet()
    server(net, PORT, { token: TOKEN, deviceId: 'dev_1' }).route('POST /ext/uninstall-key', async () => {
      // Hermes moved while this key was being made
      await storeConnection({ port: OTHER_PORT })
      return { body: { ok: true, data: { key: 'k3y_from_the_old_port_0123456789abcdef' } } }
    })
    server(net, OTHER_PORT, { token: TOKEN, deviceId: 'dev_1' })
    await storeConnection()
    start(net)
    await until(() => expect(lastUrl()).toMatch(new RegExp(`^http://127\\.0\\.0\\.1:${OTHER_PORT}/ext/uninstalled\\?d=dev_1&k=`)))
    expect(chromeFake().uninstallUrls.some((u) => u.includes('k3y_from_the_old_port'))).toBe(false)
    expect(keyRequests(net).at(-1)?.port).toBe(OTHER_PORT)
  })

  it('a status-only change of the connection asks nothing', async () => {
    const net = new FakeNet()
    server(net, PORT, { token: TOKEN, deviceId: 'dev_1' })
    await storeConnection()
    start(net)
    await until(() => expect(keyRequests(net)).toHaveLength(1))
    await storeConnection({ status: { state: 'connected', last_ok_at: 5, error: null } })
    await chromeFake().flush()
    await new Promise((r) => setTimeout(r, 20))
    expect(keyRequests(net)).toHaveLength(1)
  })

  it('unpairing clears the address', async () => {
    const net = new FakeNet()
    server(net, PORT, { token: TOKEN, deviceId: 'dev_1' })
    await storeConnection()
    start(net)
    await until(() => expect(lastUrl()).toContain('/ext/uninstalled?'))
    await send('pair.unpair', undefined as never)
    await until(() => expect(lastUrl()).toBe(''))
  })

  it('a token Hermes no longer accepts clears the address', async () => {
    const net = new FakeNet()
    const s = server(net, PORT, { token: TOKEN, deviceId: 'dev_1' })
    s.route('POST /ext/uninstall-key', () => ({ status: 401, body: errorBody('unauthorized', 'invalid or revoked token') }))
    await chrome.runtime.setUninstallURL('http://127.0.0.1:1/old')
    await storeConnection()
    start(net)
    await until(() => expect(lastUrl()).toBe(''))
  })

  it('the key never goes to storage', async () => {
    const net = new FakeNet()
    server(net, PORT, { token: TOKEN, deviceId: 'dev_1' })
    await storeConnection()
    start(net)
    await until(() => expect(lastUrl()).toContain(KEY))
    expect(JSON.stringify([...chromeFake().storage.entries()])).not.toContain(KEY)
  })
})

describe('pairing again replaces the previous pairing', () => {
  it('the old token revokes the old pairing; the new one stays', async () => {
    const net = new FakeNet()
    server(net, PORT, {
      pairingCode: CODE,
      issuedToken: TOKEN,
      deviceId: 'dev_new',
      others: [{ device_id: 'dev_old', token: OLD_TOKEN }]
    })
    await storeConnection({ token: OLD_TOKEN, device_id: 'dev_old' })
    start(net)
    const res = await send('pair.submit', { code: CODE })
    expect(res.ok).toBe(true)
    expect((res as { data: ConnectionStatus }).data.device_id).toBe('dev_new')
    await until(() => expect(net.requests({ method: 'POST', path: '/ext/unpair' })).toHaveLength(1))
    const [unpair] = net.requests({ method: 'POST', path: '/ext/unpair' })
    // the server authenticates it after the gate has checked and opened it, a moment after it was sent
    await until(() => expect(unpair.via).toMatchObject({ kind: 'channel', token: OLD_TOKEN }))
    expect(unpair.port).toBe(PORT)
    expect(await storedPairing()).toMatchObject({ token: TOKEN, device_id: 'dev_new', port: PORT })
  })

  it('never waits for the old Hermes, and never touches the new credential', async () => {
    const net = new FakeNet()
    const s = server(net, PORT, {
      pairingCode: CODE,
      issuedToken: TOKEN,
      deviceId: 'dev_new',
      others: [{ device_id: 'dev_old', token: OLD_TOKEN }]
    })
    // the old pairing's answer never comes
    s.route('POST /ext/unpair', () => new Promise(() => undefined))
    await storeConnection({ token: OLD_TOKEN, device_id: 'dev_old' })
    start(net)
    const res = await send('pair.submit', { code: CODE })
    expect(res.ok).toBe(true)
    await until(() => expect(net.requests({ method: 'POST', path: '/ext/unpair' })).toHaveLength(1))
    expect((await storedPairing())?.token).toBe(TOKEN)
  })

  it('the old pairing on a Hermes that is gone: the new pairing works the same', async () => {
    const net = new FakeNet()
    server(net, PORT, { pairingCode: CODE, issuedToken: TOKEN, deviceId: 'dev_new' })
    // the old pairing was on another port, where nobody answers now; its token never goes to the new server
    await storeConnection({ token: OLD_TOKEN, device_id: 'dev_old', port: OTHER_PORT })
    start(net)
    const res = await send('pair.submit', { code: CODE })
    expect(res.ok).toBe(true)
    await new Promise((r) => setTimeout(r, 50))
    expect(net.requests().filter((r) => r.via?.token === OLD_TOKEN || r.headers.authorization === `Bearer ${OLD_TOKEN}`)).toEqual([])
    expect(await storedPairing()).toMatchObject({ token: TOKEN, device_id: 'dev_new', port: PORT })
  })

  it('a first pairing revokes nothing', async () => {
    const net = new FakeNet()
    server(net, PORT, { pairingCode: CODE, issuedToken: TOKEN, deviceId: 'dev_new' })
    start(net)
    expect((await send('pair.submit', { code: CODE })).ok).toBe(true)
    await new Promise((r) => setTimeout(r, 30))
    expect(net.requests({ method: 'POST', path: '/ext/unpair' })).toEqual([])
  })

  it('a failed pairing keeps the old one (nothing revoked)', async () => {
    const net = new FakeNet()
    server(net, PORT, { pairingCode: '000000', issuedToken: TOKEN, deviceId: 'dev_new', others: [{ device_id: 'dev_old', token: OLD_TOKEN }] })
    await storeConnection({ token: OLD_TOKEN, device_id: 'dev_old' })
    start(net)
    expect((await send('pair.submit', { code: CODE })).ok).toBe(false)
    await new Promise((r) => setTimeout(r, 30))
    expect(net.requests({ method: 'POST', path: '/ext/unpair' })).toEqual([])
    expect((await storedPairing())?.token).toBe(OLD_TOKEN)
  })
})
