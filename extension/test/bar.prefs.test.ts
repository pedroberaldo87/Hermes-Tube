// Browser preferences in the service worker (`background/prefs`) and the keyboard shortcut.
//  - `prefs.set` → `PATCH /ext/prefs` (only the known keys); the answer goes into the state cache at once, so every
//    open tab moves its bar without a reload, then the state is read again.
//  - `prefs.get` answers the cached `ExtState.prefs` (defaults with an older plugin); with `refresh` it asks
//    `GET /ext/prefs` and, when Hermes changed something, updates the cache for every tab.
//  - The shortcut is the manifest's `commands` key (not a permission): the service worker forwards it to the YouTube
//    tab it was pressed in.
import { describe, expect, it, vi } from 'vitest'
import type { BrowserPrefs, ExtState } from '../../shared/api-types'
import { STORAGE_KEYS, type ExtRequests } from '../../shared/ext-messages'
import { EXT_PORTS } from '../../shared/ids'
import manifest from '../manifest.json'
import { prefs as prefsModule } from '../src/background/prefs'
import { BAR_COMMAND, BAR_TOGGLE_MESSAGE } from '../src/lib/bar'
import { createBackground, type CachedState } from '../src/lib/background'
import { ExtClient, chromeConnectionStore } from '../src/lib/client'
import { BROWSER_PREFS_DEFAULTS } from '../src/lib/bar'
import { EXT_STATE_EXAMPLE } from './contract-examples'
import { chromeFake } from './setup-chrome'
import { FakeNet, errorBody } from './setup-net'

const PORT = EXT_PORTS[0]
const CONN = { port: PORT, token: 'tok-A', device_id: 'dev-A', paired_at: 1 }

function world(opts: { statePrefs?: BrowserPrefs | null } = {}) {
  const net = new FakeNet()
  const server = net.addServer(PORT, { token: 'tok-A' })
  let serverPrefs: BrowserPrefs = { ...BROWSER_PREFS_DEFAULTS, updated_at: 1762700000 }
  server.route('GET /ext/state', () => {
    const data: ExtState = { ...EXT_STATE_EXAMPLE, prefs: serverPrefs }
    if (opts.statePrefs === null) delete data.prefs
    return { body: { ok: true, data } }
  })
  server.route('GET /ext/prefs', () => ({ body: { ok: true, data: serverPrefs } }))
  server.route('PATCH /ext/prefs', (req) => {
    const body = req.body as Record<string, unknown>
    if ('bar_position' in body && !['left', 'right', 'off'].includes(body.bar_position as string)) return { status: 422, body: errorBody('invalid') }
    serverPrefs = { ...serverPrefs, ...(body as Partial<BrowserPrefs>), updated_at: serverPrefs.updated_at! + 100 }
    return { body: { ok: true, data: serverPrefs } }
  })
  const client = new ExtClient({ fetch: net.fetch, store: chromeConnectionStore(), now: () => 42_000 })
  const bg = createBackground({ client, modules: [prefsModule], now: () => 42_000 })
  bg.start()
  return {
    net,
    server,
    bg,
    setServerPrefs(p: Partial<BrowserPrefs>) {
      serverPrefs = { ...serverPrefs, ...p }
    }
  }
}

const send = <K extends keyof ExtRequests>(type: K, payload: ExtRequests[K]['req']) =>
  chromeFake().chrome.runtime.sendMessage({ type, payload }) as Promise<{ ok: boolean; data?: unknown; error?: { code: string } }>

async function paired(state: ExtState = { ...EXT_STATE_EXAMPLE }): Promise<void> {
  await chrome.storage.local.set({ [STORAGE_KEYS.connection]: CONN, [STORAGE_KEYS.stateCache]: { state, fetched_at: 1 } })
}

const cachedPrefs = () => (chromeFake().storage.get(STORAGE_KEYS.stateCache) as CachedState | undefined)?.state.prefs

