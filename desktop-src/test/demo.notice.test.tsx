// Demo mode on screen: while `GET /demo` says it is loaded, Subscriptions and Manage show a small notice with
// "Clear the demo"; clearing always goes through the two-step review card (never the browser's confirm()), the
// same card in the Welcome dialog. Nothing is cleared before the confirming click.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ChannelRow, DataReport, FeedPage, StatusResponse, Tab, TabRules } from '../../shared/api-types'
import { PLUGIN_ID } from '../../shared/ids'
import { DemoPanel } from '../dialogs/onboarding/demo'
import { setPluginContext } from '../lib/ctx'
import { interpolate } from '../lib/i18n'
import { registerLocales } from './locales'
import enCommon from '../locales/en/common.json'
import ptCommon from '../locales/pt-BR/common.json'
import { HomeView } from '../pages/home'
import { ManagePage } from '../pages/manage'
import { cx } from '../lib/style'
import { click, flush, render } from './render'
import { readRepoFile } from './repo.mjs'
import { createMockCtx, sdkMock } from './sdk-mock'

type Tree = { [k: string]: Tree | string }

function pick(tree: Tree, key: string): string {
  let node: Tree | string = tree
  for (const part of key.split('.')) node = (node as Tree)[part]
  if (typeof node !== 'string') throw new Error(`no text for key: ${key}`)
  return node
}
const c = (key: string, vars?: Record<string, string | number>) => interpolate(pick(enCommon as unknown as Tree, key), vars)

const NOW_S = Math.floor(Date.now() / 1000)

function rules(): TabRules {
  return {
    include: { folders: [], tags: [], channels: [], themes: [], lenses: [], all: true, favorites: false },
    exclude: { folders: [], tags: [], channels: [], shorts: false },
    filters: { only_new: false, per_channel: null, min_s: null, max_s: null },
    mode: 'fresh'
  }
}
const TABS: Tab[] = [{ id: 'all-new', name: 'All new', kind: 'mixed', rules: rules(), icon: null, filters: {}, sort: 0, builtin: true }]
const EMPTY: FeedPage = { items: [], next_cursor: null, counts: { total: 0, new: 0 } }
const REPORT: DataReport = { channels: 38, folders: 5, tags: 0, tabs: 1, videos: 0, skipped: 0, warnings: [] }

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
    devices_online: 0,
    ext_port: 47615,
    rss_down_since: null,
    rss_fallback_channels: 0,
    channels_total: 40,
    subscribed_total: 0,
    ...over
  }
}

function row(n: number): ChannelRow {
  return {
    channel: {
      id: `UC${String(n).padStart(22, 'x')}`,
      title: `Demo ${n}`,
      relation: 'followed',
      source: 'demo',
      added_at: NOW_S - 86400,
      handle: null,
      thumb: null,
      url: null,
      folder_id: null,
      favorite: false,
      muted: false,
      unsubscribed_at: null,
      last_video_at: NOW_S - 86400,
      videos_per_week: 1,
      shorts_ratio: 0,
      ai_note: null,
      tag_ids: []
    },
    new_count: 0,
    watched_90d: 0
  }
}

let demoLoaded: boolean
let clearFails: boolean
let posts: string[]
let neverPaired: boolean

beforeEach(() => {
  const h = createMockCtx(PLUGIN_ID)
  setPluginContext(h.ctx)
  registerLocales(h.ctx)
  demoLoaded = true
  clearFails = false
  neverPaired = false
  posts = []
  sdkMock.restHandler = (rawPath, opts) => {
    const path = rawPath.split('?')[0]
    const method = String(opts?.method ?? 'GET')
    const ok = (data: unknown) => Promise.resolve({ ok: true, data })
    if (method !== 'GET') posts.push(`${method} ${path}`)
    if (method === 'GET' && path === '/demo') return ok({ loaded: demoLoaded })
    if (method === 'POST' && path === '/demo/clear') {
      if (clearFails) return Promise.resolve({ ok: false, error: { code: 'internal', message: 'boom' } })
      demoLoaded = false
      return ok(REPORT)
    }
    if (method === 'GET' && path === '/tabs') return ok({ items: TABS })
    if (method === 'GET' && path === '/status') return ok(status())
    if (method === 'GET' && path === '/feed') return ok(EMPTY)
    if (method === 'GET' && path === '/devices') return ok({ items: neverPaired ? [] : [{ id: 'd1', name: 'Chrome', created_at: NOW_S, last_seen: NOW_S, revoked_at: null, origin: null }] })
    if (method === 'GET' && path === '/channels') return ok({ items: [row(1), row(2)], total: 2 })
    if (method === 'GET' && (path === '/folders' || path === '/tags')) return ok({ items: [] })
    return Promise.resolve({ ok: false, error: { code: 'not_found', message: `no route ${method} ${path}` } })
  }
})

