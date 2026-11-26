// Reload of the extension with a YouTube tab open (chrome://extensions → Reload), in a real Chromium:
// the page is NOT reloaded; the service worker of the new extension puts the content script back in the tab, and the
// new copy takes over from the orphaned one. Afterwards there is exactly one bar on the page, it belongs to the new
// copy (newer generation stamp), a click on a row loads the videos from the stub through the new background, and the
// old copy shows and answers nothing (its pane, open before the reload, is gone).
// Three cases: the service worker running when Reload is clicked; stopped (its usual state between two alarms); and
// an update from the last shipped build without the takeover, whose orphan does not hear the takeover event.
//
// The bar lives in a closed Shadow DOM: read and clicked through CDP (`DOM.getDocument {pierce: true}`).
import { execFileSync } from 'node:child_process'
import { cpSync, mkdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { BrowserContext, CDPSession, ConsoleMessage, Page, Worker } from '@playwright/test'
import { EXT_DIST_DIR, expect, test, type StubRequest, type StubServer, type SwScope } from '../harness/index.ts'
import { ROOT } from '../harness/paths.ts'

const SECTION = 'tube-guide-section'
const MINI = 'tube-guide-mini'
const PANEL = 'tube-guide-panel'
const HOSTS = `${SECTION}, ${MINI}, ${PANEL}`

// ------------------------------------------------------------------ page: a minimal YouTube guide

const entry = (href: string, title: string) =>
  `<ytd-guide-entry-renderer><a id="endpoint" href="${href}" title="${title}"><tp-yt-paper-item><yt-icon class="guide-icon"></yt-icon><yt-img-shadow hidden=""></yt-img-shadow><yt-formatted-string class="title">${title}</yt-formatted-string></tp-yt-paper-item></a></ytd-guide-entry-renderer>`

const PAGE = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>YouTube</title><style>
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
<ytd-guide-section-renderer data-test="home"><div id="items">${entry('/', 'Home') + entry('/feed/subscriptions', 'Subscriptions')}</div></ytd-guide-section-renderer>
<ytd-guide-section-renderer data-test="subs"><div id="items">${entry('/feed/channels', 'All subscriptions')}</div></ytd-guide-section-renderer>
</div></ytd-guide-renderer></div></tp-yt-app-drawer>
<div id="page-manager"></div></ytd-app></body></html>`

test.use({ savedPages: [{ match: (u) => u.pathname === '/', html: PAGE }] })

// ------------------------------------------------------------------ fake server data

const NOW_S = Math.floor(Date.now() / 1000)

const STATE = {
  new_total: 9,
  tabs: [{ tab_id: 'all-new', name: 'All new', count: 9, icon: null }],
  folders: [
    { folder_id: 'f_tech', name: 'Tech', count: 6, parent_id: null },
    { folder_id: 'f_sci', name: 'Science', count: 3, parent_id: null }
  ],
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

/** Two videos per folder, the id says which folder (proves which answer is on screen). */
function feed(query: Record<string, string>) {
  const folder = query.folder ?? query.tab ?? 'none'
  const items = [1, 2].map((n) => ({
    video: {
      id: `${folder}_v${n}`.padEnd(11, 'x').slice(0, 11),
      channel_id: 'UCsBjURrPoezykLs9EqgamOA',
      title: `${folder} video ${n}`,
      published_at: NOW_S - n * 3600,
      description: null,
      channel_title: 'Channel',
      duration_s: 300,
      is_short: false,
      views: null,
      first_seen_at: NOW_S - n * 3600,
      origin: 'rss'
    },
    channel: null,
    state: 'new',
    reaction: null,
    is_new: true,
    why: { via: 'folder', label: folder, detail: null },
    badges: []
  }))
  return { ok: true, data: { items, next_cursor: null, counts: { total: 2, new: 2 } } }
}

function useStub(stub: { set(key: string, reply: unknown): unknown }): void {
  stub.set('GET /ext/state', { body: { ok: true, data: STATE } })
  stub.set('GET /ext/queue', { body: { ok: true, data: { items: [], channels: {} } } })
  stub.set('GET /ext/feed', (req: StubRequest) => ({ body: feed(req.query) }))
}

// ------------------------------------------------------------------ CDP: closed Shadow DOM

interface CdpNode {
  nodeId: number
  nodeName: string
  attributes?: string[]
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

  /** Shadow roots of every host with this tag, with the host's generation stamp. */
  private async roots(tag: string): Promise<Array<{ gen: string | null; root: number }>> {
    const { root } = (await this.cdp.send('DOM.getDocument', { depth: -1, pierce: true })) as { root: CdpNode }
    const want = tag.toUpperCase()
    const out: Array<{ gen: string | null; root: number }> = []
    const stack: CdpNode[] = [root]
    while (stack.length) {
      const n = stack.pop()!
      if (n.nodeName === want && n.shadowRoots?.length) {
        const attrs = n.attributes ?? []
        const i = attrs.indexOf('data-tube-gen')
        out.push({ gen: i >= 0 ? attrs[i + 1] : null, root: n.shadowRoots[0].nodeId })
      }
      stack.push(...(n.children ?? []), ...(n.shadowRoots ?? []))
    }
    return out
  }

  async all(tag: string, selector: string): Promise<number[]> {
    const ids: number[] = []
    for (const { root } of await this.roots(tag)) {
      const { nodeIds } = await this.cdp.send('DOM.querySelectorAll', { nodeId: root, selector })
      ids.push(...nodeIds)
    }
    return ids
  }

  private async call<T>(nodeId: number, fn: string): Promise<T> {
    const { object } = await this.cdp.send('DOM.resolveNode', { nodeId })
    const { result } = await this.cdp.send('Runtime.callFunctionOn', { objectId: object.objectId!, functionDeclaration: fn, returnByValue: true })
    await this.cdp.send('Runtime.releaseObject', { objectId: object.objectId! })
    return result.value as T
  }

  async texts(tag: string, selector: string): Promise<string[]> {
    const out: string[] = []
    for (const id of await this.all(tag, selector)) out.push(await this.call<string>(id, 'function () { return this.textContent }'))
    return out
  }

  async count(tag: string, selector: string): Promise<number> {
    return (await this.all(tag, selector)).length
  }

  /** Visible size of the first match (0 when hidden or absent). */
  async width(tag: string, selector: string): Promise<number> {
    const [id] = await this.all(tag, selector)
    if (!id) return 0
    return this.call<number>(id, 'function () { return this.getBoundingClientRect().width }')
  }

  async click(tag: string, selector: string): Promise<void> {
    const [id] = await this.all(tag, selector)
    if (!id) throw new Error(`not found: ${tag} ${selector}`)
    const b = await this.call<{ x: number; y: number; width: number; height: number }>(
      id,
      'function () { const r = this.getBoundingClientRect(); return { x: r.x, y: r.y, width: r.width, height: r.height } }'
    )
    await this.page.mouse.click(b.x + b.width / 2, b.y + Math.min(b.height / 2, 20))
  }

  close(): Promise<void> {
    return this.cdp.detach().catch(() => undefined)
  }
}

/** Generation stamps on the hosts of the bar, per tag (light DOM attribute, readable by the page). */
const hostGens = (page: Page) =>
  page.evaluate<Array<[string, string | null]>>(`[...document.querySelectorAll(${JSON.stringify(HOSTS)})].map((el) => [el.tagName.toLowerCase(), el.getAttribute('data-tube-gen')])`)

// ------------------------------------------------------------------ the shipped build without the takeover

/**
 * The newest shipped extension (`plugin/extension` in git history) whose content script does not know the takeover
 * event: the copy a person still has in open tabs when they update from it. Extracted into `dir`.
 */
function extractShippedBuildWithoutTakeover(dir: string): string {
  const git = (...args: string[]) => execFileSync('git', args, { cwd: ROOT, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 })
  const commits = git('log', '--format=%H', '--', 'plugin/extension/content.js').split('\n').filter(Boolean)
  const commit = commits.find((c) => !git('show', `${c}:plugin/extension/content.js`).includes('tube-ext:takeover'))
  if (!commit) throw new Error('no shipped build without the takeover in git history')
  rmSync(dir, { recursive: true, force: true })
  mkdirSync(dir, { recursive: true })
  const tar = execFileSync('git', ['archive', '--format=tar', commit, 'plugin/extension'], { cwd: ROOT, maxBuffer: 64 * 1024 * 1024 })
  execFileSync('tar', ['-x', '-C', dir, '--strip-components=2'], { input: tar })
  return commit
}

// ------------------------------------------------------------------ the extension reload

/** Console of the page and of the service workers (attached to the test result, read on a failure). */
function recordConsole(context: BrowserContext, page: Page): string[] {
  const lines: string[] = []
  const push = (from: string) => (m: ConsoleMessage) => lines.push(`${from} ${m.type()}: ${m.text()}`)
  page.on('console', push('page'))
  const watch = (w: Worker) => w.on('console', push('sw'))
  for (const w of context.serviceWorkers()) watch(w)
  context.on('serviceworker', watch)
  return lines
}

interface ReloadRun {
  page: Page
  context: BrowserContext
  stub: StubServer
  seedPairing: () => Promise<unknown>
  reloadExtension: () => Promise<{ worker: Worker; extensionsPage: Page; clickedAt: number }>
  /** right before the click on Reload (put a new build in the folder, stop the service worker…) */
  beforeReload?: () => void | Promise<unknown>
}

/**
 * Bar alive with a folder's pane open → chrome://extensions in another tab → Reload → back to the YouTube tab, which
 * is not reloaded: one bar, the new copy's; a row click loads the stub's videos; nothing of the old copy is left.
 */
async function reloadWithTabOpen({ page, context, stub, seedPairing, reloadExtension, beforeReload }: ReloadRun): Promise<void> {
  const log = recordConsole(context, page)
  useStub(stub)
  await seedPairing()
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('https://www.youtube.com/')
  await expect(page.locator('html')).toHaveAttribute('data-tube-ext-modules', /content\/sidebar/)
  await expect(page.locator(SECTION)).toHaveCount(1)
  const sh = await Shadow.open(page)

  // the pane of a folder is open before the reload
  await expect.poll(() => sh.count(SECTION, '[data-key="f:f_tech"]')).toBe(1)
  await sh.click(SECTION, '[data-key="f:f_tech"] > .row')
  await expect.poll(() => sh.texts(PANEL, '[data-part="video"] [data-part="title"]')).toEqual(['f_tech video 1', 'f_tech video 2'])
  // stamp of the old copy (none on a build without the takeover)
  const oldGen = Number((await hostGens(page))[0][1] ?? 0)
  const isNew = ([, g]: [string, string | null]) => g !== null && Number(g) > oldGen

  try {
    await beforeReload?.()
    const { worker, extensionsPage, clickedAt } = await reloadExtension()
    const bootAt = await worker.evaluate(() => (globalThis as unknown as SwScope).__tubeDebug.bootAt)
    test.info().annotations.push({ type: 'service worker', description: `new one booted ${bootAt - clickedAt} ms after the click on Reload` })
    await extensionsPage.waitForTimeout(500)
    await page.bringToFront()

    // exactly one bar, the new copy's: every host carries a newer stamp than the old copy's
    await expect
      .poll(async () => {
        const gens = await hostGens(page)
        return gens.length > 0 && gens.every(isNew)
      })
      .toBe(true)
    await expect(page.locator(SECTION)).toHaveCount(1)
    await expect(page.locator(PANEL)).toHaveCount(0) // the old copy's pane (with the old content) is gone

    // a click on a row loads the videos from the stub: the new copy talks to the new background
    const since = Date.now()
    await expect.poll(() => sh.count(SECTION, '[data-key="f:f_sci"]')).toBe(1)
    await sh.click(SECTION, '[data-key="f:f_sci"] > .row')
    const req = await stub.waitFor((r) => r.key === 'GET /ext/feed', { since })
    expect(req.query).toMatchObject({ folder: 'f_sci' })
    await expect.poll(() => sh.texts(PANEL, '[data-part="video"] [data-part="title"]')).toEqual(['f_sci video 1', 'f_sci video 2'])
    expect(await sh.count(PANEL, '[data-part="error"]')).toBe(0)

    // the old copy answers nothing: one host of each kind, all new, and it stays that way
    const gens = await hostGens(page)
    expect(gens.filter(([tag]) => tag === SECTION)).toHaveLength(1)
    expect(gens.filter(([tag]) => tag === PANEL)).toHaveLength(1)
    expect(gens.every(isNew)).toBe(true)
    await page.waitForTimeout(1500)
    expect(await hostGens(page)).toEqual(gens)
    expect(await sh.width(PANEL, '[data-part="panel"]')).toBeGreaterThan(0)
  } finally {
    await test.info().attach('console', { body: log.join('\n') || '(nothing)', contentType: 'text/plain' })
    await sh.close()
  }
}

// ------------------------------------------------------------------ scenarios

test('extension reloaded with a YouTube tab open: the new copy takes over the bar without reloading the page', async ({ page, context, stub, youtube, seedPairing, reloadExtension }) => {
  await reloadWithTabOpen({ page, context, stub, seedPairing, reloadExtension })
  void youtube
})

test('same, with the service worker stopped when Reload is clicked (its usual state between alarms)', async ({ page, context, stub, youtube, seedPairing, reloadExtension, stopServiceWorker }) => {
  await reloadWithTabOpen({ page, context, stub, seedPairing, reloadExtension, beforeReload: () => stopServiceWorker() })
  void youtube
})

const UPGRADE_DIR = join(process.env.TMPDIR || tmpdir(), 'tube-e2e-upgrade')

test.describe('updated from a shipped build without the takeover', () => {
  test.use({ extensionDir: UPGRADE_DIR })
  test.beforeAll(() => {
    extractShippedBuildWithoutTakeover(UPGRADE_DIR)
  })

  test('the new copy removes the old bar and keeps its own, without reloading the page', async ({ page, context, stub, youtube, seedPairing, reloadExtension }) => {
    await reloadWithTabOpen({
      page,
      context,
      stub,
      seedPairing,
      reloadExtension,
      beforeReload: () => cpSync(EXT_DIST_DIR, UPGRADE_DIR, { recursive: true, force: true })
    })
    void youtube
  })
})
