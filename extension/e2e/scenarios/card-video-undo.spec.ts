// The card on a video page, in a real Chromium (stub server, a saved video page, no network): "Watch later" and "Add
// to playlist" show the same notice with Undo as the bar's other writes, and Undo sends `POST /ext/changes/{id}/undo`
// with the id Hermes answered, after a real click. An older Hermes that answers without `change_id`: the notice
// shows, with no Undo. Nothing reaches the unsubscribe queue.
// The bar lives in a closed Shadow DOM: read and clicked through CDP (`DOM.getDocument {pierce: true}`).
import type { CDPSession, Page } from '@playwright/test'
import { expect, test, type StubServer } from '../harness/index.ts'

const SECTION = 'tube-guide-section'
const VIDEO = 'e2eVideo001'
const UC = 'UCe2eVideoChannelAaaaaaa'
const TITLE = 'E2E Video Channel'
const PLAYLIST = 'pl_e2e0000001'

// ------------------------------------------------------------------ page: a video page with a minimal guide

const entry = (href: string, title: string) =>
  `<ytd-guide-entry-renderer><a id="endpoint" href="${href}" title="${title}"><tp-yt-paper-item><yt-icon class="guide-icon"></yt-icon><yt-img-shadow hidden=""></yt-img-shadow><yt-formatted-string class="title">${title}</yt-formatted-string></tp-yt-paper-item></a></ytd-guide-entry-renderer>`

const PAGE = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Video - YouTube</title><style>
body { margin:0; font-family: Roboto, Arial, sans-serif; }
#masthead-container { position:fixed; top:0; left:0; right:0; height:56px; }
tp-yt-app-drawer#guide { position:fixed; top:56px; left:0; bottom:0; width:240px; display:block; overflow-y:auto; }
ytd-guide-section-renderer { display:block; padding:12px; }
ytd-guide-entry-renderer { display:block; width:204px; height:40px; }
a#endpoint { display:flex; height:40px; }
yt-icon.guide-icon { display:flex; width:24px; height:24px; margin-right:24px; }
yt-img-shadow[hidden] { display:none; }
#page-manager { padding:80px 24px 24px 264px; }
</style></head><body><ytd-app><div id="masthead-container"></div>
<tp-yt-app-drawer id="guide" opened="" persistent=""><div id="contentContainer"><ytd-guide-renderer><div id="sections">
<ytd-guide-section-renderer><div id="items">${entry('/', 'Home') + entry('/feed/subscriptions', 'Subscriptions')}</div></ytd-guide-section-renderer>
<ytd-guide-section-renderer><div id="items">${entry('/feed/channels', 'All subscriptions')}</div></ytd-guide-section-renderer>
</div></ytd-guide-renderer></div></tp-yt-app-drawer>
<div id="page-manager"><ytd-watch-flexy video-id="${VIDEO}"><h1>A video</h1><div id="owner"><ytd-video-owner-renderer><a href="/channel/${UC}">${TITLE}</a></ytd-video-owner-renderer></div></ytd-watch-flexy></div>
</ytd-app></body></html>`

test.use({ savedPages: [{ match: (u) => u.pathname === '/watch' && u.searchParams.get('v') === VIDEO, html: PAGE }] })

// ------------------------------------------------------------------ fake server data

const NOW_S = Math.floor(Date.now() / 1000)
const STATE = {
  new_total: 3,
  tabs: [{ tab_id: 'all-new', name: 'All new', count: 3, icon: null }],
  folders: [{ folder_id: 'f_tech', name: 'Tech', count: 3, parent_id: null }],
  search_pending: 0,
  queue_pending: 0,
  home_on_youtube: false,
  extras_honest_thumbnails: false,
  extras_hn_lens: false,
  extras_hn_channels: false,
  extras_import_lists: false,
  refresh_running: false,
  last_rss_at: NOW_S - 600,
  language: 'en',
  device_id: 'dev_stub',
  server_time: NOW_S
}

const CHANNEL = {
  id: UC,
  title: TITLE,
  handle: null,
  thumb: null,
  url: null,
  relation: 'followed',
  folder_id: 'f_tech',
  favorite: false,
  tags: [],
  muted: false,
  note: null,
  added_at: NOW_S - 86_400,
  updated_at: NOW_S - 86_400
}

const PHYSICS = { id: PLAYLIST, name: 'Physics', count: 0, first_video_id: null, created_at: NOW_S - 86_400, updated_at: NOW_S - 86_400 }

/** The routes of the card; `withChangeIds: false` answers like an older Hermes (no `change_id`). */
function useStub(stub: StubServer, withChangeIds: boolean) {
  const ids = (id: number) => (withChangeIds ? { change_id: id } : {})
  stub.set('GET /ext/state', { body: { ok: true, data: STATE } })
  stub.set('GET /ext/queue', { body: { ok: true, data: { items: [], channels: {} } } })
  stub.set('GET /ext/channels/{id}', {
    body: { ok: true, data: { known: true, channel: CHANNEL, folder_path: [{ id: 'f_tech', name: 'Tech', parent_id: null, color: null, sort: 0, favorite: false }], new_count: 3 } }
  })
  stub.set('POST /ext/videos/state', { body: { ok: true, data: { changed: 1, ...ids(62) } } })
  stub.set('GET /ext/playlists', { body: { ok: true, data: { items: [PHYSICS], member_of: [] } } })
  stub.set('POST /ext/playlists/{id}/items', { body: { ok: true, data: { playlist: { ...PHYSICS, count: 1, first_video_id: VIDEO }, changed: 1, ...ids(63) } } })
  stub.set('POST /ext/changes/{id}/undo', { body: { ok: true, data: { undone: [] } } })
}

// ------------------------------------------------------------------ CDP: closed Shadow DOM

interface CdpNode {
  nodeId: number
  nodeName: string
  children?: CdpNode[]
  shadowRoots?: CdpNode[]
}

class Shadow {
  constructor(
    private readonly page: Page,
    private readonly cdp: CDPSession
  ) {}

  static async open(page: Page): Promise<Shadow> {
    return new Shadow(page, await page.context().newCDPSession(page))
  }

  private async all(selector: string): Promise<number[]> {
    const { root } = (await this.cdp.send('DOM.getDocument', { depth: -1, pierce: true })) as { root: CdpNode }
    const want = SECTION.toUpperCase()
    const stack: CdpNode[] = [root]
    while (stack.length) {
      const n = stack.pop()!
      if (n.nodeName === want && n.shadowRoots?.length) {
        const { nodeIds } = await this.cdp.send('DOM.querySelectorAll', { nodeId: n.shadowRoots[0].nodeId, selector })
        return nodeIds
      }
      stack.push(...(n.children ?? []), ...(n.shadowRoots ?? []))
    }
    return []
  }

  private async call<T>(nodeId: number, fn: string): Promise<T> {
    const { object } = await this.cdp.send('DOM.resolveNode', { nodeId })
    const { result } = await this.cdp.send('Runtime.callFunctionOn', { objectId: object.objectId!, functionDeclaration: fn, returnByValue: true })
    await this.cdp.send('Runtime.releaseObject', { objectId: object.objectId! })
    return result.value as T
  }

  async text(selector: string): Promise<string | null> {
    const [id] = await this.all(selector)
    return id ? this.call<string>(id, 'function () { return this.textContent }') : null
  }

  async count(selector: string): Promise<number> {
    return (await this.all(selector)).length
  }

  /** A real click (the page's mouse), in the middle of the element. */
  async click(selector: string): Promise<void> {
    const [id] = await this.all(selector)
    if (!id) throw new Error(`not found: ${selector}`)
    await this.call(id, 'function () { this.scrollIntoView({ block: "center" }) }')
    const b = await this.call<{ x: number; y: number; width: number; height: number }>(
      id,
      'function () { const r = this.getBoundingClientRect(); return { x: r.x, y: r.y, width: r.width, height: r.height } }'
    )
    await this.page.mouse.click(b.x + b.width / 2, b.y + b.height / 2)
  }

  close(): Promise<void> {
    return this.cdp.detach().catch(() => undefined)
  }
}

async function openVideoPage(page: Page, seedPairing: () => Promise<unknown>): Promise<Shadow> {
  await seedPairing()
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto(`https://www.youtube.com/watch?v=${VIDEO}`)
  await expect(page.locator('html')).toHaveAttribute('data-tube-ext-modules', /content\/sidebar/)
  await expect(page.locator(SECTION)).toHaveCount(1)
  const sh = await Shadow.open(page)
  await expect.poll(() => sh.count('[data-part="later"]')).toBe(1)
  return sh
}