afterEach(() => {
  vi.restoreAllMocks()
})

const notice = (root: ParentNode) =>
  [...root.querySelectorAll<HTMLElement>('[data-part="banner"]')].find((b) => (b.textContent ?? '').includes(c('kit.demo.notice'))) ?? null
const approval = (root: ParentNode) => root.querySelector<HTMLElement>('[data-part="approval"]')
const buttonIn = (root: ParentNode | null, label: string) =>
  root ? ([...root.querySelectorAll('button')].find((b) => (b.textContent ?? '').replace(/\s+/g, ' ').trim() === label) ?? null) : null

async function reviewAndConfirm(root: HTMLElement) {
  click(buttonIn(notice(root), c('kit.demo.clear')))
  await flush(5)
  click(approval(root)?.querySelector('[data-part="approval-confirm"]') ?? null)
  await flush(15)
}

describe('demo notice on Subscriptions', () => {
  it('shows a small notice with "Clear the demo" while the demo is loaded', async () => {
    const view = render(<HomeView />)
    await flush(15)
    const n = notice(view.container)
    expect(n).not.toBeNull()
    expect(n?.closest('[data-part="page-banner"]')).not.toBeNull()
    expect(buttonIn(n, c('kit.demo.clear'))).not.toBeNull()
  })

  it('no notice when the demo is not loaded', async () => {
    demoLoaded = false
    const view = render(<HomeView />)
    await flush(15)
    expect(notice(view.container)).toBeNull()
  })

  it('"Clear the demo" opens the review card; "Not now" goes back without clearing', async () => {
    const confirmSpy = vi.spyOn(window, 'confirm')
    const view = render(<HomeView />)
    await flush(15)
    click(buttonIn(notice(view.container), c('kit.demo.clear')))
    await flush(5)
    const card = approval(view.container)
    expect(card).not.toBeNull()
    expect(card?.textContent).toContain(c('kit.demo.review_title'))
    expect(card?.textContent).toContain(c('kit.demo.effect_channels'))
    expect(card?.textContent).toContain(c('kit.demo.effect_keep'))
    expect(posts).toEqual([])
    // the dismiss button gets the focus, never the confirming one
    expect(document.activeElement?.getAttribute('data-part')).toBe('approval-cancel')
    click(card?.querySelector('[data-part="approval-cancel"]') ?? null)
    await flush(5)
    expect(approval(view.container)).toBeNull()
    expect(notice(view.container)).not.toBeNull()
    expect(posts).toEqual([])
    expect(confirmSpy).not.toHaveBeenCalled()
  })

  it('confirming clears once, tells the user and the notice goes away', async () => {
    const view = render(<HomeView />)
    await flush(15)
    await reviewAndConfirm(view.container)
    expect(posts).toEqual(['POST /demo/clear'])
    expect(sdkMock.notifications.at(-1)).toMatchObject({ kind: 'success', message: c('kit.demo.cleared') })
    expect(notice(view.container)).toBeNull()
    expect(approval(view.container)).toBeNull()
  })

  it('a failed clear says so with a retry, and the demo stays', async () => {
    clearFails = true
    const view = render(<HomeView />)
    await flush(15)
    await reviewAndConfirm(view.container)
    expect(posts).toEqual(['POST /demo/clear'])
    expect(view.text()).toContain(c('kit.demo.clear_failed'))
    expect(demoLoaded).toBe(true)
  })

  it('"Try again" after a failed clear opens the review again; nothing is sent before the new confirm', async () => {
    clearFails = true
    const view = render(<HomeView />)
    await flush(15)
    await reviewAndConfirm(view.container)
    expect(posts).toEqual(['POST /demo/clear'])
    const failed = [...view.container.querySelectorAll<HTMLElement>('[data-part="banner"]')].find((b) =>
      (b.textContent ?? '').includes(c('kit.demo.clear_failed'))
    )
    const retry = buttonIn(failed ?? null, c('retry'))
    expect(retry).not.toBeNull()
    click(retry)
    await flush(10)
    // still one request: retrying only brings the review card back
    expect(posts).toEqual(['POST /demo/clear'])
    const card = approval(view.container)
    expect(card).not.toBeNull()
    expect(document.activeElement?.getAttribute('data-part')).toBe('approval-cancel')
    clearFails = false
    click(card?.querySelector('[data-part="approval-confirm"]') ?? null)
    await flush(15)
    expect(posts).toEqual(['POST /demo/clear', 'POST /demo/clear'])
    expect(notice(view.container)).toBeNull()
  })
})

