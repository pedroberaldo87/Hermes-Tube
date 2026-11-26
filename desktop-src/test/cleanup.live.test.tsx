// Cleanup fixes:
//  - the queue and the ex-subscriptions follow the extension's report without a reload, even when the
//    `queue.changed` event never arrives (the extension's server can live in a process with no Desktop window)
//    and the window is hidden (React Query skips `refetchInterval` while the document is hidden, and the host turns
//    off refetch on focus). The SDK mock below polls like the host: no interval fetch while hidden.
//  - an approval that times out re-reads the queue at once and says it may have gone through;
//  - failure codes from the extension become plain text in both languages (the list comes from the producer);
//  - "Not watched" without history: different text when a browser is already paired (online or not).
import { act } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Channel, ChannelRow, CleanupCandidate, CleanupView as CleanupData, QueueItem, StatusResponse } from '../../shared/api-types'
import { PLUGIN_ID, RPC_CAPABILITY, rpcMethod } from '../../shared/ids'
import { setPluginContext } from '../lib/ctx'
import { interpolate } from '../lib/i18n'
import { registerLocales } from './locales'
import enCleanup from '../locales/en/cleanup.json'
import ptCleanup from '../locales/pt-BR/cleanup.json'
import { CleanupPage } from '../pages/cleanup'
import { QUEUE_REASON_CODES, TIMEOUT_REREAD_MS } from '../pages/cleanup/model'
import { advance, click, flush, render } from './render'
import { readRepoFile } from './repo.mjs'
import { createMockCtx, sdkMock } from './sdk-mock'

// The host's React Query does not fetch on `refetchInterval` while the document is hidden.
vi.mock('@hermes/plugin-sdk', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./sdk-mock')>()
  type Opts = Parameters<typeof actual.useQuery>[0]
  return {
    ...actual,
    useQuery: (o: Opts) =>
      actual.useQuery({
        ...o,
        refetchInterval: (q: unknown) =>
          document.visibilityState === 'hidden' ? false : typeof o.refetchInterval === 'function' ? o.refetchInterval(q) : o.refetchInterval
      })
  }
})

// ------------------------------------------------------------------ texts

type Tree = { [k: string]: Tree | string }

function pick(tree: Tree, key: string): string {
  let node: Tree | string = tree
  for (const part of key.split('.')) node = (node as Tree)[part]
  if (typeof node !== 'string') throw new Error(`no text for key: ${key}`)
  return node
}

const en = (key: string, vars?: Record<string, string | number>) => interpolate(pick(enCleanup as unknown as Tree, key), vars)
const pt = (key: string, vars?: Record<string, string | number>) => interpolate(pick(ptCleanup as unknown as Tree, key), vars)

// ------------------------------------------------------------------ fixtures

const NOW_S = Math.floor(Date.now() / 1000)
const D = 86400
const cid = (n: number) => `UC${String(n).padStart(22, 'x')}`

function channel(n: number, over: Partial<Channel> = {}): Channel {
  return {
    id: cid(n),
    title: `Channel ${n}`,
    relation: 'subscribed',
    source: 'extension',
    added_at: NOW_S - 400 * D,
    handle: `@ch${n}`,
    thumb: null,
    url: null,
    folder_id: null,
    favorite: false,
    muted: false,
    unsubscribed_at: null,
    last_video_at: NOW_S - 200 * D,
    videos_per_week: 0,
    shorts_ratio: null,
    ai_note: null,
    tag_ids: [],
    ...over
  }
}

const cand = (n: number, group: CleanupCandidate['group'], why: string): CleanupCandidate => ({
  id: `cc_${n}`,
  channel_id: cid(n),
  group,
  why,
  status: 'pending',
  scan_id: 'scan_1',
  created_at: NOW_S - D
})

function view(candidates: CleanupCandidate[]): CleanupData {
  return {
    scan: { scan_id: 'scan_1', created_at: NOW_S - D, model: 'claude-haiku-5-5', candidates },
    channels: Object.fromEntries(candidates.map((c) => [c.channel_id, channel(Number(c.id.slice(3)))]))
  }
}

