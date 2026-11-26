// The invitation in a browser that kept a pairing from an earlier install of the same unpacked extension (Chrome keeps
// chrome.storage.local and the extension's IndexedDB for the same extension id until the extension is removed):
// - Hermes refuses the kept pairing (unknown or revoked token): the invitation is sent by itself and replaces it, its
//   cached state and language included;
// - Hermes accepts the kept pairing: it is kept and the invitation is not sent;
// - an invitation already used, refused or expired is never sent again;
// - an attempt always ends with a recorded outcome: an error inside the extension, or a step that never answers, ends
//   as `unreachable` with a reason code, and the next try really runs again.
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Envelope } from '../../shared/api-types'
import { STORAGE_KEYS, type ExtRequests, type InviteRecord } from '../../shared/ext-messages'
import { EXT_PORTS } from '../../shared/ids'
import { createPairing } from '../src/background/pairing'
import { createBackground } from '../src/lib/background'
import { ExtClient, chromeConnectionStore } from '../src/lib/client'
import { type InviteFile, inviteId } from '../src/lib/invite'
import { cachedLanguage } from '../src/lib/language'
import { EXT_STATE_EXAMPLE } from './contract-examples'
import { fakeIndexedDb } from './fake-idb'
import { chromeFake } from './setup-chrome'
import { FakeNet } from './setup-net'
import { rawConnection, storedPairing } from './stored-connection'

const PORT = EXT_PORTS[0]
const TICKET = `inv_${'K'.repeat(20)}${'p'.repeat(23)}`
const TOKEN = 'tok_new_pairing_from_the_invitation_0123456789'
const OLD_TOKEN = 'tok_kept_by_the_browser_from_an_earlier_install'
const NOW_S = Math.floor(Date.now() / 1000)
/** Chrome's own limit for one extension event: an attempt must have ended well before it. */
const CHROME_EVENT_LIMIT_MS = 5 * 60_000
/** Real time, while the fake clock holds the extension's timers: WebCrypto (the ticket's hash, the proofs) runs on it. */
const realSetTimeout = globalThis.setTimeout
const realPause = (ms: number) => new Promise<void>((r) => realSetTimeout(r, ms))

const file = (over: Partial<InviteFile> = {}): InviteFile => ({ invite: TICKET, address: `http://127.0.0.1:${PORT}`, expires_at: NOW_S + 1800, ...over })

const savedIdb = (globalThis as { indexedDB?: IDBFactory }).indexedDB
afterEach(() => {
  ;(globalThis as { indexedDB?: IDBFactory }).indexedDB = savedIdb
  vi.useRealTimers()
  vi.restoreAllMocks()
})

/** `oldKnown`: Hermes still knows the kept pairing (another device row of the same Hermes). */
function world(opts: { oldKnown?: boolean; invite?: InviteFile | null; serverTicket?: string; autoInvite?: boolean } = {}) {
  const net = new FakeNet()
  const server = net.addServer(PORT, {
    invite: opts.serverTicket ?? TICKET,
    issuedToken: TOKEN,
    deviceId: 'dev_new',
    others: opts.oldKnown ? [{ device_id: 'dev_old', token: OLD_TOKEN }] : []
  })
  server.route('GET /ext/state', (req) => {
    const fresh = req.via?.token === TOKEN || req.headers.authorization === `Bearer ${TOKEN}`
    return { body: { ok: true, data: { ...EXT_STATE_EXAMPLE, device_id: fresh ? 'dev_new' : 'dev_old', language: 'pt-BR' } } }
  })
  const client = new ExtClient({ fetch: net.fetch, store: chromeConnectionStore(), ports: [PORT] })
  const pairing = createPairing({
    firstSyncDelayMs: 60_000,
    deviceName: () => 'Chrome — macOS',
    clientFor: (ports) => new ExtClient({ fetch: net.fetch, store: chromeConnectionStore(), ports }),
    previousClient: () => new ExtClient({ fetch: net.fetch, store: chromeConnectionStore(), ports: [PORT] }),
    readInvite: async () => (opts.invite === undefined ? file() : opts.invite),
    autoInvite: opts.autoInvite
  })
  const bg = createBackground({ client, modules: [pairing] })
  bg.start()
  return { net, server, client, bg }
}

/** What an older build left in chrome.storage.local: its token inside the record, its cache in Hermes's language. */
async function seedKept(status: 'connected' | 'unauthorized' = 'connected'): Promise<void> {
  await chrome.storage.local.set({
    [STORAGE_KEYS.connection]: { port: PORT, token: OLD_TOKEN, device_id: 'dev_old', paired_at: 1, auth: 'pake1', status: { state: status, last_ok_at: 1, error: null } },
    [STORAGE_KEYS.stateCache]: { state: { ...EXT_STATE_EXAMPLE, device_id: 'dev_old', language: 'en' }, fetched_at: 1 },
    [STORAGE_KEYS.pairInfo]: { device_name: 'Chrome — macOS', paired_at: 1 },
    [STORAGE_KEYS.syncStatus]: { state: 'error', trigger: 'pair', started_at: 1, finished_at: 1, signal: null, reason: null, sent: 0, dropped: 0, report: null, error: null },
    [STORAGE_KEYS.pairPort]: PORT
  })
}

