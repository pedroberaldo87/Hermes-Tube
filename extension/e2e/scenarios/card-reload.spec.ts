// The "this channel" card with the tab left open, in a real Chromium (stub server, a saved channel page, no network):
// 1. the extension is reloaded on chrome://extensions twenty times in a row (the page is not reloaded): after each
//    reload the new copy's card shows the channel, never "pair this browser again";
// 2. the first proof the new service worker asks comes back slowly (its headers at once, its body after the client's
//    time limit, as a busy browser or Hermes would answer right after the reload): the card still shows the channel,
//    on its first read;
// 3. the channel leaves the library in Hermes while the page stays open: on the next state the card offers "Follow in
//    HermesTube" again, without reloading the page.
// The bar lives in a closed Shadow DOM: read through CDP (`DOM.getDocument {pierce: true}`).
import type { BrowserContext, CDPSession, Page, Worker } from '@playwright/test'
import { expect, test, type StubRequest, type StubServer, type SwScope } from '../harness/index.ts'

const SECTION = 'tube-guide-section'
const HOSTS = 'tube-guide-section, tube-guide-mini, tube-guide-panel'
const HANDLE = '@e2ecardchannel'
const UC = 'UCe2eCardChannelAaaaaaaa'
const TITLE = 'E2E Card Channel'
/** "Pair this browser again…" (the card) and "…Pair again from the extension icon." (the bar) */
const PAIR_AGAIN = /Pair (this browser )?again/
/** how many reloads the first scenario makes (`TUBE_E2E_RELOADS` overrides, e.g. to run it longer) */
const RELOADS = Number(process.env.TUBE_E2E_RELOADS) || 20

// ------------------------------------------------------------------ page: a channel page with a minimal guide

const entry = (href: string, title: string) =>
  `<ytd-guide-entry-renderer><a id="endpoint" href="${href}" title="${title}"><tp-yt-paper-item><yt-icon class="guide-icon"></yt-icon><yt-img-shadow hidden=""></yt-img-shadow><yt-formatted-string class="title">${title}</yt-formatted-string></tp-yt-paper-item></a></ytd-guide-entry-renderer>`