function qitem(id: string, n: number, status: QueueItem['status'], over: Partial<QueueItem> = {}): QueueItem {
  return {
    id,
    channel_id: cid(n),
    action: 'unsubscribe',
    status,
    approved_at: NOW_S - 60,
    approved_via: 'desktop_rpc',
    created_at: NOW_S - 60,
    updated_at: NOW_S - 30,
    reason: null,
    error: null,
    device_id: null,
    ...over
  }
}

function status(over: Partial<StatusResponse> = {}): StatusResponse {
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
    rss_fallback_channels: 0,
    ...over
  }
}

// ------------------------------------------------------------------ fake backend

interface Req {
  method: string
  path: string
  query: Record<string, string>
  body: unknown
}
type Route = (req: Req) => unknown

let routes: Record<string, Route>
let calls: Req[]
let rpcs: Record<string, (params: Record<string, unknown> | undefined) => unknown>

const pendingOf = (items: QueueItem[]) => items.filter((i) => i.status === 'approved' || i.status === 'running').length

function install(): void {
  sdkMock.restHandler = (rawPath, opts) => {
    const [path, qs = ''] = rawPath.split('?')
    const method = String(opts?.method ?? 'GET')
    const req: Req = { method, path, query: Object.fromEntries(new URLSearchParams(qs)), body: opts?.body }
    calls.push(req)
    const key = Object.keys(routes).find((k) => {
      const [m, p] = k.split(' ')
      return m === method && new RegExp(`^${p.replace(/\{\w+\}/g, '[^/]+')}$`).test(path)
    })
    if (!key) return { ok: false, error: { code: 'not_found', message: `no route ${method} ${path}` } }
    return Promise.resolve()
      .then(() => routes[key](req))
      .then(
        (data) => ({ ok: true, data }),
        (error) => ({ ok: false, error })
      )
  }
  sdkMock.requestHandler = (method, params) => {
    if (method === 'runtime.describe') return { capabilities: [RPC_CAPABILITY] }
    const short = method.slice(`plugin.${PLUGIN_ID}.`.length)
    const h = rpcs[short]
    if (!h) throw Object.assign(new Error(`unknown method ${method}`), { code: -32601 })
    return h(params)
  }
}

/** World where the extension can finish item `q_1` (channel 1) behind the screen's back. */
function extensionWorld() {
  const w = { ran: false }
  routes = {
    'GET /cleanup': () => view([cand(2, 'stale', 'No new video in 200 days.')]),
    'GET /status': () => status({ queue_pending: w.ran ? 0 : 1 }),
    'GET /queue': () => {
      const items = [w.ran ? qitem('q_1', 1, 'done', { updated_at: NOW_S - 5 }) : qitem('q_1', 1, 'approved')]
      return { items, pending: pendingOf(items) }
    },
    'GET /channels': (req) => {
      if (req.query.relation === 'ex') {
        const rows: ChannelRow[] = w.ran ? [{ channel: channel(1, { relation: 'ex', unsubscribed_at: NOW_S - 5 }), new_count: 0, watched_90d: 2 }] : []
        return { items: rows, total: rows.length }
      }
      if (req.query.ids) return { items: req.query.ids.split(',').map((id) => ({ channel: channel(Number(id.replace(/^UCx*/, ''))), new_count: 0, watched_90d: 2 })), total: 1 }
      return { items: [{ channel: channel(99), new_count: 0, watched_90d: 4 }], total: 3 }
    }
  }
  return w
}

const q = (root: ParentNode, sel: string) => root.querySelector<HTMLElement>(sel)
const qa = (root: ParentNode, sel: string) => [...root.querySelectorAll<HTMLElement>(sel)]
const queueRows = (root: ParentNode, s: string) => qa(root, `[data-part="cleanup-queue"] li[data-status="${s}"]`)
const exRow = (root: ParentNode, n: number) => q(root, `[data-part="ex-row"][data-channel="${cid(n)}"]`)
const restTo = (method: string, path: string) => calls.filter((c) => c.method === method && c.path === path)
const lastNotification = () => sdkMock.notifications[sdkMock.notifications.length - 1] as { kind: string; message: string }

let visibility: DocumentVisibilityState = 'visible'

function setVisibility(next: DocumentVisibilityState): void {
  visibility = next
  act(() => {
    document.dispatchEvent(new Event('visibilitychange'))
  })
}

async function mount() {
  const v = render(<CleanupPage />)
  await flush(15)
  return v
}