const undoCalls = (stub: StubServer) => stub.log.filter((r) => r.key === 'POST /ext/changes/{id}/undo').map((r) => r.path)

// ------------------------------------------------------------------ scenarios

test('Watch later, then Undo on the notice: the undo goes to the change Hermes answered', async ({ page, stub, youtube, seedPairing }) => {
  useStub(stub, true)
  const sh = await openVideoPage(page, seedPairing)
  try {
    await sh.click('[data-part="later"]')
    await expect.poll(() => sh.count('[data-part="notice-undo"]')).toBe(1)
    expect(stub.log.filter((r) => r.key === 'POST /ext/videos/state').map((r) => r.body)).toEqual([{ video_ids: [VIDEO], state: 'later' }])
    await sh.click('[data-part="notice-undo"]')
    await expect.poll(() => undoCalls(stub)).toEqual(['/ext/changes/62/undo'])
    await expect.poll(() => sh.count('[data-part="notice-undo"]')).toBe(0)
    // the video left Watch later: the button saves it again
    await sh.click('[data-part="later"]')
    await expect.poll(() => stub.log.filter((r) => r.key === 'POST /ext/videos/state').length).toBe(2)
    expect(stub.log.filter((r) => /queue\/.+\/result/.test(r.path))).toEqual([])
  } finally {
    await sh.close()
  }
  void youtube
})

test('Add to playlist, then Undo on the notice', async ({ page, stub, youtube, seedPairing }) => {
  useStub(stub, true)
  const sh = await openVideoPage(page, seedPairing)
  try {
    await sh.click('[data-part="playlist"]')
    await expect.poll(() => sh.count(`[data-playlist="${PLAYLIST}"]`)).toBe(1)
    await sh.click(`[data-playlist="${PLAYLIST}"]`)
    await expect.poll(() => sh.count('[data-part="notice-undo"]')).toBe(1)
    expect(await sh.text('[data-part="notice-text"]')).toContain('Physics')
    await sh.click('[data-part="notice-undo"]')
    await expect.poll(() => undoCalls(stub)).toEqual(['/ext/changes/63/undo'])
  } finally {
    await sh.close()
  }
  void youtube
})

test('an older Hermes answers without change_id: the notice shows, with no Undo', async ({ page, stub, youtube, seedPairing }) => {
  useStub(stub, false)
  const sh = await openVideoPage(page, seedPairing)
  try {
    await sh.click('[data-part="later"]')
    await expect.poll(() => sh.count('[data-part="notice-text"]')).toBe(1)
    expect(await sh.count('[data-part="notice-undo"]')).toBe(0)
    expect(undoCalls(stub)).toEqual([])
  } finally {
    await sh.close()
  }
  void youtube
})