const PAGE = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Channel - YouTube</title><style>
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
<div id="page-manager"><h1>${TITLE}</h1></div></ytd-app></body></html>`

test.use({ savedPages: [{ match: (u) => u.pathname === `/${HANDLE}`, html: PAGE }] })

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
  handle: HANDLE,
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

/** `GET /ext/channels/{id}`: the channel in the library, or (after `remove()`) unknown. */
function useStub(stub: StubServer) {
  const lib = { known: true }
  stub.set('GET /ext/state', { body: { ok: true, data: STATE } })
  stub.set('GET /ext/queue', { body: { ok: true, data: { items: [], channels: {} } } })
  stub.set('GET /ext/channels/{id}', () => ({
    body: {
      ok: true,
      data: lib.known
        ? { known: true, channel: CHANNEL, folder_path: [{ id: 'f_tech', name: 'Tech', parent_id: null, color: null, sort: 0, favorite: false }], new_count: 3 }
        : { known: false, channel: null, folder_path: [], new_count: 0 }
    }
  }))
  return {
    remove() {
      lib.known = false
    }
  }
}

/**
 * From now on, the proofs asked (`/health?device=&nonce=`) within `windowMs` of the first one answer their headers at
 * once and their body after `ms` (past the client's time limit): the moment right after the reload when the browser
 * and Hermes are busy. Later proofs, and every other request, are answered as usual. Returns how many stalled.
 */
function stallFirstProofs(stub: StubServer, ms: number, windowMs: number): () => number {
  let first: number | null = null
  let stalled = 0
  stub.set('GET /health', async (req: StubRequest) => {
    // the channel session and the proof that covers it, as the real server answers them
    const data = await stub.healthData(req.query)
    const { device, nonce } = req.query
    if (stub.token && device && nonce && /^[0-9a-f]{32,128}$/.test(nonce)) {
      first ??= req.at
      if (req.at - first < windowMs) {
        stalled++
        return { body: { ok: true, data }, bodyDelayMs: ms }
      }
    }
    return { body: { ok: true, data } }
  })
  return () => stalled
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
  constructor(private readonly cdp: CDPSession) {}

  static async open(page: Page): Promise<Shadow> {
    return new Shadow(await page.context().newCDPSession(page))
  }

  private async roots(tag: string): Promise<number[]> {
    const { root } = (await this.cdp.send('DOM.getDocument', { depth: -1, pierce: true })) as { root: CdpNode }
    const want = tag.toUpperCase()
    const out: number[] = []
    const stack: CdpNode[] = [root]
    while (stack.length) {
      const n = stack.pop()!
      if (n.nodeName === want && n.shadowRoots?.length) out.push(n.shadowRoots[0].nodeId)
      stack.push(...(n.children ?? []), ...(n.shadowRoots ?? []))
    }
    return out
  }

  async texts(tag: string, selector: string): Promise<string[]> {
    const out: string[] = []
    for (const root of await this.roots(tag)) {
      const { nodeIds } = await this.cdp.send('DOM.querySelectorAll', { nodeId: root, selector })
      for (const nodeId of nodeIds) {
        const { object } = await this.cdp.send('DOM.resolveNode', { nodeId })
        const { result } = await this.cdp.send('Runtime.callFunctionOn', { objectId: object.objectId!, functionDeclaration: 'function () { return this.textContent }', returnByValue: true })
        await this.cdp.send('Runtime.releaseObject', { objectId: object.objectId! })
        out.push(String(result.value ?? ''))
      }
    }
    return out
  }

  close(): Promise<void> {
    return this.cdp.detach().catch(() => undefined)
  }
}

/**
 * What the card shows now: its title, its note (an error sentence) and whether it offers "Follow"; and the bar's own
 * connection sentence (`conn`, shown instead of everything when the bar thinks Hermes refuses this browser).
 */
async function card(sh: Shadow): Promise<{ title: string[]; note: string[]; follow: number; conn: string[] }> {
  return {
    title: await sh.texts(SECTION, '[data-part="card-title"]'),
    note: await sh.texts(SECTION, '[data-part="card-note"]'),
    follow: (await sh.texts(SECTION, '[data-part="follow"]')).length,
    conn: await sh.texts(SECTION, '[data-part="conn"]')
  }
}

const newestGen = (page: Page) =>
  page.evaluate<number>(`Math.max(0, ...[...document.querySelectorAll(${JSON.stringify(HOSTS)})].map((el) => Number(el.getAttribute('data-tube-gen') || 0)))`)
const allNewerThan = (page: Page, gen: number) =>
  page.evaluate<boolean>(
    `(() => { const g = [...document.querySelectorAll(${JSON.stringify(HOSTS)})].map((el) => Number(el.getAttribute('data-tube-gen') || 0)); return g.length > 0 && g.every((x) => x > ${gen}) })()`
  )

/**
 * chrome://extensions → Reload on the extension's card, many times, from one Extensions tab. Each call returns once a
 * service worker started after the click answers. Workers seen before the click that no longer answer are not asked
 * again (each such ask waits a second; over twenty reloads that adds up).
 */
async function extensionReloader(context: BrowserContext, id: string): Promise<{ reload(): Promise<void>; close(): Promise<void> }> {
  const ext = await context.newPage()
  await ext.goto('chrome://extensions')
  const devMode = ext.locator('extensions-toolbar #devMode')
  if ((await devMode.getAttribute('aria-pressed')) !== 'true') await devMode.click()
  const gone = new Set<Worker>()
  const bootOf = (w: Worker): Promise<number | null> =>
    Promise.race([
      w.evaluate(() => (globalThis as unknown as SwScope).__tubeDebug.bootAt).catch(() => null),
      new Promise<null>((r) => setTimeout(() => r(null), 1000))
    ])
  return {
    async reload() {
      const before = new Set(context.serviceWorkers())
      await ext.bringToFront()
      const clickedAt = Date.now()
      await ext.locator(`extensions-item#${id} #dev-reload-button`).click()
      const deadline = Date.now() + 30_000
      while (Date.now() < deadline) {
        for (const w of context.serviceWorkers()) {
          if (gone.has(w) || !w.url().endsWith('/background.js')) continue
          const boot = await bootOf(w)
          if (boot !== null && boot >= clickedAt) return
          if (boot === null && before.has(w)) gone.add(w)
        }
        await new Promise((r) => setTimeout(r, 200))
      }
      throw new Error('no new service worker in time after Reload')
    },
    close: () => ext.close()
  }
}

