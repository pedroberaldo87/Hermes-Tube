// New topic tab: a preview that was ready but never saved (the page reloaded, the stored job is gone) is offered
// again when the dialog opens, with the same actions (save or discard), instead of an empty field. Discarding it
// means it is not offered again. Uses only what the backend already serves (`GET /themes`, `GET /themes/{id}`).
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Theme, ThemePreview, Video } from '../../shared/api-types'
import { PLUGIN_ID, RPC_CAPABILITY, rpcMethod } from '../../shared/ids'
import { ThemeDialog } from '../dialogs/theme'
import { DISMISSED_KEY, pickRecoverable } from '../dialogs/theme/model'
import { setPluginContext } from '../lib/ctx'
import { interpolate } from '../lib/i18n'
import { registerLocales } from './locales'
import enTheme from '../locales/en/theme.json'
import ptTheme from '../locales/pt-BR/theme.json'
import { click, flush, render } from './render'
import { createMockCtx, rpcError, sdkMock } from './sdk-mock'

type Tree = { [k: string]: Tree | string }

function pick(tree: Tree, key: string): string {
  let node: Tree | string = tree
  for (const part of key.split('.')) node = (node as Tree)[part]
  if (typeof node !== 'string') throw new Error(`no text for key: ${key}`)
  return node
}

const en = (key: string, vars?: Record<string, string | number>) => interpolate(pick(enTheme as unknown as Tree, key), vars)

const NOW_S = Math.floor(Date.now() / 1000)
const DAY = 86_400
const cid = (n: number) => `UC${String(n).padStart(22, 'x')}`
const vid = (n: number) => `vid${String(n).padStart(8, '0')}`

function theme(id: string, over: Partial<Theme> = {}): Theme {
  return {
    id,
    query: 'AI agents',
    status: 'preview',
    created_at: NOW_S - 3600,
    name: 'AI Agents',
    icon: '🤖',
    tab_id: null,
    searches: ['ai agents'],
    seeds: [cid(1)],
    include_terms: [],
    exclude_terms: [],
    last_search_at: NOW_S - 3600,
    cadence_days: 7,
    error: null,
    ...over
  }
}

function preview(t: Theme): ThemePreview {
  const videos: Record<string, Video> = {}
  const items = [1, 2, 3].map((n) => {
    videos[vid(n)] = {
      id: vid(n),
      channel_id: cid(1),
      title: `Video ${n}`,
      published_at: NOW_S - n * DAY,
      description: null,
      channel_title: 'Channel 1',
      duration_s: 600,
      is_short: false,
      views: 1000,
      first_seen_at: NOW_S,
      origin: 'search'
    }
    return { theme_id: t.id, video_id: vid(n), verdict: 'keep' as const, source: 'search' as const, score: 0.9, reason: `Reason ${n}` }
  })
  return { theme: t, items, videos, seeds: [{ channel_id: cid(1), title: 'Channel 1', kept_videos: 3 }], channel_count: 1 }
}

let themes: Theme[]
let storage: Map<string, unknown>

function install(): void {
  sdkMock.restHandler = (rawPath, opts) => {
    const [path] = rawPath.split('?')
    const method = String(opts?.method ?? 'GET')
    const reply = (data: unknown) => Promise.resolve({ ok: true, data })
    if (method === 'GET' && path === '/themes') return reply({ items: themes })
    const one = /^\/themes\/([^/]+)$/.exec(path)
    if (method === 'GET' && one) {
      const t = themes.find((x) => x.id === decodeURIComponent(one[1]))
      return t ? reply(preview(t)) : { ok: false, error: { code: 'not_found', message: 'no topic' } }
    }
    if (method === 'GET' && path === '/channels') return reply({ items: [], total: 0 })
    if (method === 'GET' && path === '/jobs') return reply({ items: [] })
    if (method === 'GET' && path.startsWith('/jobs/')) return { ok: false, error: { code: 'not_found', message: 'job purged' } }
    if (method === 'GET' && path === '/ai/status') return reply({ available: true, model: 'm', reason: null })
    return { ok: false, error: { code: 'not_found', message: `no route ${method} ${path}` } }
  }
  sdkMock.requestHandler = (method, params) => {
    if (method === 'runtime.describe') return { capabilities: [RPC_CAPABILITY] }
    if (method === rpcMethod('theme.save')) {
      const id = (params as { theme_id: string }).theme_id
      return { ok: true, data: { theme_id: id, tab: { id: 'tab_1', name: 'AI Agents' }, folder_id: null, followed: [], to_subscribe: [], change_id: 7 } }
    }
    throw rpcError(-32601, `unknown method ${method}`)
  }
}