describe('prefs.set', () => {
  it('PATCH /ext/prefs with only the keys sent; every tab sees the new prefs through the state cache', async () => {
    await paired()
    const { net } = world()
    const res = await send('prefs.set', { bar_position: 'right' })
    expect(res.ok).toBe(true)
    expect((res.data as BrowserPrefs).bar_position).toBe('right')
    const patch = net.requests({ path: '/ext/prefs', method: 'PATCH' })
    expect(patch).toHaveLength(1)
    expect(patch[0].body).toEqual({ bar_position: 'right' })
    expect(cachedPrefs()?.bar_position).toBe('right')
    await chromeFake().flush()
    // then the whole state is read again (fresh counters, the server's word)
    // (the sealed exchange runs WebCrypto off the microtask queue: wait for it rather than for one flush)
    await vi.waitFor(() => expect(net.requests({ path: '/ext/state' }).length).toBeGreaterThanOrEqual(1))
    expect(cachedPrefs()?.bar_position).toBe('right')
  })

  it('unknown keys and wrong types never reach the server; nothing valid left = invalid, no request', async () => {
    await paired()
    const { net } = world()
    const res = await send('prefs.set', { bar_position: 'sideways', only_favorites: 'yes', token: 'x' } as never)
    expect(res.ok).toBe(false)
    expect(res.error?.code).toBe('invalid')
    expect(net.requests({ path: '/ext/prefs' })).toHaveLength(0)
    await send('prefs.set', { only_favorites: true, evil: 1 } as never)
    expect(net.requests({ path: '/ext/prefs', method: 'PATCH' })[0].body).toEqual({ only_favorites: true })
  })

  it('a server refusal passes through and the cache keeps the old prefs', async () => {
    await paired({ ...EXT_STATE_EXAMPLE, prefs: { ...BROWSER_PREFS_DEFAULTS, updated_at: 5 } })
    const { server } = world()
    server.route('PATCH /ext/prefs', () => ({ status: 503, body: errorBody('busy') }))
    const res = await send('prefs.set', { bar_position: 'off' })
    expect(res.ok).toBe(false)
    expect(res.error?.code).toBe('busy')
    expect(cachedPrefs()?.bar_position).toBe('left')
  })

  it('a state without prefs (plugin not updated yet) does not undo what was just saved', async () => {
    await paired()
    world({ statePrefs: null })
    await send('prefs.set', { bar_position: 'right' })
    await chromeFake().flush()
    expect(cachedPrefs()?.bar_position).toBe('right')
  })
})

describe('prefs.get', () => {
  it('no refresh: the cached prefs, no network; defaults when the plugin is older', async () => {
    await paired({ ...EXT_STATE_EXAMPLE, prefs: { ...BROWSER_PREFS_DEFAULTS, bar_position: 'right', updated_at: 9 } })
    const { net } = world()
    expect(((await send('prefs.get', {})).data as BrowserPrefs).bar_position).toBe('right')
    const old = { ...EXT_STATE_EXAMPLE }
    delete old.prefs
    await chrome.storage.local.set({ [STORAGE_KEYS.stateCache]: { state: old, fetched_at: 2 } })
    expect((await send('prefs.get', {})).data).toEqual(BROWSER_PREFS_DEFAULTS)
    expect(net.requests({ path: '/ext/prefs' })).toHaveLength(0)
  })

  it('refresh: GET /ext/prefs; a change made in Hermes goes into the cache for every tab', async () => {
    await paired({ ...EXT_STATE_EXAMPLE, prefs: { ...BROWSER_PREFS_DEFAULTS, updated_at: 1762700000 } })
    const w = world()
    w.setServerPrefs({ only_favorites: true, updated_at: 1762700500 })
    const res = await send('prefs.get', { refresh: true })
    expect((res.data as BrowserPrefs).only_favorites).toBe(true)
    expect(w.net.requests({ path: '/ext/prefs', method: 'GET' })).toHaveLength(1)
    expect(cachedPrefs()?.only_favorites).toBe(true)
  })

  it('refresh with nothing changed does not rewrite the cache', async () => {
    const same = { ...BROWSER_PREFS_DEFAULTS, updated_at: 1762700000 }
    await paired({ ...EXT_STATE_EXAMPLE, prefs: same })
    world()
    let writes = 0
    chromeFake().events.storageChanged.addListener((changes) => {
      if (STORAGE_KEYS.stateCache in changes) writes++
    })
    await send('prefs.get', { refresh: true })
    expect(writes).toBe(0)
  })

  it('not paired: refresh does not invent a cache', async () => {
    world()
    await send('prefs.get', { refresh: true })
    expect(chromeFake().storage.has(STORAGE_KEYS.stateCache)).toBe(false)
  })
})

