// The browser's library and actions in the service worker (`background/library`).
//  - Each message goes to its route and answers the route's envelope (a server refusal passes through as is).
//  - The background checks who sends (this extension's popup, or its content script in a top-level youtube.com page)
//    and the exact shape of the payload; anything else is refused before any request.
//  - After a write, the state is read again so every tab shows the new counters.
//  - None of these messages reaches the unsubscribe queue.
import { describe, expect, it } from 'vitest'
import type { ExtState } from '../../shared/api-types'
import { STORAGE_KEYS, type ExtRequests } from '../../shared/ext-messages'
import { EXT_PORTS } from '../../shared/ids'
import { library as libraryModule } from '../src/background/library'
import { prefs as prefsModule } from '../src/background/prefs'
import { createBackground } from '../src/lib/background'
import { ExtClient, chromeConnectionStore } from '../src/lib/client'
import { BROWSER_WRITE_ROUTES } from '../src/lib/routes'
import { BROWSER_PREFS_DEFAULTS } from '../src/lib/bar'
import { EXT_CHANNEL_CHANGE_EXAMPLE, EXT_CHANNEL_VIEW_EXAMPLE, EXT_FOLDER_CREATE_EXAMPLE, EXT_FOLDER_PATCH_EXAMPLE, EXT_FOLLOW_EXAMPLE, EXT_LIBRARY_EXAMPLE, EXT_PLAYLIST_ADD_EXAMPLE, EXT_PLAYLISTS_EXAMPLE, EXT_REORDER_EXAMPLE, EXT_STATE_EXAMPLE, EXT_UNDO_EXAMPLE } from './contract-examples'
import { FAKE_EXTENSION_ID, chromeFake } from './setup-chrome'
import { FakeNet, errorBody } from './setup-net'

const PORT = EXT_PORTS[0]
const CONN = { port: PORT, token: 'tok-A', device_id: 'dev-A', paired_at: 1 }
const UC = 'UCBJycsmduvYEL83R_U4JriQ'
const VIDEO = 'dQw4w9WgXcQ'

/** A content script in a top-level youtube.com page (what Chrome reports for it). */
const YT_TAB = {
  id: FAKE_EXTENSION_ID,
  tab: { id: 7, url: `https://www.youtube.com/watch?v=${VIDEO}` } as chrome.tabs.Tab,
  frameId: 0,
  url: `https://www.youtube.com/watch?v=${VIDEO}`,
  origin: 'https://www.youtube.com'
}
/** The extension's own popup. */
const POPUP = { id: FAKE_EXTENSION_ID, url: `chrome-extension://${FAKE_EXTENSION_ID}/popup/index.html`, origin: `chrome-extension://${FAKE_EXTENSION_ID}` }

function world() {
  const net = new FakeNet()
  const server = net.addServer(PORT, { token: 'tok-A' })
  const okBody = (data: unknown) => ({ body: { ok: true, data } })
  server.route('GET /ext/state', () => okBody(EXT_STATE_EXAMPLE))
  server.route('GET /ext/library', () => okBody(EXT_LIBRARY_EXAMPLE))
  server.route('GET /ext/channels/{id}', () => okBody(EXT_CHANNEL_VIEW_EXAMPLE))
  server.route('PATCH /ext/channels/{id}', () => okBody(EXT_CHANNEL_CHANGE_EXAMPLE))
  server.route('POST /ext/channels/follow', () => okBody(EXT_FOLLOW_EXAMPLE))
  server.route('POST /ext/folders', () => okBody(EXT_FOLDER_CREATE_EXAMPLE))
  server.route('PATCH /ext/folders/{id}', () => okBody(EXT_FOLDER_PATCH_EXAMPLE))
  server.route('POST /ext/folders/reorder', () => okBody(EXT_REORDER_EXAMPLE))
  server.route('POST /ext/changes/{id}/undo', () => okBody(EXT_UNDO_EXAMPLE))
  server.route('GET /ext/playlists', () => okBody(EXT_PLAYLISTS_EXAMPLE))
  server.route('POST /ext/playlists/{id}/items', () => okBody(EXT_PLAYLIST_ADD_EXAMPLE))
  const client = new ExtClient({ fetch: net.fetch, store: chromeConnectionStore(), now: () => 42_000 })
  const bg = createBackground({ client, modules: [libraryModule], now: () => 42_000 })
  bg.start()
  return { net, server, bg }
}