const q = (root: ParentNode, sel: string) => root.querySelector<HTMLElement>(sel)
const phase = (root: ParentNode) => q(root, '[data-part="theme"]')?.getAttribute('data-phase')
const primary = () => q(document, '[data-part="theme-primary"]')
const secondary = () => q(document, '[data-part="theme-secondary"]')

async function open(props: Partial<Parameters<typeof ThemeDialog>[0]> = {}) {
  const onClose = vi.fn()
  const v = render(<ThemeDialog onClose={onClose} {...props} />)
  await flush(20)
  return { v, onClose }
}

beforeEach(() => {
  const handle = createMockCtx(PLUGIN_ID)
  setPluginContext(handle.ctx)
  registerLocales(handle.ctx)
  storage = handle.storage
  themes = []
  install()
})

describe('a ready preview that was never saved', () => {
  it('opening the dialog shows it with save and discard, not the empty field', async () => {
    themes = [theme('th_1')]
    const { v } = await open()
    expect(phase(v.container)).toBe('preview')
    expect(v.text()).toContain(en('preview.recovered_title'))
    expect(primary()?.textContent).toContain(en('footer.save'))
    expect(secondary()?.textContent).toBe(en('footer.discard'))
  })

  it('saving it calls theme.save with that topic', async () => {
    themes = [theme('th_1')]
    await open()
    click(primary())
    await flush(20)
    const saves = sdkMock.requests.filter((r) => r.method === rpcMethod('theme.save'))
    expect(saves.map((r) => (r.params as { theme_id: string }).theme_id)).toEqual(['th_1'])
  })

  it('discarding it closes the dialog, and the next opening starts at the field', async () => {
    themes = [theme('th_1')]
    const first = await open()
    click(secondary())
    expect(first.onClose).toHaveBeenCalled()
    first.v.unmount()
    const again = await open()
    expect(phase(again.v.container)).toBe('form')
  })

  it('the stored job is gone (page reloaded later): the preview comes back instead of "expired"', async () => {
    themes = [theme('th_1')]
    storage.set('theme.pending', { jobId: 'job_gone', query: 'AI agents', at: Date.now() - 60_000, seen: true })
    const { v } = await open()
    expect(phase(v.container)).toBe('preview')
  })

  it('saved topics, topics with a tab, old or discarded previews are not offered', () => {
    const now = NOW_S * 1000
    expect(pickRecoverable([theme('a', { status: 'saved', tab_id: 't' })], new Set(), now)).toBeNull()
    expect(pickRecoverable([theme('b', { tab_id: 't' })], new Set(), now)).toBeNull()
    expect(pickRecoverable([theme('c', { created_at: NOW_S - 8 * DAY })], new Set(), now)).toBeNull()
    expect(pickRecoverable([theme('d', { status: 'error' })], new Set(), now)).toBeNull()
    expect(pickRecoverable([theme('e')], new Set(['e']), now)).toBeNull()
    expect(pickRecoverable([theme('f', { status: 'searching' }), theme('g'), theme('h')], new Set(), now)?.id).toBe('g')
  })

  it('opened with a text (from a suggestion) or with a typed draft: the field stays', async () => {
    themes = [theme('th_1')]
    const { v } = await open({ query: 'espresso at home' })
    expect(phase(v.container)).toBe('form')
  })

  it('nothing to recover: the field, as before', async () => {
    const { v } = await open()
    expect(phase(v.container)).toBe('form')
    expect(storage.get(DISMISSED_KEY)).toBeUndefined()
  })

  it('EN = PT-BR for the new texts', () => {
    expect(pick(ptTheme as unknown as Tree, 'preview.recovered_title')).toBeTruthy()
    expect(pick(ptTheme as unknown as Tree, 'preview.recovered')).toBeTruthy()
  })
})