const send = <K extends keyof ExtRequests>(type: K, payload: ExtRequests[K]['req']) =>
  chromeFake().chrome.runtime.sendMessage({ type, payload }) as Promise<Envelope<ExtRequests[K]['res']>>

const settle = async () => {
  await chromeFake().flush()
  await new Promise((r) => setTimeout(r, 5))
  await chromeFake().flush()
}

const record = () => chromeFake().storage.get(STORAGE_KEYS.invite) as InviteRecord | undefined
const cache = () => chromeFake().storage.get(STORAGE_KEYS.stateCache)

/** An IndexedDB whose `open` never answers while `stuck` (then the extension origin's normal one). */
function idbThatHangs() {
  const real = fakeIndexedDb()
  const ctl = { stuck: true, asked: 0 }
  const factory = {
    open(name: string, version?: number) {
      ctl.asked++
      if (ctl.stuck) return { result: undefined, error: null, onsuccess: null, onerror: null, onupgradeneeded: null }
      return real.open(name, version)
    }
  } as unknown as IDBFactory
  return { factory, ctl }
}

/** An IndexedDB whose `open` fails the way Chrome reports a backing store it cannot open. */
function idbThatFails(): IDBFactory {
  return {
    open() {
      const req: { error: DOMException | null; onerror: ((ev: Event) => void) | null; onsuccess: unknown; onupgradeneeded: unknown } = {
        error: null,
        onerror: null,
        onsuccess: null,
        onupgradeneeded: null
      }
      setTimeout(() => {
        req.error = new DOMException('Internal error opening backing store', 'UnknownError')
        req.onerror?.(new Event('error'))
      }, 0)
      return req
    }
  } as unknown as IDBFactory
}

describe('a kept pairing that Hermes refuses', () => {
  it('the invitation is sent by itself and replaces it, with its cache, language and state', async () => {
    const w = world({ autoInvite: false })
    await seedKept()
    expect(await send('pair.invite', {})).toMatchObject({ ok: true, data: { outcome: 'paired' } })
    expect(w.net.requests({ path: '/pair/invite' })).toHaveLength(1)
    expect((await storedPairing())?.token).toBe(TOKEN)
    expect(rawConnection()).toMatchObject({ device_id: 'dev_new', auth: 'invite1' })
    expect(rawConnection()).not.toHaveProperty('token')
    expect(record()).toMatchObject({ outcome: 'paired' })
    await settle()
    // nothing of the old pairing is left: its state cache (and the language in it), its sync status, its port choice
    expect(cachedLanguage(cache())).not.toBe('en')
    expect((cache() as { state?: { device_id?: string } } | undefined)?.state?.device_id).not.toBe('dev_old')
    expect(chromeFake().storage.get(STORAGE_KEYS.syncStatus)).toBeUndefined()
    expect(chromeFake().storage.get(STORAGE_KEYS.pairPort)).toBeUndefined()
    expect((await w.client.status()).state).toBe('connected')
  })

  it('the folder loaded again over the old one (update): the extension pairs by itself, nothing typed', async () => {
    const w = world()
    await seedKept()
    chromeFake().events.installed.emit({ reason: 'update' } as chrome.runtime.InstalledDetails)
    await expect.poll(async () => (await storedPairing())?.token).toBe(TOKEN)
    expect(w.net.requests({ path: '/pair/invite' })).toHaveLength(1)
    expect(w.net.requests({ path: '/pair/complete' })).toHaveLength(0)
  })

  it('the invitation refused too: the old cache and language go; the code stays the way to pair', async () => {
    const w = world({ autoInvite: false, serverTicket: `inv_${'Z'.repeat(43)}` })
    await seedKept()
    expect(await send('pair.invite', {})).toMatchObject({ ok: true, data: { outcome: 'refused', reason: 'unknown' } })
    expect(w.net.requests({ path: '/pair/invite' })).toHaveLength(1)
    expect(cachedLanguage(cache())).toBeNull()
    expect((await w.client.status()).state).toBe('unauthorized')
  })
})

describe('a kept pairing that Hermes accepts', () => {
  it('is kept; the invitation is not sent', async () => {
    const w = world({ oldKnown: true, autoInvite: false })
    await seedKept()
    expect(await send('pair.invite', {})).toMatchObject({ ok: true, data: { outcome: 'none' } })
    expect(w.net.requests({ path: '/pair/invite' })).toHaveLength(0)
    expect((await storedPairing())?.token).toBe(OLD_TOKEN)
    expect(record()).toBeUndefined()
  })
})