describe('demo notice on Manage', () => {
  it('shows next to the extension notice, with the same review before clearing', async () => {
    neverPaired = true
    const view = render(<ManagePage />)
    await flush(20)
    expect(notice(view.container)).not.toBeNull()
    // the browser-extension notice is still there (both are visible)
    expect([...view.container.querySelectorAll('[data-part="page-banner"] [data-part="banner"]')].length).toBe(2)
    await reviewAndConfirm(view.container)
    expect(posts).toEqual(['POST /demo/clear'])
    expect(notice(view.container)).toBeNull()
  })
})

describe('two notices in the page strip', () => {
  it('are spaced by a plugin class (theme token), never by an inline style', async () => {
    neverPaired = true
    const view = render(<ManagePage />)
    await flush(20)
    const strip = view.container.querySelector<HTMLElement>('[data-part="page-banner"]')
    expect(strip?.querySelectorAll('[data-part="banner"]').length).toBe(2)
    // no spacer with an inline size (icons may carry their own style)
    expect([...(strip?.querySelectorAll('[style]') ?? [])].filter((e) => /height|margin|padding/.test(e.getAttribute('style') ?? ''))).toEqual([])
    const stack = strip?.querySelector<HTMLElement>('[data-part="banner-stack"]')
    expect(stack?.className).toBe(cx('banner-stack'))
    // both notices sit in the stack, which is a direct child of the strip
    expect(stack?.parentElement).toBe(strip)
    expect(stack?.querySelectorAll(':scope > [data-part="banner"]').length).toBe(2)
    const layout = readRepoFile('desktop-src/styles/layout.css')
    expect(layout).toMatch(/\.PFX_banner-stack\s*\{[^}]*gap:\s*var\(--PFX_s\d\)/)
    // the strip's compact banner padding still applies inside the stack
    expect(layout).toMatch(/\.PFX_page-banner > \.PFX_banner-stack > \.PFX_banner/)
  })
})

describe('Welcome dialog: "Clear the demo" asks first', () => {
  it('the button opens the same review card; only the confirming click clears', async () => {
    const view = render(<DemoPanel autoLoad={false} onFinish={() => undefined} onDirty={() => undefined} />)
    await flush(10)
    const phase = () => view.container.querySelector('[data-part="demo"]')?.getAttribute('data-phase')
    expect(phase()).toBe('loaded')
    click(view.container.querySelector('[data-part="demo-clear"]'))
    await flush(5)
    expect(posts).toEqual([])
    const card = approval(view.container)
    expect(card?.textContent).toContain(c('kit.demo.review_title'))
    click(card?.querySelector('[data-part="approval-cancel"]') ?? null)
    await flush(5)
    expect(approval(view.container)).toBeNull()
    expect(phase()).toBe('loaded')
    click(view.container.querySelector('[data-part="demo-clear"]'))
    await flush(5)
    click(approval(view.container)?.querySelector('[data-part="approval-confirm"]') ?? null)
    await flush(10)
    expect(posts).toEqual(['POST /demo/clear'])
    expect(phase()).toBe('cleared')
  })

  it('"Try again" after a failed clear opens the review again; only the new confirm clears', async () => {
    clearFails = true
    const view = render(<DemoPanel autoLoad={false} onFinish={() => undefined} onDirty={() => undefined} />)
    await flush(10)
    const phase = () => view.container.querySelector('[data-part="demo"]')?.getAttribute('data-phase')
    click(view.container.querySelector('[data-part="demo-clear"]'))
    await flush(5)
    click(approval(view.container)?.querySelector('[data-part="approval-confirm"]') ?? null)
    await flush(10)
    expect(posts).toEqual(['POST /demo/clear'])
    expect(phase()).toBe('loaded')
    const retry = buttonIn(view.container, c('retry'))
    expect(retry).not.toBeNull()
    click(retry)
    await flush(10)
    expect(posts).toEqual(['POST /demo/clear'])
    const card = approval(view.container)
    expect(card).not.toBeNull()
    expect(phase()).toBe('loaded')
    clearFails = false
    click(card?.querySelector('[data-part="approval-confirm"]') ?? null)
    await flush(10)
    expect(posts).toEqual(['POST /demo/clear', 'POST /demo/clear'])
    expect(phase()).toBe('cleared')
  })
})

describe('texts', () => {
  it('the demo texts exist in both languages', () => {
    const keys = ['notice', 'clear', 'review_title', 'review_desc', 'effect_channels', 'effect_folders', 'effect_keep', 'confirm', 'cleared', 'clear_failed']
    for (const k of keys) {
      expect(pick(enCommon as unknown as Tree, `kit.demo.${k}`)).toBeTruthy()
      expect(pick(ptCommon as unknown as Tree, `kit.demo.${k}`)).toBeTruthy()
    }
  })
})
