// What the browser changes shows up here without a reload. The extension's writes may come from another process, so no
// event is guaranteed: while the window is visible, the panel, Manage and the history read the newest history entries
// every few seconds and, when they changed (a new entry, or an entry undone), read the library again — within 10 s.
// A hidden window does not poll; coming back to it reads at once.
import { act } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ChangeRecord, Channel, ChannelRow, Folder, StatusResponse } from '../../shared/api-types'
import { PLUGIN_ID } from '../../shared/ids'
import { HistoryDialog } from '../dialogs/history'
import { setPluginContext } from '../lib/ctx'
import { bindWindowVisibility } from '../lib/status'
import { registerLocales } from './locales'
import { LIVE_POLL_IDLE_MS, LIVE_POLL_MS } from '../lib/live'
import { restCall } from '../lib/rest'
import { ManageView } from '../pages/manage'
import { SubscriptionsPane } from '../panes'
import { PANE_KEYS } from '../panes/prefs'
import { $, $$, type FakeRest, installFakeRest } from './fake-rest'
import { advance, flush, render } from './render'
import { createMockCtx } from './sdk-mock'

vi.mock('@hermes/plugin-sdk', async (importOriginal) => {
  const mod = await importOriginal<Record<string, unknown>>()
  const { createElement } = await import('react')
  type AnyProps = Record<string, unknown>
  const SearchField = ({ onChange, value, inputRef, onClear: _c, variant: _v, ...rest }: AnyProps) =>
    createElement('input', {
      'data-slot': 'search-field',
      ref: inputRef,
      value,
      onChange: (e: { target: { value: string } }) => (onChange as (v: string) => void)?.(e.target.value),
      ...rest
    })
  return { ...mod, SearchField }
})

const NOW_S = 1_762_900_000
const A = 'UCaaaaaaaaaaaaaaaaaaaaaa'

function channel(id: string, title: string, folderId: string | null): Channel {
  return {
    id,
    title,
    relation: 'subscribed',
    source: 'extension',
    added_at: NOW_S - 86400,
    handle: null,
    thumb: null,
    url: null,
    folder_id: folderId,
    favorite: false,
    muted: false,
    unsubscribed_at: null,
    last_video_at: NOW_S,
    videos_per_week: 1,
    shorts_ratio: 0,
    ai_note: null,
    tag_ids: []
  }
}

function status(): StatusResponse {
  return {
    new_total: 0,
    new_by_tab: [],
    fav_new: [],
    ext_endpoint_up: true,
    last_rss_at: NOW_S - 60,
    refresh_running: false,
    queue_pending: 0,
    search_pending: 0,
    devices_online: 1,
    ext_port: 47615,
    rss_down_since: null,
    rss_fallback_channels: 0
  }
}

let world: { folders: Folder[]; channels: Channel[]; changes: ChangeRecord[] }
let rest: FakeRest
let visibility: DocumentVisibilityState
let storage: Map<string, unknown>

function setVisibility(next: DocumentVisibilityState) {
  visibility = next
  document.dispatchEvent(new Event('visibilitychange'))
}

