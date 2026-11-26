// Plan B23: the pairing's Bearer token is kept where the youtube.com content script cannot read it. The content script
// can read all of chrome.storage.local (Chrome's default for that area) and, only if the extension opened it,
// chrome.storage.session; its IndexedDB is the page origin's, not the extension's. The token lives in the extension
// origin's IndexedDB (service worker and extension pages only) and survives a browser restart; chrome.storage.local
// keeps only non-secret fields of the connection.
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { STORAGE_KEYS } from '../../shared/ext-messages'
import { EXT_PORTS } from '../../shared/ids'
import { ExtClient, chromeConnectionStore } from '../src/lib/client'
import { EXT_STATE_EXAMPLE } from './contract-examples'
import { fakeIndexedDb } from './fake-idb'
import { chromeFake } from './setup-chrome'
import { FakeNet } from './setup-net'

const PORT = EXT_PORTS[0]
const CODE = '481516'
const TOKEN = 'tok_B23_secret_never_in_content_reach_0123456789'

/** the extension origin's IndexedDB (service worker + popup) and the youtube.com page origin's */
let extensionIdb: ReturnType<typeof fakeIndexedDb>
let pageIdb: ReturnType<typeof fakeIndexedDb>
const saved = (globalThis as { indexedDB?: IDBFactory }).indexedDB

beforeEach(() => {
  extensionIdb = fakeIndexedDb()
  pageIdb = fakeIndexedDb()
  ;(globalThis as { indexedDB?: IDBFactory }).indexedDB = extensionIdb
})
afterEach(() => {
  ;(globalThis as { indexedDB?: IDBFactory }).indexedDB = saved
})

/** Everything a content script on https://www.youtube.com could read with the extension's own APIs and its origin. */
async function contentScriptCanRead(): Promise<string> {
  const local = await chrome.storage.local.get(null)
  const sessionOpen = chromeFake().sessionAccessLevels.includes('TRUSTED_AND_UNTRUSTED_CONTEXTS')
  const session = sessionOpen ? await chrome.storage.session.get(null) : {}
  return JSON.stringify({ local, session, idb: pageIdb.dump() })
}

function world() {
  const net = new FakeNet()
  const server = net.addServer(PORT, { pairingCode: CODE, issuedToken: TOKEN, token: TOKEN, deviceId: 'dev_1' })
  server.route('GET /ext/state', () => ({ body: { ok: true, data: EXT_STATE_EXAMPLE } }))
  server.route('POST /ext/unpair', () => ({ body: { ok: true, data: { revoked: true } } }))
  const client = () => new ExtClient({ fetch: net.fetch, store: chromeConnectionStore() })
  return { net, client }
}

describe('B23: the token out of the content script reach', () => {
  it('after pairing, a content-script context reads no token (storage.local holds only non-secret fields)', async () => {
    const w = world()
    const res = await w.client().pair(CODE, 'Chrome — macOS')
    expect(res.ok, JSON.stringify(res)).toBe(true)
    const seen = await contentScriptCanRead()
    expect(seen).not.toContain(TOKEN)
    const conn = chromeFake().storage.get(STORAGE_KEYS.connection) as Record<string, unknown>
    expect(conn).toMatchObject({ port: PORT, device_id: 'dev_1' })
    expect('token' in conn).toBe(false)
    // the session area was never opened to content scripts
    expect(chromeFake().sessionAccessLevels).not.toContain('TRUSTED_AND_UNTRUSTED_CONTEXTS')
  })

  it('the pairing survives a browser restart: a new service worker sends the Bearer from the extension store', async () => {
    const w = world()
    await w.client().pair(CODE, 'Chrome — macOS')
    // browser restart: session storage gone, memory gone; storage.local and the extension's IndexedDB stay
    chromeFake().session.clear()
    w.net.log.length = 0
    const env = await w.client().request('GET /ext/state')
    expect(env.ok, JSON.stringify(env)).toBe(true)
    expect(w.net.requests({ path: '/ext/state' }).map((r) => r.via?.token)).toEqual([TOKEN])
  })

  it('a pairing stored by an older version (token in storage.local) moves out of it and keeps working', async () => {
    const w = world()
    await chrome.storage.local.set({ [STORAGE_KEYS.connection]: { port: PORT, token: TOKEN, device_id: 'dev_1', paired_at: 1 } })
    const env = await w.client().request('GET /ext/state')
    expect(env.ok, JSON.stringify(env)).toBe(true)
    expect(w.net.requests({ path: '/ext/state' })[0].via).toMatchObject({ kind: 'channel', token: TOKEN })
    expect(await contentScriptCanRead()).not.toContain(TOKEN)
    const again = await w.client().request('GET /ext/state')
    expect(again.ok).toBe(true)
  })

  it('unpairing erases the token from the extension store too', async () => {
    const w = world()
    const client = w.client()
    await client.pair(CODE, 'Chrome — macOS')
    await client.unpair()
    expect(JSON.stringify(extensionIdb.dump())).not.toContain(TOKEN)
    expect((await w.client().status()).state).toBe('unpaired')
  })
})

describe('a pairing a withdrawn build stored with an address that is not this computer', () => {
  for (const legacy of [
    { label: 'with its token in storage.local', token: true },
    { label: 'with its token in the extension store', token: false }
  ]) {
    it(`is not a pairing (${legacy.label}): address and token are cleared, nothing is sent, the state is unpaired`, async () => {
      const w = world()
      const base = 'https://hermes.example.net:8443'
      if (legacy.token) {
        await chrome.storage.local.set({ [STORAGE_KEYS.connection]: { port: 8443, base, token: TOKEN, device_id: 'dev_1', paired_at: 1 } })
      } else {
        await w.client().pair(CODE, 'Chrome — macOS')
        const rec = chromeFake().storage.get(STORAGE_KEYS.connection) as Record<string, unknown>
        await chrome.storage.local.set({ [STORAGE_KEYS.connection]: { ...rec, port: 8443, base } })
        w.net.log.length = 0
      }
      const client = w.client()
      const env = await client.request('GET /ext/state')
      expect(env.ok).toBe(false)
      expect(!env.ok && env.error.reason).toBe('unpaired')
      expect((await client.status()).state).toBe('unpaired')
      expect(w.net.log).toEqual([])
      expect(chromeFake().storage.get(STORAGE_KEYS.connection)).toBeUndefined()
      expect(JSON.stringify(extensionIdb.dump())).not.toContain(TOKEN)
      expect(await contentScriptCanRead()).not.toContain('hermes.example.net')
    })
  }

  it('a loopback pairing of the same shape keeps working', async () => {
    const w = world()
    await w.client().pair(CODE, 'Chrome — macOS')
    expect((await w.client().request('GET /ext/state')).ok).toBe(true)
    expect((await w.client().status()).state).toBe('connected')
  })
})
