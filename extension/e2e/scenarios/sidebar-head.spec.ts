// The bar's header line, measured (Chrome for Testing, temporary profile, fake range server, page built here — no
// network): in YouTube's 240 px guide with the section open, "HermesTube" is shown whole (its box is as wide as its
// text and nothing is clipped) in English and Portuguese, with a total of 1, 2 and 3 digits, with edit mode on and with
// the settings open; collapsed it stays whole; in the dock at its normal width the Edit button keeps its label.
// The bar is in a closed Shadow DOM: it is read and clicked through CDP (`DOM.getDocument {pierce}`).
import type { CDPSession, Page } from '@playwright/test'
import { expect, test, type StubRequest, type SwScope } from '../harness/index.ts'

const SECTION = 'tube-guide-section'
const DOCK = 'tube-dock'

// ------------------------------------------------------------------ page: a guide with YouTube's measurements

const PAGE_CSS = `
body { margin:0; font-family: Roboto, Arial, sans-serif; color:#0f0f0f; background:#fff; }
#masthead-container { position:fixed; top:0; left:0; right:0; height:56px; background:#fff; }
tp-yt-app-drawer#guide { position:fixed; top:56px; left:0; bottom:0; width:240px; display:block; overflow-y:auto; scrollbar-width:thin; }
ytd-guide-section-renderer { display:block; padding:12px; border-bottom:1px solid rgba(0,0,0,.2); }
ytd-guide-section-renderer h3 { margin:0; }
ytd-guide-section-renderer h3[hidden] { display:none; }
#guide-section-title { display:block; padding:6px 12px 4px; font-size:16px; line-height:22px; font-weight:500; }
ytd-guide-entry-renderer { display:block; width:204px; height:40px; border-radius:10px; }
a#endpoint { display:flex; height:40px; color:inherit; text-decoration:none; }
tp-yt-paper-item { display:flex; align-items:center; box-sizing:border-box; width:100%; padding:0 12px; }
yt-icon.guide-icon { display:flex; width:24px; height:24px; margin-right:24px; flex:none; }
yt-icon[hidden], yt-img-shadow[hidden] { display:none !important; }
yt-img-shadow { display:flex; width:24px; height:24px; margin-right:24px; border-radius:50%; background:#3b82c4; flex:none; }
.title { flex:1; min-width:0; font-size:14px; line-height:20px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
ytd-mini-guide-renderer[hidden] { display:none; }
#page-manager { padding:80px 24px 24px 264px; }
`

const entry = (href: string, title: string, avatar = false) =>
  `<ytd-guide-entry-renderer><a id="endpoint" href="${href}" title="${title}"><tp-yt-paper-item><yt-icon class="guide-icon"${avatar ? ' hidden=""' : ''}></yt-icon><yt-img-shadow${avatar ? '' : ' hidden=""'}></yt-img-shadow><yt-formatted-string class="title">${title}</yt-formatted-string></tp-yt-paper-item></a></ytd-guide-entry-renderer>`

const section = (title: string | null, items: string, id: string) =>
  `<ytd-guide-section-renderer data-test="${id}"><h3${title ? '' : ' hidden=""'}><yt-formatted-string id="guide-section-title">${title ?? ''}</yt-formatted-string></h3><div id="items">${items}</div></ytd-guide-section-renderer>`

const PAGE = `<!doctype html><html><head><meta charset="utf-8"><title>YouTube</title><style>${PAGE_CSS}</style></head>
<body><ytd-app guide-persistent-and-visible=""><div id="masthead-container"></div>
<tp-yt-app-drawer id="guide" opened="" persistent=""><div id="contentContainer"><ytd-guide-renderer><div id="sections">${
  section(null, entry('/', 'Home') + entry('/feed/subscriptions', 'Subscriptions'), 'home') +
  section(null, entry('/feed/you', 'You') + entry('/feed/history', 'History'), 'you') +
  section('Subscriptions', entry('/@veritasium', 'Veritasium', true) + entry('/feed/channels', 'All subscriptions'), 'subs')
}</div></ytd-guide-renderer></div></tp-yt-app-drawer>
<ytd-mini-guide-renderer hidden=""><div id="items"></div></ytd-mini-guide-renderer>
<div id="page-manager"></div></ytd-app></body></html>`

test.use({ savedPages: [{ match: (u) => u.pathname === '/', html: PAGE }] })

// ------------------------------------------------------------------ fake server data

const NOW_S = Math.floor(Date.now() / 1000)