/** What the extension does through its own server: the library changes and a history entry is written. */
function extensionMoves(id: string, folderId: string) {
  const c = world.channels.find((x) => x.id === id)!
  c.folder_id = folderId
  const next = (world.changes[0]?.id ?? 0) + 1
  world.changes.unshift({ id: next, ts: NOW_S, actor: 'extension', action: 'channel_update', payload: { label: c.title, fields: ['folder_id'] }, undo: { channel_id: id, before: {} }, group_id: null, undone_at: null })
}

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(NOW_S * 1000)
  visibility = 'visible'
  // jsdom says no window has the focus; here the window is the one in front unless a test says otherwise
  vi.spyOn(document, 'hasFocus').mockReturnValue(true)
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => visibility })
  Object.defineProperty(document, 'hidden', { configurable: true, get: () => visibility === 'hidden' })
  world = {
    folders: [
      { id: 'f_tech', name: 'Tech', parent_id: null, color: null, sort: 0 },
      { id: 'f_food', name: 'Food', parent_id: null, color: null, sort: 1 }
    ],
    channels: [channel(A, 'Alpha', 'f_tech')],
    changes: [{ id: 1, ts: NOW_S - 600, actor: 'user', action: 'folder_create', payload: { label: 'Food' }, undo: { folder_id: 'f_food' }, group_id: null, undone_at: null }]
  }
  rest = installFakeRest({
    'GET /folders': () => ({ items: world.folders.map((f) => ({ ...f })) }),
    'GET /channels': (): { items: ChannelRow[]; total: number } => ({
      items: world.channels.map((c) => ({ channel: { ...c }, new_count: 0, watched_90d: null })),
      total: world.channels.length
    }),
    'GET /state': () => ({ counts: { total: 0, by_tab: {}, by_folder: {}, by_channel: {} }, videos: {} }),
    'GET /status': () => status(),
    'GET /tabs': () => ({ items: [] }),
    'GET /tags': () => ({ items: [] }),
    'GET /devices': () => ({ items: [] }),
    'GET /demo': () => ({ loaded: false }),
    'GET /changes': (req) => ({ items: world.changes.slice(0, Number(req.query.limit ?? 50)).map((c) => ({ ...c })) })
  })
  const h = createMockCtx(PLUGIN_ID)
  storage = h.storage
  setPluginContext(h.ctx)
  registerLocales(h.ctx)
  // the shell binds the window's visibility through the ctx at register (main.tsx); the screens only read it
  bindWindowVisibility(h.ctx)
})

afterEach(() => {
  Reflect.deleteProperty(document, 'visibilityState')
  Reflect.deleteProperty(document, 'hidden')
  vi.restoreAllMocks()
})

const parentInPane = (root: ParentNode, id: string) =>
  $(root, `[role="treeitem"][data-id="channel:${id}"]`)?.parentElement?.closest('[role="treeitem"]')?.getAttribute('data-id') ?? null

async function mountPane() {
  // folders open, so the channel rows are drawn
  storage.set(PANE_KEYS.expanded, ['folder:f_tech', 'folder:f_food'])
  const view = render(<SubscriptionsPane />)
  await flush(12)
  return view
}