type Reply = { ok: boolean; data?: unknown; error?: { code: string; reason?: string } } | undefined

const send = <K extends keyof ExtRequests>(type: K, payload: ExtRequests[K]['req'], sender: object = YT_TAB) =>
  (chromeFake().chrome.runtime.sendMessage as unknown as (m: unknown, s: object) => Promise<Reply>)({ type, payload }, sender)

const sendRaw = (message: unknown, sender: object = YT_TAB) => (chromeFake().chrome.runtime.sendMessage as unknown as (m: unknown, s: object) => Promise<Reply>)(message, sender)

async function paired(state: ExtState = { ...EXT_STATE_EXAMPLE }): Promise<void> {
  await chrome.storage.local.set({ [STORAGE_KEYS.connection]: CONN, [STORAGE_KEYS.stateCache]: { state, fetched_at: 1 } })
}

/** Every request except the proof and state reads. */
const calls = (net: FakeNet) => net.requests().filter((r) => r.path !== '/health' && r.path !== '/ext/state')

// ------------------------------------------------------------------ routes

describe('each message goes to its route', () => {
  const cases: Array<{ type: keyof ExtRequests; payload: unknown; method: string; path: string; query?: Record<string, string>; body?: unknown; data: unknown }> = [
    { type: 'library.get', payload: {}, method: 'GET', path: '/ext/library', data: EXT_LIBRARY_EXAMPLE },
    { type: 'channel.get', payload: { id: UC }, method: 'GET', path: `/ext/channels/${UC}`, data: EXT_CHANNEL_VIEW_EXAMPLE },
    { type: 'channel.get', payload: { id: '@mkbhd' }, method: 'GET', path: '/ext/channels/%40mkbhd', data: EXT_CHANNEL_VIEW_EXAMPLE },
    { type: 'channel.update', payload: { channel_id: UC, folder_id: 'f_ai' }, method: 'PATCH', path: `/ext/channels/${UC}`, body: { folder_id: 'f_ai' }, data: EXT_CHANNEL_CHANGE_EXAMPLE },
    { type: 'channel.update', payload: { channel_id: UC, folder_id: null }, method: 'PATCH', path: `/ext/channels/${UC}`, body: { folder_id: null }, data: EXT_CHANNEL_CHANGE_EXAMPLE },
    { type: 'channel.update', payload: { channel_id: UC, favorite: true }, method: 'PATCH', path: `/ext/channels/${UC}`, body: { favorite: true }, data: EXT_CHANNEL_CHANGE_EXAMPLE },
    { type: 'channel.follow', payload: { url_or_handle: UC }, method: 'POST', path: '/ext/channels/follow', body: { url_or_handle: UC }, data: EXT_FOLLOW_EXAMPLE },
    { type: 'channel.follow', payload: { url_or_handle: '@fireship', folder_id: 'f_tech' }, method: 'POST', path: '/ext/channels/follow', body: { url_or_handle: '@fireship', folder_id: 'f_tech' }, data: EXT_FOLLOW_EXAMPLE },
    { type: 'folder.create', payload: { name: 'Web dev', channel_id: UC }, method: 'POST', path: '/ext/folders', body: { name: 'Web dev', channel_id: UC }, data: EXT_FOLDER_CREATE_EXAMPLE },
    { type: 'folder.create', payload: { name: '  Web dev ', parent_id: 'f_tech' }, method: 'POST', path: '/ext/folders', body: { name: 'Web dev', parent_id: 'f_tech' }, data: EXT_FOLDER_CREATE_EXAMPLE },
    { type: 'folder.update', payload: { folder_id: 'f_tech', favorite: false }, method: 'PATCH', path: '/ext/folders/f_tech', body: { favorite: false }, data: EXT_FOLDER_PATCH_EXAMPLE },
    { type: 'folders.reorder', payload: { ids: ['f_music', 'f_tech'] }, method: 'POST', path: '/ext/folders/reorder', body: { ids: ['f_music', 'f_tech'] }, data: EXT_REORDER_EXAMPLE },
    { type: 'change.undo', payload: { change_id: 57 }, method: 'POST', path: '/ext/changes/57/undo', data: EXT_UNDO_EXAMPLE },
    { type: 'playlists.get', payload: { video_id: VIDEO }, method: 'GET', path: '/ext/playlists', query: { video_id: VIDEO }, data: EXT_PLAYLISTS_EXAMPLE },
    { type: 'playlists.get', payload: {}, method: 'GET', path: '/ext/playlists', query: {}, data: EXT_PLAYLISTS_EXAMPLE },
    { type: 'playlist.add', payload: { playlist_id: 'pl_3f9a1c2b7d4e', video_ids: [VIDEO] }, method: 'POST', path: '/ext/playlists/pl_3f9a1c2b7d4e/items', body: { video_ids: [VIDEO] }, data: EXT_PLAYLIST_ADD_EXAMPLE }
  ]
  for (const c of cases) {
    it(`${c.type} ${JSON.stringify(c.payload)} → ${c.method} ${c.path}`, async () => {
      await paired()
      const { net } = world()
      const res = await send(c.type, c.payload as never)
      expect(res?.ok).toBe(true)
      expect(res?.data).toEqual(c.data)
      const reqs = calls(net)
      expect(reqs).toHaveLength(1)
      expect(reqs[0].method).toBe(c.method)
      expect(reqs[0].path).toBe(c.path)
      if (c.query) expect(reqs[0].query).toEqual(c.query)
      if (c.body !== undefined) expect(reqs[0].body).toEqual(c.body)
      expect(reqs[0].via).toMatchObject({ kind: 'channel', token: 'tok-A' })
    })
  }

  it('the popup may send them too', async () => {
    await paired()
    const { net } = world()
    expect((await send('library.get', {}, POPUP))?.ok).toBe(true)
    expect(calls(net)).toHaveLength(1)
  })

  it("a server refusal passes through as is (the bar shows it): undo of another actor's change", async () => {
    await paired()
    const { server } = world()
    server.route('POST /ext/changes/{id}/undo', () => ({ status: 409, body: errorBody('undo_refused', 'not yours', { reason: 'other_actor' }) }))
    const res = await send('change.undo', { change_id: 12 })
    expect(res?.ok).toBe(false)
    expect(res?.error).toMatchObject({ code: 'undo_refused', reason: 'other_actor' })
  })

  it('Hermes closed: a clean error, no exception', async () => {
    await paired()
    const net = new FakeNet()
    const client = new ExtClient({ fetch: net.fetch, store: chromeConnectionStore(), now: () => 42_000 })
    createBackground({ client, modules: [libraryModule] }).start()
    const res = await send('channel.update', { channel_id: UC, favorite: true })
    expect(res?.ok).toBe(false)
    expect(res?.error?.code).toBe('ext_endpoint_down')
  })

  it('after a write the state is read again (every tab gets the new counters); after a read it is not', async () => {
    await paired()
    const { net } = world()
    await send('library.get', {})
    await chromeFake().flush()
    expect(net.requests({ path: '/ext/state' })).toHaveLength(0)
    await send('folders.reorder', { ids: ['f_music', 'f_tech'] })
    await chromeFake().flush()
    expect(net.requests({ path: '/ext/state' }).length).toBeGreaterThanOrEqual(1)
  })

  it('a failed write does not read the state again', async () => {
    await paired()
    const { net, server } = world()
    server.route('PATCH /ext/folders/{id}', () => ({ status: 404, body: errorBody('not_found') }))
    await send('folder.update', { folder_id: 'f_gone', favorite: true })
    await chromeFake().flush()
    expect(net.requests({ path: '/ext/state' })).toHaveLength(0)
  })
})