const state = (language: 'en' | 'pt-BR', total: number, position: 'left' | 'right' = 'left') => ({
  new_total: total,
  tabs: [{ tab_id: 'all-new', name: language === 'en' ? 'All new' : 'Tudo novo', count: total, icon: null }],
  folders: [{ folder_id: 'f_tech', name: 'Tech', count: Math.min(total, 9), parent_id: null }],
  search_pending: 0,
  queue_pending: 0,
  home_on_youtube: false,
  extras_honest_thumbnails: false,
  extras_hn_lens: false,
  extras_hn_channels: false,
  extras_import_lists: false,
  refresh_running: false,
  last_rss_at: NOW_S - 600,
  language,
  device_id: 'dev_stub',
  server_time: NOW_S,
  prefs: { bar_position: position, only_favorites: false, home_enabled: false, home_replaces_youtube: false, updated_at: 1 }
})

function useStub(stub: { set(key: string, reply: unknown): unknown }, s: object): void {
  stub.set('GET /ext/state', { body: { ok: true, data: s } })
  // Hermes answers the same preferences its state carries (an extension page that refreshes them, such as the
  // first-load tab, must not bring the contract example's position instead)
  stub.set('GET /ext/prefs', { body: { ok: true, data: (s as { prefs?: unknown }).prefs } })
  stub.set('GET /ext/queue', { body: { ok: true, data: { items: [], channels: {} } } })
  stub.set('GET /ext/feed', (_req: StubRequest) => ({ body: { ok: true, data: { items: [], next_cursor: null, counts: { total: 0, new: 0 } } } }))
}

// ------------------------------------------------------------------ CDP: closed Shadow DOM

interface CdpNode {
  nodeId: number
  nodeName: string
  children?: CdpNode[]
  shadowRoots?: CdpNode[]
}

interface HeadMeasure {
  /** the title's box against the width of its text (a Range over it: the laid-out text, clipped or not) */
  box: number
  text: number
  clipped: boolean
  content: string
  editLabel: string | null
  editPressed: string | null
  editName: string | null
  gearExpanded: string | null
  /** right edge of the last header button and of the section */
  lastRight: number
  sectionRight: number
}

// runs in the page: `this` = the closed Shadow root
const MEASURE_JS = String.raw`function () {
  const title = this.querySelector('.head-title')
  const range = document.createRange()
  range.selectNodeContents(title)
  const edit = this.querySelector('[data-part="edit"]')
  const label = edit && edit.querySelector('.edit-label')
  const gear = this.querySelector('[data-part="gear"]')
  const head = this.querySelector('.head')
  const last = head.lastElementChild
  return {
    box: title.getBoundingClientRect().width,
    text: range.getBoundingClientRect().width,
    clipped: title.scrollWidth > title.clientWidth,
    content: title.textContent,
    editLabel: label ? getComputedStyle(label).display : null,
    editPressed: edit ? edit.getAttribute('aria-pressed') : null,
    editName: edit ? edit.getAttribute('aria-label') : null,
    gearExpanded: gear ? gear.getAttribute('aria-expanded') : null,
    lastRight: last.getBoundingClientRect().right,
    sectionRight: this.querySelector('.section').getBoundingClientRect().right
  }
}`

class Shadow {
  private constructor(
    private readonly page: Page,
    private readonly cdp: CDPSession
  ) {}

  static async open(page: Page): Promise<Shadow> {
    return new Shadow(page, await page.context().newCDPSession(page))
  }

  private async rootOf(tag: string): Promise<number | null> {
    const { root } = (await this.cdp.send('DOM.getDocument', { depth: -1, pierce: true })) as { root: CdpNode }
    const want = tag.toUpperCase()
    const stack: CdpNode[] = [root]
    while (stack.length) {
      const n = stack.pop()!
      if (n.nodeName === want && n.shadowRoots?.length) return n.shadowRoots[0].nodeId
      stack.push(...(n.children ?? []), ...(n.shadowRoots ?? []))
    }
    return null
  }

  private async on<T>(nodeId: number, fn: string): Promise<T> {
    const { object } = await this.cdp.send('DOM.resolveNode', { nodeId })
    const { result } = await this.cdp.send('Runtime.callFunctionOn', { objectId: object.objectId!, functionDeclaration: fn, returnByValue: true })
    await this.cdp.send('Runtime.releaseObject', { objectId: object.objectId! })
    return result.value as T
  }

  async first(tag: string, selector: string): Promise<number | null> {
    const root = await this.rootOf(tag)
    if (!root) return null
    const { nodeIds } = await this.cdp.send('DOM.querySelectorAll', { nodeId: root, selector })
    return nodeIds[0] ?? null
  }

  async text(tag: string, selector: string): Promise<string | null> {
    const id = await this.first(tag, selector)
    return id ? this.on<string>(id, 'function () { return this.textContent }') : null
  }