describe('live: a change made in the browser', () => {
  it('the poll is no slower than 10 s', () => {
    expect(LIVE_POLL_MS).toBeLessThanOrEqual(10_000)
  })

  it('reaches the panel within 10 s with the window visible, and only a changed history reads the library again', async () => {
    const view = await mountPane()
    expect(parentInPane(view.container, A)).toBe('folder:f_tech')
    const channelReads = rest.callsTo('GET', '/channels').length

    // nothing changed: the history is read, the library is not
    await advance(LIVE_POLL_MS)
    expect(rest.callsTo('GET', '/changes').length).toBeGreaterThan(0)
    expect(rest.callsTo('GET', '/channels').length).toBe(channelReads)

    extensionMoves(A, 'f_food')
    await advance(LIVE_POLL_MS)
    await flush(8)
    expect(parentInPane(view.container, A)).toBe('folder:f_food')
  })

  it('an undo made in the browser (an entry marked undone) also counts as a change', async () => {
    const view = await mountPane()
    world.channels[0].folder_id = 'f_food'
    world.changes[0] = { ...world.changes[0], undone_at: NOW_S }
    await advance(LIVE_POLL_MS)
    await flush(8)
    expect(parentInPane(view.container, A)).toBe('folder:f_food')
  })

  it('a hidden window does not poll; coming back reads at once', async () => {
    const view = await mountPane()
    setVisibility('hidden')
    await flush()
    const before = rest.callsTo('GET', '/changes').length
    extensionMoves(A, 'f_food')
    await advance(LIVE_POLL_MS * 3)
    expect(rest.callsTo('GET', '/changes').length).toBe(before)
    expect(parentInPane(view.container, A)).toBe('folder:f_tech')

    setVisibility('visible')
    await flush(12)
    expect(rest.callsTo('GET', '/changes').length).toBeGreaterThan(before)
    expect(parentInPane(view.container, A)).toBe('folder:f_food')
  })

  it('reaches Manage within 10 s', async () => {
    const view = render(<ManageView />)
    await flush(15)
    const folderCell = () => $(view.container, '[data-part="manage-row"] [data-col="folder"]')?.textContent ?? ''
    expect(folderCell()).toContain('Tech')
    extensionMoves(A, 'f_food')
    await advance(LIVE_POLL_MS)
    await flush(10)
    expect(folderCell()).toContain('Food')
  })

  it('reaches the history within 10 s', async () => {
    const view = render(<HistoryDialog onClose={() => undefined} />)
    await flush(12)
    expect($$(view.container, '[data-part="history-row"]')).toHaveLength(1)
    extensionMoves(A, 'f_food')
    await advance(LIVE_POLL_MS)
    await flush(10)
    expect($$(view.container, '[data-part="history-row"]')).toHaveLength(2)
  })

  it('a new entry written by a change made in this window does not read the other routes again', async () => {
    await mountPane()
    rest.routes['PATCH /channels/{id}'] = (req) => {
      const c = world.channels.find((x) => x.id === req.params.id)!
      Object.assign(c, req.body as Partial<Channel>)
      const next = (world.changes[0]?.id ?? 0) + 1
      world.changes.unshift({ id: next, ts: NOW_S, actor: 'user', action: 'channel_update', payload: { label: c.title, fields: ['folder_id'] }, undo: { channel_id: c.id, before: {} }, group_id: null, undone_at: null })
      return { ...c }
    }
    await act(async () => {
      await restCall('PATCH /channels/{id}', { path: { id: A }, body: { folder_id: 'f_food' } })
    })
    const reads = () => ['/folders', '/channels', '/state'].map((p) => rest.callsTo('GET', p).length)
    const before = reads()
    const pulses = rest.callsTo('GET', '/changes').length
    await advance(LIVE_POLL_MS)
    await flush(8)
    expect(rest.callsTo('GET', '/changes').length).toBeGreaterThan(pulses)
    expect(reads()).toEqual(before)

    // a change from somewhere else still reads them again
    extensionMoves(A, 'f_tech')
    await advance(LIVE_POLL_MS)
    await flush(8)
    expect(rest.callsTo('GET', '/channels').length).toBeGreaterThan(before[1])
  })

  it('a visible window without focus reads the history every 15 s instead', async () => {
    let focused = true
    vi.spyOn(document, 'hasFocus').mockImplementation(() => focused)
    await mountPane()
    focused = false
    window.dispatchEvent(new Event('blur'))
    await flush()
    const start = rest.callsTo('GET', '/changes').length
    await advance(LIVE_POLL_MS + 100)
    expect(rest.callsTo('GET', '/changes').length).toBe(start)
    await advance(LIVE_POLL_IDLE_MS - LIVE_POLL_MS)
    expect(rest.callsTo('GET', '/changes').length).toBe(start + 1)
    expect(LIVE_POLL_IDLE_MS).toBe(15_000)
    // focus again: reads at once, then at the usual pace
    focused = true
    window.dispatchEvent(new Event('focus'))
    await flush(4)
    const back = rest.callsTo('GET', '/changes').length
    expect(back).toBeGreaterThan(start + 1)
    await advance(LIVE_POLL_MS + 100)
    expect(rest.callsTo('GET', '/changes').length).toBeGreaterThan(back)
  })

  it('unmounted: no timer and no listener left polling', async () => {
    const view = await mountPane()
    view.unmount()
    const before = rest.calls.length
    await advance(LIVE_POLL_MS * 3)
    setVisibility('hidden')
    setVisibility('visible')
    await flush()
    expect(rest.calls.length).toBe(before)
  })
})