beforeEach(() => {
  visibility = 'visible'
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => visibility })
  const handle = createMockCtx(PLUGIN_ID)
  setPluginContext(handle.ctx)
  registerLocales(handle.ctx)
  calls = []
  rpcs = {}
  routes = {}
  install()
})

afterEach(() => {
  visibility = 'visible'
  vi.useRealTimers()
})

// ------------------------------------------------------------------ 1 · the queue follows the extension

describe('the queue follows the extension without a reload (no event)', () => {
  it('hidden window: the finished item and the ex-subscription show up by themselves', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: false })
    const w = extensionWorld()
    setVisibility('hidden')
    const v = await mount()
    expect(queueRows(v.container, 'waiting')).toHaveLength(1)
    expect(exRow(v.container, 1)).toBeNull()
    w.ran = true // the extension ran the item; `queue.changed` never reaches this window
    await advance(15_000)
    expect(queueRows(v.container, 'done')).toHaveLength(1)
    expect(queueRows(v.container, 'waiting')).toHaveLength(0)
    expect(exRow(v.container, 1)).not.toBeNull()
  })

  it('coming back to the window reads the queue again at once', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: false })
    const w = extensionWorld()
    setVisibility('hidden')
    const v = await mount()
    w.ran = true
    await advance(500)
    expect(queueRows(v.container, 'waiting')).toHaveLength(1)
    setVisibility('visible')
    await flush(15)
    expect(queueRows(v.container, 'done')).toHaveLength(1)
    expect(exRow(v.container, 1)).not.toBeNull()
  })

  it('an idle queue in a hidden window is not read over and over', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: false })
    routes = extensionWorld() && {
      ...routes,
      'GET /queue': () => ({ items: [], pending: 0 })
    }
    setVisibility('hidden')
    await mount()
    const before = restTo('GET', '/queue').length
    await advance(60_000)
    expect(restTo('GET', '/queue').length).toBe(before)
  })

  it('an item the server no longer lists (undone elsewhere) does not keep the hidden-window poll alive', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: false })
    routes = {
      'GET /cleanup': () => view([cand(1, 'stale', 'No new video in 200 days.')]),
      'GET /status': () => status(),
      // the item was undone from another window right away: the server lists nothing active
      'GET /queue': () => ({ items: [], pending: 0 }),
      'GET /channels': () => ({ items: [], total: 0 })
    }
    rpcs['cleanup.approve'] = () => ({ ok: true, data: { items: [qitem('q_1', 1, 'approved')] } })
    const v = await mount()
    click(q(v.container, '[data-part="group-select"]'))
    click(q(v.container, '[data-part="review"]'))
    await flush()
    click(q(v.container, '[data-part="approval-confirm"]'))
    await flush(20)
    expect(sdkMock.requests.filter((r) => r.method === rpcMethod('cleanup.approve'))).toHaveLength(1)
    expect(lastNotification().kind).toBe('success')
    setVisibility('hidden')
    // the idle tick React Query scheduled while the window was visible still runs once
    await advance(31_000)
    const before = restTo('GET', '/queue').length
    await advance(60_000)
    expect(restTo('GET', '/queue').length).toBe(before)
  })
})

// ------------------------------------------------------------------ 2 · approval that times out