// ------------------------------------------------------------------ shape of the message

describe('the payload must have the exact shape', () => {
  const bad: Array<[keyof ExtRequests, unknown]> = [
    ['library.get', { extra: 1 }],
    ['channel.get', {}],
    ['channel.get', { id: 'not a channel' }],
    ['channel.get', { id: 'UCshort' }],
    ['channel.get', { id: '@a/b' }],
    ['channel.get', { id: UC, x: 1 }],
    ['channel.update', { channel_id: UC }],
    ['channel.update', { channel_id: UC, favorite: 'yes' }],
    ['channel.update', { channel_id: UC, folder_id: 5 }],
    ['channel.update', { channel_id: UC, folder_id: '' }],
    ['channel.update', { channel_id: '@mkbhd', favorite: true }],
    ['channel.update', { channel_id: UC, favorite: true, relation: 'ex' }],
    ['channel.update', { channel_id: UC, title: 'x' }],
    ['channel.follow', {}],
    ['channel.follow', { url_or_handle: 'https://evil.example/@x' }],
    ['channel.follow', { url_or_handle: UC, relation: 'subscribed' }],
    ['folder.create', { name: '' }],
    ['folder.create', { name: '   ' }],
    ['folder.create', { name: 'x'.repeat(201) }],
    ['folder.create', { name: 'Ok', channel_id: 'nope' }],
    ['folder.create', { name: 'Ok', delete: true }],
    ['folder.update', { folder_id: 'f_tech' }],
    ['folder.update', { folder_id: 'f_tech', favorite: true, name: 'Renamed' }],
    ['folder.update', { folder_id: 'f_tech', name: 'Renamed' }],
    ['folders.reorder', { ids: [] }],
    ['folders.reorder', { ids: ['a', 'a'] }],
    ['folders.reorder', { ids: ['a', 3] }],
    ['folders.reorder', { ids: Array.from({ length: 501 }, (_, i) => `f${i}`) }],
    ['change.undo', {}],
    ['change.undo', { change_id: 0 }],
    ['change.undo', { change_id: -3 }],
    ['change.undo', { change_id: 1.5 }],
    ['change.undo', { change_id: '57' }],
    ['playlists.get', { video_id: 'short' }],
    ['playlist.add', { playlist_id: 'pl_1', video_ids: [] }],
    ['playlist.add', { playlist_id: 'pl_1', video_ids: ['bad id'] }],
    ['playlist.add', { playlist_id: '', video_ids: [VIDEO] }],
    ['playlist.add', { playlist_id: 'pl_1', video_ids: Array.from({ length: 201 }, () => VIDEO) }],
    // ids are letters, digits, `_` and `-` only: nothing a URL would read as a path
    ['folder.update', { folder_id: '..', favorite: true }],
    ['folder.update', { folder_id: '.', favorite: true }],
    ['folder.update', { folder_id: 'f%2e%2e', favorite: true }],
    ['folder.update', { folder_id: 'f\\tech', favorite: true }],
    ['folders.reorder', { ids: ['f_tech', '..'] }],
    ['channel.update', { channel_id: UC, folder_id: '..' }],
    ['folder.create', { name: 'Ok', parent_id: 'a.b' }],
    ['playlist.add', { playlist_id: '..', video_ids: [VIDEO] }]
  ]
  for (const [type, payload] of bad) {
    it(`${type} ${JSON.stringify(payload).slice(0, 60)} → invalid, nothing sent`, async () => {
      await paired()
      const { net } = world()
      const res = await send(type, payload as never)
      expect(res?.ok).toBe(false)
      expect(res?.error?.code).toBe('invalid')
      expect(calls(net)).toHaveLength(0)
    })
  }

  it('a payload that is not an object is refused', async () => {
    await paired()
    const { net } = world()
    for (const payload of [null, 'x', 3, ['a']]) {
      const res = await sendRaw({ type: 'folders.reorder', payload })
      expect(res?.ok).toBe(false)
    }
    expect(calls(net)).toHaveLength(0)
  })
})