describe('an invitation already used, refused or expired', () => {
  for (const outcome of ['paired', 'refused'] as const) {
    it(`(${outcome} before) is never sent again, even over a kept pairing Hermes refuses`, async () => {
      const w = world({ autoInvite: false })
      await seedKept()
      await chrome.storage.local.set({ [STORAGE_KEYS.invite]: { id: await inviteId(TICKET), outcome, at: 1 } satisfies InviteRecord })
      expect(await send('pair.invite', {})).toMatchObject({ ok: true, data: { outcome } })
      expect(w.net.requests({ path: '/pair/invite' })).toHaveLength(0)
      expect((await storedPairing())?.token).toBe(OLD_TOKEN)
    })
  }

  it('an expired one is not sent at all', async () => {
    const w = world({ autoInvite: false, invite: file({ expires_at: NOW_S - 1 }) })
    await seedKept()
    expect(await send('pair.invite', {})).toMatchObject({ ok: true, data: { outcome: 'expired' } })
    expect(w.net.requests({ path: '/pair/invite' })).toHaveLength(0)
  })
})

describe('an attempt always ends with a recorded outcome', () => {
  it('an error inside the extension (its token store cannot open): unreachable, with a reason code, recorded and logged', async () => {
    ;(globalThis as { indexedDB?: IDBFactory }).indexedDB = idbThatFails()
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    const w = world({ autoInvite: false })
    await seedKept()
    const res = await send('pair.invite', {})
    expect(res).toMatchObject({ ok: true, data: { outcome: 'unreachable' } })
    expect(res.ok && res.data.reason).toMatch(/^internal/)
    expect(record()).toMatchObject({ outcome: 'unreachable' })
    expect(record()?.reason).toMatch(/^internal/)
    const lines = warn.mock.calls.filter((c) => String(c[0]).startsWith('[tube] '))
    expect(lines.length).toBeGreaterThan(0)
    expect(JSON.stringify(warn.mock.calls)).not.toContain(TICKET)
    expect(JSON.stringify(warn.mock.calls)).not.toContain(OLD_TOKEN)
    // the kept pairing could not be read: the single-use ticket is not spent on a pairing that could not be stored
    expect(w.net.requests({ path: '/pair/invite' })).toHaveLength(0)
  })

  it('a token store that never answers: the attempt ends before Chrome gives up on the event, and "Try again" runs again', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    const idb = idbThatHangs()
    ;(globalThis as { indexedDB?: IDBFactory }).indexedDB = idb.factory
    vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    const w = world({ autoInvite: false })
    await seedKept()
    let first: Envelope<ExtRequests['pair.invite']['res']> | null = null
    void send('pair.invite', {}).then((r) => (first = r))
    // the attempt reads its invitation (real time for the ticket's hash), then waits on the store; then the clock moves
    for (let i = 0; i < 200 && idb.ctl.asked === 0; i++) {
      await vi.advanceTimersByTimeAsync(1)
      await realPause(1)
    }
    expect(idb.ctl.asked).toBeGreaterThan(0)
    await vi.advanceTimersByTimeAsync(CHROME_EVENT_LIMIT_MS)
    expect(first).toMatchObject({ ok: true, data: { outcome: 'unreachable' } })
    expect(record()).toMatchObject({ outcome: 'unreachable', reason: 'internal:TimeoutError' })
    // the store answers again: "Try again" runs a new attempt (not the old one's result); real time from here on (the
    // proofs and the ticket's hash are computed by WebCrypto, which no fake clock drives)
    idb.ctl.stuck = false
    vi.useRealTimers()
    expect(await send('pair.invite', {})).toMatchObject({ ok: true, data: { outcome: 'paired' } })
    expect(w.net.requests({ path: '/pair/invite' })).toHaveLength(1)
  })

  it('a step that never answers (the exchange itself): recorded as unreachable by the deadline, and the next try runs again', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    const w = world({ autoInvite: false })
    // the request leaves and nothing ever comes back, not even the end of the time limit
    w.server.route('POST /pair/invite', () => new Promise(() => undefined))
    let first: Envelope<ExtRequests['pair.invite']['res']> | null = null
    void send('pair.invite', {}).then((r) => (first = r))
    // the attempt reaches the request that never answers (real time for the ticket's hash), then the clock moves
    for (let i = 0; i < 200 && w.net.requests({ path: '/pair/invite' }).length === 0; i++) {
      await vi.advanceTimersByTimeAsync(1)
      await realPause(1)
    }
    expect(w.net.requests({ path: '/pair/invite' })).toHaveLength(1)
    await vi.advanceTimersByTimeAsync(CHROME_EVENT_LIMIT_MS)
    expect(first).toMatchObject({ ok: true, data: { outcome: 'unreachable', reason: 'timeout' } })
    expect(record()).toMatchObject({ outcome: 'unreachable', reason: 'timeout' })
    w.server.routes.delete('POST /pair/invite')
    vi.useRealTimers()
    expect(await send('pair.invite', {})).toMatchObject({ ok: true, data: { outcome: 'paired' } })
    expect(w.net.requests({ path: '/pair/invite' })).toHaveLength(2)
  })
})