describe('approval that times out', () => {
  it('reads the queue again at once and says the request may have gone through', async () => {
    const w = { queued: false }
    routes = {
      'GET /cleanup': () => view(w.queued ? [] : [cand(1, 'stale', 'No new video in 200 days.')]),
      'GET /status': () => status(),
      'GET /queue': () => {
        const items = w.queued ? [qitem('q_1', 1, 'approved')] : []
        return { items, pending: items.length }
      },
      'GET /channels': () => ({ items: [], total: 0 })
    }
    rpcs['cleanup.approve'] = () => {
      w.queued = true // the server queued it, but the answer never came back in time
      throw new Error('Request timed out after 30000ms')
    }
    const v = await mount()
    click(q(v.container, '[data-part="group-select"]'))
    click(q(v.container, '[data-part="review"]'))
    await flush()
    const before = restTo('GET', '/queue').length
    click(q(v.container, '[data-part="approval-confirm"]'))
    await flush(20)
    expect(sdkMock.requests.filter((r) => r.method === rpcMethod('cleanup.approve'))).toHaveLength(1)
    expect(restTo('GET', '/queue').length).toBeGreaterThan(before)
    expect(queueRows(v.container, 'waiting')).toHaveLength(1)
    expect(v.text()).not.toContain(en('approve.failed', { error: '' }).trim())
    expect(lastNotification().message).toBe(en('approve.timeout'))
  })

  /** The RPC times out and the server writes the item only after the first re-read. */
  function lateWorld() {
    const w = { queued: false }
    routes = {
      'GET /cleanup': () => view([cand(1, 'stale', 'No new video in 200 days.')]),
      'GET /status': () => status(),
      'GET /queue': () => {
        const items = w.queued ? [qitem('q_1', 1, 'approved')] : []
        return { items, pending: items.length }
      },
      'GET /channels': () => ({ items: [], total: 0 })
    }
    rpcs['cleanup.approve'] = () => {
      throw new Error('Request timed out after 30000ms')
    }
    return w
  }

  async function approveAndTimeOut(root: HTMLElement) {
    click(q(root, '[data-part="group-select"]'))
    click(q(root, '[data-part="review"]'))
    await flush()
    click(q(root, '[data-part="approval-confirm"]'))
    await flush(20)
    expect(lastNotification().message).toBe(en('approve.timeout'))
  }

  it('reads the queue once more a moment later, when the server may have written it', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: false })
    const w = lateWorld()
    const v = await mount()
    await approveAndTimeOut(v.container)
    expect(queueRows(v.container, 'waiting')).toHaveLength(0)
    w.queued = true // written after the first re-read
    const before = restTo('GET', '/queue').length
    await advance(TIMEOUT_REREAD_MS + 500)
    // well before the idle poll (30 s): exactly one more read, and it shows the item
    expect(restTo('GET', '/queue').length).toBe(before + 1)
    expect(queueRows(v.container, 'waiting')).toHaveLength(1)
  })

  it('without the item on the server, the later read happens once, not over and over', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: false })
    lateWorld()
    const v = await mount()
    await approveAndTimeOut(v.container)
    const before = restTo('GET', '/queue').length
    await advance(20_000)
    expect(restTo('GET', '/queue').length).toBe(before + 1)
  })

  it('the later read is dropped when the screen goes away', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: false })
    lateWorld()
    const v = await mount()
    await approveAndTimeOut(v.container)
    await advance(1)
    v.unmount()
    await flush()
    expect(vi.getTimerCount()).toBe(0)
  })
})

// ------------------------------------------------------------------ 3 · failure codes in plain words

/** Reasons the extension sends (read from the producer, not copied by hand). */
function producerReasons(): string[] {
  const src = readRepoFile('extension/src/background/queue.ts')
  const block = /export const QUEUE_REASONS = \[([\s\S]*?)\] as const/.exec(src)
  if (!block) throw new Error('QUEUE_REASONS not found in extension/src/background/queue.ts')
  return [...block[1].matchAll(/'([a-z_]+)'/g)].map((m) => m[1])
}

describe('failure codes from the extension', () => {
  it('every code the extension can send has a text in both languages', () => {
    const codes = producerReasons()
    expect(codes.length).toBeGreaterThan(10)
    expect([...QUEUE_REASON_CODES].sort()).toEqual([...codes].sort())
    for (const code of codes) {
      expect(() => en(`queue.reason.${code}`), code).not.toThrow()
      expect(() => pt(`queue.reason.${code}`), code).not.toThrow()
    }
  })

  it('a failed item shows the reason in words, never the raw code; an unknown code falls back', async () => {
    const codes = producerReasons()
    // created in this order (the queue shows the oldest first)
    const items = [
      ...codes.map((code, i) => qitem(`q_${i}`, i + 1, 'failed', { error: code, created_at: NOW_S - 100 + i })),
      qitem('q_x', 90, 'failed', { error: 'brand_new_code', created_at: NOW_S - 10 })
    ]
    routes = {
      'GET /cleanup': () => view([]),
      'GET /status': () => status(),
      'GET /queue': () => ({ items, pending: 0 }),
      'GET /channels': () => ({ items: [], total: 0 })
    }
    const v = await mount()
    const rows = queueRows(v.container, 'failed')
    expect(rows).toHaveLength(codes.length + 1)
    codes.forEach((code, i) => {
      expect(rows[i].textContent).toContain(en('queue.status.failed', { reason: en(`queue.reason.${code}`) }))
      // the raw code never ends the line ("failed: stopped" alone), only its sentence
      expect(rows[i].textContent?.trim()).not.toMatch(new RegExp(`${en('queue.status.failed', { reason: code })}$`))
    })
    expect(rows[codes.length].textContent).toContain(en('queue.status.failed_unknown'))
    expect(rows[codes.length].textContent).not.toContain('brand_new_code')
  })

  it('in PT-BR the reason is in Portuguese', async () => {
    sdkMock.locale.set('pt-BR')
    routes = {
      'GET /cleanup': () => view([]),
      'GET /status': () => status(),
      'GET /queue': () => ({ items: [qitem('q_1', 1, 'failed', { error: 'tab_closed' })], pending: 0 }),
      'GET /channels': () => ({ items: [], total: 0 })
    }
    const v = await mount()
    const row = queueRows(v.container, 'failed')[0]
    expect(row.textContent).toContain(pt('queue.status.failed', { reason: pt('queue.reason.tab_closed') }))
    expect(row.textContent).not.toContain('tab_closed')
    sdkMock.locale.set('en')
  })
})

