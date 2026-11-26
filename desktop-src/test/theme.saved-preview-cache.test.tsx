// New topic tab: a recovered preview that was saved (here or in another window) is not offered again on the next
// opening. The host's React Query hands a new mount the cached `GET /themes` at once (and keeps it fresh for 60 s;
// the mock below does the same), so the dialog reads the list again and decides only on that fresh read.
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Theme, ThemePreview, Video } from '../../shared/api-types'
import { PLUGIN_ID, RPC_CAPABILITY, rpcMethod } from '../../shared/ids'
import { ThemeDialog } from '../dialogs/theme'
import { setPluginContext } from '../lib/ctx'
import { registerLocales } from './locales'
import { click, flush, render } from './render'
import { createMockCtx, rpcError, sdkMock } from './sdk-mock'

// The host's default: data stays fresh for 60 s, so a new mount reads the cache instead of the server.
vi.mock('@hermes/plugin-sdk', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./sdk-mock')>()
  type Opts = Parameters<typeof actual.useQuery>[0]
  return { ...actual, useQuery: (o: Opts) => actual.useQuery({ staleTime: 60_000, ...o, ...(o.staleTime === undefined ? { staleTime: 60_000 } : {}) }) }
})

const NOW_S = Math.floor(Date.now() / 1000)
const CH = `UC${'1'.padStart(22, 'x')}`

function theme(over: Partial<Theme> = {}): Theme {
  return {
    id: 'th_1',
    query: 'AI agents',
    status: 'preview',
    created_at: NOW_S - 3600,
    name: 'AI Agents',
    icon: '🤖',
    tab_id: null,
    searches: ['ai agents'],
    seeds: [CH],
    include_terms: [],
    exclude_terms: [],
    last_search_at: NOW_S - 3600,
    cadence_days: 7,
    error: null,
    ...over
  }
}

let current: Theme
let themeReads: number

beforeEach(() => {
  const handle = createMockCtx(PLUGIN_ID)
  setPluginContext(handle.ctx)
  registerLocales(handle.ctx)
  current = theme()
  themeReads = 0
  sdkMock.restHandler = (rawPath, opts) => {
    const [path] = rawPath.split('?')
    const method = String(opts?.method ?? 'GET')
    const reply = (data: unknown) => Promise.resolve({ ok: true, data })
    if (method === 'GET' && path === '/themes') {
      themeReads += 1
      return reply({ items: [current] })
    }
    if (method === 'GET' && path === '/themes/th_1') {
      const video: Video = {
        id: 'vid00000001',
        channel_id: CH,
        title: 'Video 1',
        published_at: NOW_S - 86_400,
        description: null,
        channel_title: 'Channel 1',
        duration_s: 600,
        is_short: false,
        views: 1000,
        first_seen_at: NOW_S,
        origin: 'search'
      }
      const p: ThemePreview = {
        theme: current,
        items: [{ theme_id: 'th_1', video_id: video.id, verdict: 'keep', source: 'search', score: 0.9, reason: 'fits' }],
        videos: { [video.id]: video },
        seeds: [{ channel_id: CH, title: 'Channel 1', kept_videos: 1 }],
        channel_count: 1
      }
      return reply(p)
    }
    if (method === 'GET' && path === '/jobs') return reply({ items: [] })
    if (method === 'GET' && path === '/ai/status') return reply({ available: true, model: 'm', reason: null })
    if (method === 'GET') return reply({ items: [], total: 0 })
    return { ok: false, error: { code: 'not_found', message: `no route ${method} ${path}` } }
  }
  sdkMock.requestHandler = (method) => {
    if (method === 'runtime.describe') return { capabilities: [RPC_CAPABILITY] }
    if (method === rpcMethod('theme.save')) {
      current = theme({ status: 'saved', tab_id: 'tab_1' })
      return { ok: true, data: { theme_id: 'th_1', tab: { id: 'tab_1', name: 'AI Agents' }, folder_id: null, followed: [], to_subscribe: [], change_id: 7 } }
    }
    throw rpcError(-32601, `unknown method ${method}`)
  }
})

const phase = (root: ParentNode) => root.querySelector('[data-part="theme"]')?.getAttribute('data-phase')

describe('a recovered preview, once saved', () => {
  it('is not offered again on the next opening, even inside the host cache window', async () => {
    const first = render(<ThemeDialog onClose={vi.fn()} />)
    await flush(20)
    expect(phase(first.container)).toBe('preview')
    click(document.querySelector('[data-part="theme-primary"]'))
    await flush(20)
    expect(sdkMock.requests.filter((r) => r.method === rpcMethod('theme.save'))).toHaveLength(1)
    first.unmount()
    const reads = themeReads
    const again = render(<ThemeDialog onClose={vi.fn()} />)
    await flush(20)
    // the list was read again after the save, so the saved topic is no longer a preview to recover
    expect(themeReads).toBeGreaterThan(reads)
    expect(phase(again.container)).toBe('form')
  })

  it('saved from another window meanwhile: a cached list does not bring it back either', async () => {
    const first = render(<ThemeDialog onClose={vi.fn()} />)
    await flush(20)
    expect(phase(first.container)).toBe('preview')
    first.unmount()
    current = theme({ status: 'saved', tab_id: 'tab_1' }) // saved elsewhere; nothing invalidated this window's cache
    const reads = themeReads
    const again = render(<ThemeDialog onClose={vi.fn()} />)
    await flush(20)
    expect(themeReads).toBeGreaterThan(reads)
    expect(phase(again.container)).toBe('form')
  })

  it('a preview still waiting is offered again after the fresh read', async () => {
    const first = render(<ThemeDialog onClose={vi.fn()} />)
    await flush(20)
    first.unmount()
    const again = render(<ThemeDialog onClose={vi.fn()} />)
    await flush(20)
    expect(phase(again.container)).toBe('preview')
  })
})