// ------------------------------------------------------------------ who sends

describe('who may send', () => {
  const refused: Array<[string, object]> = [
    ['a content script in another site', { id: FAKE_EXTENSION_ID, tab: { id: 3, url: 'https://evil.example/' }, frameId: 0, url: 'https://evil.example/' }],
    ['a youtube.com frame that is not the top page', { ...YT_TAB, frameId: 4, url: 'https://www.youtube.com/embed/x' }],
    ['a look-alike host', { id: FAKE_EXTENSION_ID, tab: { id: 3, url: 'https://www.youtube.com.evil.example/' }, frameId: 0, url: 'https://www.youtube.com.evil.example/' }],
    ['plain http', { id: FAKE_EXTENSION_ID, tab: { id: 3, url: 'http://www.youtube.com/' }, frameId: 0, url: 'http://www.youtube.com/' }],
    ['a sender without a page', { id: FAKE_EXTENSION_ID }],
    ['a page of another extension', { id: FAKE_EXTENSION_ID, url: 'chrome-extension://zzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzz/x.html' }],
    ['a user name before another host', { id: FAKE_EXTENSION_ID, tab: { id: 3, url: 'https://www.youtube.com@example.com/' }, frameId: 0, url: 'https://www.youtube.com@example.com/' }],
    ['a youtube.com address with a port', { id: FAKE_EXTENSION_ID, tab: { id: 3, url: 'https://www.youtube.com:8443/' }, frameId: 0, url: 'https://www.youtube.com:8443/' }],
    ['a youtube.com host with a final dot', { id: FAKE_EXTENSION_ID, tab: { id: 3, url: 'https://www.youtube.com./' }, frameId: 0, url: 'https://www.youtube.com./' }],
    ['a tab sender without a frame id', { id: FAKE_EXTENSION_ID, tab: YT_TAB.tab, url: YT_TAB.url }]
  ]
  for (const [what, sender] of refused) {
    it(`${what}: refused, nothing sent`, async () => {
      await paired()
      const { net } = world()
      for (const [type, payload] of [
        ['channel.update', { channel_id: UC, favorite: true }],
        ['library.get', {}]
      ] as const) {
        const res = await send(type, payload as never, sender)
        expect(res?.ok, `${what} ${type}`).toBe(false)
        expect(res?.error?.code).toBe('origin_forbidden')
      }
      expect(calls(net)).toHaveLength(0)
    })
  }

  it('the preferences follow the same rule: popup or a top-level YouTube page only', async () => {
    await paired()
    const net = new FakeNet()
    const server = net.addServer(PORT, { token: 'tok-A' })
    server.route('GET /ext/state', () => ({ body: { ok: true, data: EXT_STATE_EXAMPLE } }))
    server.route('GET /ext/prefs', () => ({ body: { ok: true, data: BROWSER_PREFS_DEFAULTS } }))
    server.route('PATCH /ext/prefs', () => ({ body: { ok: true, data: { ...BROWSER_PREFS_DEFAULTS, bar_position: 'right', updated_at: 9 } } }))
    const client = new ExtClient({ fetch: net.fetch, store: chromeConnectionStore(), now: () => 42_000 })
    createBackground({ client, modules: [prefsModule], now: () => 42_000 }).start()
    const evil = { id: FAKE_EXTENSION_ID, tab: { id: 3, url: 'https://evil.example/' }, frameId: 0, url: 'https://evil.example/' }
    const sub = { ...YT_TAB, frameId: 5 }
    for (const sender of [evil, sub, { id: FAKE_EXTENSION_ID }]) {
      expect((await send('prefs.set', { bar_position: 'off' }, sender))?.error?.code).toBe('origin_forbidden')
      expect((await send('prefs.get', { refresh: true }, sender))?.error?.code).toBe('origin_forbidden')
      expect((await send('prefs.get', {}, sender))?.error?.code).toBe('origin_forbidden')
    }
    expect(net.requests({ path: '/ext/prefs' })).toHaveLength(0)
    expect((await send('prefs.set', { bar_position: 'right' }, YT_TAB))?.ok).toBe(true)
    expect((await send('prefs.get', {}, POPUP))?.ok).toBe(true)
  })

  it("this extension's own page open as a top-level tab (the first-load pairing tab) is accepted; inside a frame it is not", async () => {
    await paired()
    const { net } = world()
    const url = `chrome-extension://${FAKE_EXTENSION_ID}/popup/index.html?welcome=1`
    const welcome = { id: FAKE_EXTENSION_ID, tab: { id: 12, url }, frameId: 0, url, origin: `chrome-extension://${FAKE_EXTENSION_ID}` }
    expect((await send('library.get', {}, welcome))?.ok).toBe(true)
    expect(calls(net)).toHaveLength(1)
    for (const sender of [{ ...welcome, frameId: 2 }, { ...welcome, frameId: undefined }]) {
      expect((await send('library.get', {}, sender))?.error?.code).toBe('origin_forbidden')
    }
    expect(calls(net)).toHaveLength(1)
  })

  it('another extension is not even answered', async () => {
    await paired()
    const { net } = world()
    const res = await send('channel.update', { channel_id: UC, favorite: true }, { ...YT_TAB, id: 'zzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzz' })
    expect(res).toBeUndefined()
    expect(calls(net)).toHaveLength(0)
  })

  it('an unknown message is not answered and sends nothing', async () => {
    await paired()
    const { net, bg } = world()
    for (const type of ['channel.delete', 'folder.rename', 'folder.delete', 'library.write', 'queue.approve']) {
      expect(await sendRaw({ type, payload: { channel_id: UC, folder_id: 'f_tech' } })).toBeUndefined()
      const direct = await bg.router.dispatch({ type, payload: {} }, YT_TAB as unknown as chrome.runtime.MessageSender)
      expect(direct.ok).toBe(false)
    }
    expect(calls(net)).toHaveLength(0)
  })
})