async function openChannelPage(page: Page, stub: StubServer, seedPairing: () => Promise<unknown>): Promise<Shadow> {
  await seedPairing()
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto(`https://www.youtube.com/${HANDLE}`)
  await expect(page.locator('html')).toHaveAttribute('data-tube-ext-modules', /content\/sidebar/)
  await expect(page.locator(SECTION)).toHaveCount(1)
  const sh = await Shadow.open(page)
  await expect.poll(async () => (await card(sh)).title).toEqual([TITLE])
  void stub
  return sh
}

// ------------------------------------------------------------------ scenarios

test('twenty extension reloads with the channel page open: after each one the card shows the channel, never "pair again"', async ({ page, context, extensionId, stub, youtube, seedPairing }) => {
  test.setTimeout(RELOADS * 20_000 + 30_000)
  useStub(stub)
  const sh = await openChannelPage(page, stub, seedPairing)
  const reloader = await extensionReloader(context, extensionId)
  const seen: string[] = []
  try {
    for (let i = 1; i <= RELOADS; i++) {
      const before = await newestGen(page)
      await reloader.reload()
      await page.bringToFront()
      await expect.poll(() => allNewerThan(page, before), { message: `reload ${i}: the new copy took over` }).toBe(true)
      // sample the card while the new copy reads it: no sample may ask to pair again
      await expect
        .poll(
          async () => {
            const c = await card(sh)
            seen.push(...c.note, ...c.conn)
            return c.title
          },
          { message: `reload ${i}: the card shows the channel`, intervals: [100] }
        )
        .toEqual([TITLE])
      expect(seen.filter((n) => PAIR_AGAIN.test(n)), `reload ${i}`).toEqual([])
    }
    test.info().annotations.push({ type: 'reloads', description: String(RELOADS) })
  } finally {
    await reloader.close()
    await sh.close()
  }
  void youtube
})

test('the first proof of the new service worker is slow: the card still shows the channel, on its first read', async ({ page, stub, youtube, seedPairing, reloadExtension }) => {
  useStub(stub)
  const sh = await openChannelPage(page, stub, seedPairing)
  try {
    const before = await newestGen(page)
    // shorter than the client's time limit plus its wait before the second ask (800 + 250 ms)
    const stalled = stallFirstProofs(stub, 2500, 700)
    const since = Date.now()
    const { extensionsPage } = await reloadExtension()
    await extensionsPage.close()
    await page.bringToFront()
    await expect.poll(() => allNewerThan(page, before)).toBe(true)
    const notes: string[] = []
    await expect
      .poll(
        async () => {
          const c = await card(sh)
          notes.push(...c.note, ...c.conn)
          return { title: c.title, note: c.note, conn: c.conn }
        },
        { intervals: [100], timeout: 15_000 }
      )
      .toEqual({ title: [TITLE], note: [], conn: [] })
    expect(stalled()).toBeGreaterThanOrEqual(1) // the slow answer did happen
    expect(notes.filter((n) => PAIR_AGAIN.test(n))).toEqual([])
    // the service worker got through by itself: it asked the proof again and never took its own server for a
    // stranger (that is when it scans the ports again, with `/health` without a nonce, and answers "pair again")
    const health = stub.log.filter((r) => r.at >= since && r.key === 'GET /health')
    expect(health.filter((r) => r.query.nonce).length).toBeGreaterThanOrEqual(2)
    expect(health.filter((r) => !r.query.nonce)).toEqual([])
    expect(stub.log.filter((r) => r.at >= since && r.key === 'GET /ext/channels/{id}').length).toBeGreaterThanOrEqual(1)
  } finally {
    await sh.close()
  }
  void youtube
})

test('the channel leaves the library in Hermes: on the next state the card offers "Follow" again, without a page reload', async ({ page, stub, youtube, seedPairing, serviceWorker }) => {
  const lib = useStub(stub)
  const sh = await openChannelPage(page, stub, seedPairing)
  try {
    expect((await card(sh)).follow).toBe(0)
    lib.remove()
    // the next state read (the 30 s alarm; asked now)
    await serviceWorker.evaluate(() => (globalThis as unknown as SwScope).__tubeDebug.refreshState())
    await expect.poll(async () => (await card(sh)).follow).toBe(1)
    expect((await card(sh)).title.join(' ')).not.toContain('Tech')
  } finally {
    await sh.close()
  }
  void youtube
})