  async measure(tag: string): Promise<HeadMeasure | null> {
    const root = await this.rootOf(tag)
    return root ? this.on<HeadMeasure>(root, MEASURE_JS) : null
  }

  async click(tag: string, selector: string): Promise<void> {
    const id = await this.first(tag, selector)
    if (!id) throw new Error(`not found: ${tag} ${selector}`)
    const b = await this.on<{ x: number; y: number; width: number; height: number }>(id, 'function () { const r = this.getBoundingClientRect(); return { x: r.x, y: r.y, width: r.width, height: r.height } }')
    await this.page.mouse.click(b.x + b.width / 2, b.y + b.height / 2)
  }

  close(): Promise<void> {
    return this.cdp.detach().catch(() => undefined)
  }
}

function whole(m: HeadMeasure | null, what: string): void {
  expect(m, what).not.toBeNull()
  test.info().annotations.push({ type: 'head', description: `${what}: ${JSON.stringify(m)}` })
  expect(m!.content, what).toBe('HermesTube')
  expect(m!.clipped, `${what}: clipped`).toBe(false)
  expect(m!.box, `${what}: title box against its text`).toBeGreaterThanOrEqual(m!.text - 0.5)
}

// ------------------------------------------------------------------ scenarios

for (const lang of ['en', 'pt-BR'] as const) {
  test(`guide, 240 px, ${lang}: "HermesTube" whole with the section open (1 to 3 digits, edit on, settings open) and collapsed`, async ({ page, stub, youtube, seedPairing, serviceWorker }) => {
    test.setTimeout(90_000)
    const editName = lang === 'en' ? 'Edit' : 'Editar'
    useStub(stub, state(lang, 8))
    await seedPairing()
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto('https://www.youtube.com/')
    await expect(page.locator(SECTION)).toHaveCount(1)
    const sh = await Shadow.open(page)
    expect(await page.evaluate<number>(`document.querySelector('${SECTION}').getBoundingClientRect().width`)).toBe(240)

    for (const total of [8, 88, 888]) {
      useStub(stub, state(lang, total))
      await serviceWorker.evaluate(() => (globalThis as unknown as SwScope).__tubeDebug.refreshState())
      await expect.poll(() => sh.text(SECTION, '[data-part="total"]')).toBe(String(total))
      await expect.poll(() => sh.measure(SECTION).then((m) => m?.editPressed ?? null)).toBe('false')
      const m = await sh.measure(SECTION)
      whole(m, `open ${total}`)
      // no room for the label in the guide: the icon alone, with the same name; the line stays inside the guide
      expect(m!.editLabel).toBe('none')
      expect(m!.editName).toBe(editName)
      expect(m!.lastRight).toBeLessThanOrEqual(m!.sectionRight - 6)
    }

    // edit mode on: the button stays pressed and the title whole
    await sh.click(SECTION, '[data-part="edit"]')
    await expect.poll(() => sh.measure(SECTION).then((m) => m?.editPressed ?? null)).toBe('true')
    whole(await sh.measure(SECTION), 'edit on')
    await sh.click(SECTION, '[data-part="edit"]')
    await expect.poll(() => sh.measure(SECTION).then((m) => m?.editPressed ?? null)).toBe('false')

    // settings open
    await sh.click(SECTION, '[data-part="gear"]')
    await expect.poll(() => sh.measure(SECTION).then((m) => m?.gearExpanded ?? null)).toBe('true')
    whole(await sh.measure(SECTION), 'settings open')
    await sh.click(SECTION, '[data-part="gear"]')
    await expect.poll(() => sh.measure(SECTION).then((m) => m?.gearExpanded ?? null)).toBe('false')

    // collapsed
    await sh.click(SECTION, '[data-part="collapse"]')
    await expect.poll(() => sh.measure(SECTION).then((m) => m?.editPressed ?? 'gone')).toBe('gone')
    whole(await sh.measure(SECTION), 'collapsed')
    void youtube
    await sh.close()
  })
}

test('dock, normal width, pt-BR, 3 digits: "HermesTube" whole and the Edit label shown', async ({ page, stub, youtube, seedPairing }) => {
  useStub(stub, state('pt-BR', 888, 'right'))
  await seedPairing()
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('https://www.youtube.com/')
  const sh = await Shadow.open(page)
  // the dock starts as its collapsed tab: open it
  await expect.poll(() => sh.text(DOCK, '[data-part="badge"]'), { timeout: 15_000 }).toBe('888')
  await sh.click(DOCK, '[data-part="handle"]')
  await expect.poll(() => sh.text(DOCK, '[data-part="total"]')).toBe('888')
  const m = await sh.measure(DOCK)
  whole(m, 'dock')
  expect(m!.editLabel).not.toBe('none')
  void youtube
  await sh.close()
})