// ------------------------------------------------------------------ 4 · "Not watched" without history

describe('"Not watched" without watch history', () => {
  function noHistory(devices: unknown[] | null) {
    routes = {
      'GET /cleanup': () => view([cand(1, 'stale', 'No new video in 200 days.')]),
      'GET /status': () => status(),
      'GET /queue': () => ({ items: [], pending: 0 }),
      'GET /channels': (req) =>
        req.query.relation === 'ex' || req.query.ids ? { items: [], total: 0 } : { items: [{ channel: channel(99), new_count: 0, watched_90d: null }], total: 3 },
      ...(devices ? { 'GET /devices': () => ({ items: devices }) } : {})
    }
  }
  const ignored = (root: ParentNode) => q(root, '[data-part="cleanup-group"][data-group="ignored"]')

  it('extension connected, no history yet: says what is missing and does not ask to connect', async () => {
    noHistory([{ id: 'dev_1', name: 'Chrome', created_at: NOW_S - D, last_seen: NOW_S - 10, revoked_at: null, origin: null }])
    const v = await mount()
    const group = ignored(v.container)!
    expect(group.textContent).toContain(en('groups.ignored.needs_history_paired'))
    expect(group.textContent).not.toContain(en('groups.ignored.needs_history'))
    expect(qa(group, 'button').map((b) => b.textContent)).not.toContain(en('actions.connect'))
  })

  it('browser paired but offline (closed): the text does not say the extension is connected', async () => {
    noHistory([{ id: 'dev_1', name: 'Chrome', created_at: NOW_S - D, last_seen: NOW_S - 9 * D, revoked_at: null, origin: null }])
    routes['GET /status'] = () => status({ devices_online: 0 })
    const v = await mount()
    const group = ignored(v.container)!
    expect(group.textContent).toContain(en('groups.ignored.needs_history_paired'))
    expect(en('groups.ignored.needs_history_paired')).not.toMatch(/\bconnected\b/i)
    expect(pt('groups.ignored.needs_history_paired')).not.toMatch(/\bconectad[ao]\b/i)
    expect(en('groups.ignored.needs_history_paired')).toMatch(/\bpaired\b/i)
    expect(pt('groups.ignored.needs_history_paired')).toMatch(/\bpareado\b/i)
  })

  it('no extension: explains and offers to connect', async () => {
    noHistory([])
    const v = await mount()
    const group = ignored(v.container)!
    expect(group.textContent).toContain(en('groups.ignored.needs_history'))
    expect(qa(group, 'button').map((b) => b.textContent)).toContain(en('actions.connect'))
  })

  it('with history: no notice at all', async () => {
    noHistory([{ id: 'dev_1', name: 'Chrome', created_at: NOW_S - D, last_seen: NOW_S - 10, revoked_at: null, origin: null }])
    routes['GET /channels'] = (req) =>
      req.query.relation === 'ex' || req.query.ids ? { items: [], total: 0 } : { items: [{ channel: channel(99), new_count: 0, watched_90d: 3 }], total: 3 }
    const v = await mount()
    expect(ignored(v.container)).toBeNull()
  })
})