// ------------------------------------------------------------------ the unsubscribe queue

describe('nothing here reaches the unsubscribe queue', () => {
  it('every library message, success or failure: no queue route, no tab command, no queue storage', async () => {
    await paired()
    const { net } = world()
    const before = new Map([STORAGE_KEYS.queueRun, STORAGE_KEYS.queueCtl, STORAGE_KEYS.queueLedger].map((k) => [k, JSON.stringify(chromeFake().storage.get(k))]))
    const all: Array<[keyof ExtRequests, unknown]> = [
      ['library.get', {}],
      ['channel.get', { id: UC }],
      ['channel.update', { channel_id: UC, folder_id: null, favorite: false }],
      ['channel.follow', { url_or_handle: UC }],
      ['folder.create', { name: 'New', channel_id: UC }],
      ['folder.update', { folder_id: 'f_tech', favorite: true }],
      ['folders.reorder', { ids: ['f_tech'] }],
      ['change.undo', { change_id: 57 }],
      ['playlists.get', { video_id: VIDEO }],
      ['playlist.add', { playlist_id: 'pl_1', video_ids: [VIDEO] }]
    ]
    for (const [type, payload] of all) await send(type, payload as never)
    await chromeFake().flush()
    expect(net.requests().filter((r) => r.path.startsWith('/ext/queue'))).toEqual([])
    expect(chromeFake().tabMessages).toEqual([])
    for (const [k, v] of before) expect(JSON.stringify(chromeFake().storage.get(k)), k).toBe(v)
    // and the module owns no queue message
    expect(libraryModule.MESSAGES.some((m) => m.startsWith('queue.'))).toBe(false)
    expect(libraryModule.ROUTES.some((r) => r.includes('/ext/queue'))).toBe(false)
  })

  it('the list of browser write routes names every route a bar click can reach, and no queue route', () => {
    expect(BROWSER_WRITE_ROUTES).toContain('POST /ext/videos/state')
    for (const r of ['PATCH /ext/channels/{id}', 'POST /ext/channels/follow', 'POST /ext/folders', 'PATCH /ext/folders/{id}', 'POST /ext/folders/reorder', 'POST /ext/changes/{id}/undo', 'PATCH /ext/prefs', 'POST /ext/playlists/{id}/items']) {
      expect(BROWSER_WRITE_ROUTES).toContain(r)
    }
    expect(BROWSER_WRITE_ROUTES.some((r) => r.includes('/ext/queue'))).toBe(false)
  })

  it('every route is real now (no contract example answered without the network)', () => {
    expect([...libraryModule.REAL_ROUTES].sort()).toEqual([...libraryModule.ROUTES].sort())
  })
})