describe('a YouTube tab comes to the front', () => {
  it('tab activated: GET /ext/prefs, and a change made in Hermes reaches the cache (the bar may be off)', async () => {
    await paired({ ...EXT_STATE_EXAMPLE, prefs: { ...BROWSER_PREFS_DEFAULTS, bar_position: 'off', updated_at: 1762700000 } })
    const w = world()
    w.setServerPrefs({ bar_position: 'left', updated_at: 1762700900 })
    chromeFake().tabs.set(8, { id: 8, url: 'https://www.youtube.com/', active: true, status: 'complete' })
    chromeFake().events.tabActivated.emit({ tabId: 8, windowId: 1 })
    await expect.poll(() => cachedPrefs()?.bar_position).toBe('left')
    expect(w.net.requests({ path: '/ext/prefs', method: 'GET' })).toHaveLength(1)
  })

  it('window focus on a YouTube tab does the same; checks are spaced out', async () => {
    await paired()
    const w = world()
    chromeFake().tabs.set(8, { id: 8, url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ', active: true, status: 'complete' })
    for (let i = 0; i < 5; i++) chromeFake().events.windowFocus.emit(1)
    await expect.poll(() => w.net.requests({ path: '/ext/prefs', method: 'GET' }).length).toBe(1)
    await chromeFake().flush()
    expect(w.net.requests({ path: '/ext/prefs', method: 'GET' })).toHaveLength(1)
  })

  it('another site, no window, or not paired: no request', async () => {
    const w = world()
    chromeFake().tabs.set(9, { id: 9, url: 'https://www.youtube.com/', active: true, status: 'complete' })
    chromeFake().events.tabActivated.emit({ tabId: 9, windowId: 1 }) // not paired
    chromeFake().events.windowFocus.emit(-1)
    await chromeFake().flush()
    await paired()
    chromeFake().tabs.set(9, { id: 9, url: 'https://example.com/', active: true, status: 'complete' })
    chromeFake().events.tabActivated.emit({ tabId: 9, windowId: 1 })
    await chromeFake().flush()
    expect(w.net.requests({ path: '/ext/prefs' })).toHaveLength(0)
  })
})

// ------------------------------------------------------------------ keyboard shortcut

type Commands = { _key: string; suggested_key: Record<string, string>; description: string }

describe('keyboard shortcut', () => {
  const commands = (manifest as unknown as { commands?: Record<string, Commands> }).commands

  it('manifest: one command to open and close the bar, with a suggested key and no new permission', () => {
    expect(commands).toBeDefined()
    expect(Object.keys(commands!)).toEqual([BAR_COMMAND])
    const cmd = commands![BAR_COMMAND]
    expect(cmd.description.length).toBeGreaterThan(5)
    expect(Object.keys(cmd.suggested_key).sort()).toEqual(['default', 'mac'])
    const m = manifest as unknown as { permissions: string[]; web_accessible_resources?: unknown }
    expect([...m.permissions].sort()).toEqual(['alarms', 'scripting', 'storage', 'tabs'])
    expect(m.web_accessible_resources).toBeUndefined()
  })

  it("the suggested key does not fight YouTube's own shortcuts (single keys, Shift+key, Ctrl+arrows)", () => {
    for (const key of Object.values(commands![BAR_COMMAND].suggested_key)) {
      const parts = key.split('+')
      // Chrome wants Ctrl/Alt (Command/MacCtrl on a Mac); YouTube's player keys use none of these with Shift
      expect(parts.some((p) => ['Alt', 'Ctrl', 'Command', 'MacCtrl'].includes(p)), key).toBe(true)
      expect(parts).toContain('Shift')
      const letter = parts.at(-1)!
      expect(letter).toMatch(/^[A-Z]$/)
      // browser-wide combos people rely on
      for (const taken of ['Ctrl+Shift+T', 'Ctrl+Shift+N', 'Ctrl+Shift+I', 'Ctrl+Shift+J', 'Ctrl+Shift+B', 'Ctrl+Shift+Delete', 'Command+Shift+T', 'Command+Shift+N']) {
        expect(key).not.toBe(taken)
      }
    }
  })

  it('pressing it forwards a toggle to the YouTube tab it was pressed in', async () => {
    world()
    const tab = { id: 12, url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ' } as chrome.tabs.Tab
    chromeFake().tabResponder = () => ({ ok: true })
    chromeFake().events.command.emit(BAR_COMMAND, tab)
    await chromeFake().flush()
    expect(chromeFake().tabMessages).toEqual([[12, { type: BAR_TOGGLE_MESSAGE }]])
  })

  it('no active tab given: the active tab of the window; not YouTube = nothing', async () => {
    world()
    chromeFake().tabs.set(5, { id: 5, url: 'https://example.com/', active: true, status: 'complete' })
    chromeFake().events.command.emit(BAR_COMMAND, undefined)
    await chromeFake().flush()
    expect(chromeFake().tabMessages).toEqual([])
    chromeFake().tabs.set(5, { id: 5, url: 'https://www.youtube.com/', active: true, status: 'complete' })
    chromeFake().events.command.emit(BAR_COMMAND, undefined)
    await chromeFake().flush()
    expect(chromeFake().tabMessages).toEqual([[5, { type: BAR_TOGGLE_MESSAGE }]])
  })

  it('a tab without the content script (still loading) does not raise', async () => {
    world()
    chromeFake().events.command.emit(BAR_COMMAND, { id: 3, url: 'https://www.youtube.com/' } as chrome.tabs.Tab)
    await chromeFake().flush()
    expect(chromeFake().tabMessages).toHaveLength(1)
  })

  it('other commands are ignored', async () => {
    world()
    chromeFake().events.command.emit('something-else', { id: 3, url: 'https://www.youtube.com/' } as chrome.tabs.Tab)
    await chromeFake().flush()
    expect(chromeFake().tabMessages).toEqual([])
  })
})
