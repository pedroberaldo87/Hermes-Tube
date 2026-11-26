// content/sidebar — controller: one state, one bar, three mounts. The bar (header with the gear, settings, tabs and
// folder tree) and its video pane are the same wherever they go; `BrowserPrefs.bar_position` picks the mount:
//   - `left`: a section inside YouTube's guide + an entry in the mini-guide (guide.ts); the whole block collapses to
//     its header line (`BarUiState.collapsed`, shared by every tab of this browser);
//   - `right`: an own dock fixed to the right edge, over the page (dock-layout.ts); collapsed it is a thin tab;
//   - `off`: nothing is injected.
// The mount follows the preference without a page reload (new `ExtState`, a save from the gear, a check when the tab
// gets focus). Synchronous Preact render on every change. Every entry point (start, new state, observer, event,
// response) goes through `guard`: any exception turns the bar off silently (removes the hosts, listeners and observers)
// and never reaches the page (no `error`/`unhandledrejection` on the window).
import { type ComponentChildren, h, render } from 'preact'
import type { BarPosition, BrowserPrefs, BrowserPrefsPatch, Envelope, ExtState, FeedItem, FeedPage, ReadScope } from '../../../../shared/api-types'
import type { BarUiState, ConnectionStatus } from '../../../../shared/ext-messages'
import { STORAGE_KEYS } from '../../../../shared/ext-messages'
import { BAR_TOGGLE_MESSAGE, isBarPosition, newerPrefs, normalizeBarUi, normalizePrefs } from '../../lib/bar'
import type { ContentContext } from '../../lib/content'
import { getLanguage, onLanguageChange } from '../../lib/i18n'
import { isNewer } from '../../lib/self-update'
import { type TrustCheck, isTrustedEvent, runAction } from './actions'
import { DOCK_TAG, YT, dockWidth, handleTop, isFullscreen, isVideoPage, mastheadBottom as dockTop, playerBox } from './dock-layout'
import {
  MINI_TAG,
  PANEL_TAG,
  SECTION_TAG,
  drawerOpen,
  guideEdge,
  guideSections,
  mastheadBottom,
  measureGuide,
  metricsCss,
  miniItems,
  miniVisible,
  placeMini,
  placeSection,
  watchGuide
} from './guide'
import { type LibraryUi, createLibraryUi } from './library-ui'
import { type FolderNode, type Scope, type SidebarData, buildFolderTree, favoritesView, findFolder, keyOf, normalizeState, visibleKeys, withTabLabels } from './model'
import { DOCK_CSS, MINI_CSS, PANEL_CSS, SECTION_CSS } from './styles'
import { type ConnState, type PanelState, type SectionProps, type SettingsState, type Tr, DockView, MiniView, PanelView, SectionView, UpdateNoticeView, isOff } from './view'

/** Own key in chrome.storage.local: open folders in the tree (`{expanded: string[]}`). */
export const SIDEBAR_TREE_KEY = STORAGE_KEYS.sidebarTree
/** Own key in chrome.storage.local: the bar's local state (`BarUiState`), shared by every tab of this browser. */
export const BAR_UI_KEY = STORAGE_KEYS.barUi
export const FEED_LIMIT = 20
export const UNDO_MS = 5000
/** At most one preference check per this many ms when the tab gets focus (the page can fire focus events at will). */
export const PREFS_CHECK_MS = 5000
/** More than this many re-placements in 10 s = a fight with YouTube: the bar gives up (disappears). */
const MAX_PLACEMENTS = 40
/** Start stamp of a copy of the bar, written on its hosts. After a reload or update of the extension an older copy
 *  can linger in the page: its hosts are removed, and a copy that finds a newer stamp turns itself off. */
export const GEN_ATTR = 'data-tube-gen'
const HOST_TAGS = new Set([SECTION_TAG, MINI_TAG, PANEL_TAG, DOCK_TAG].map((tag) => tag.toUpperCase()))
let lastGen = 0
function nextGen(): number {
  const stamp = (performance.timeOrigin || 0) + performance.now()
  lastGen = Math.max(stamp, lastGen + 0.001)
  return lastGen
}

export type HostKind = 'section' | 'mini' | 'panel' | 'dock'

export interface SidebarOptions {
  doc?: Document
  now?: () => number
  /** tests: receives each (closed) Shadow root created */
  inspect?: (kind: HostKind, root: ShadowRoot) => void
  /** whether a click or key came from the person (default: `event.isTrusted`); writes need it */
  trusted?: TrustCheck
  /** the page address now (default: the document's); SPA navigation changes it */
  url?: () => URL
  /** how long the notice with Undo stays (ms; tests make it short) */
  noticeMs?: number
  /** how long before the card asks again after an `unauthorized` refusal (ms; tests make it short) */
  cardRetryMs?: number
}

interface Host {
  el: HTMLElement
  root: ShadowRoot
  vars: HTMLStyleElement
  mount: HTMLElement
}

export interface SidebarController {
  stop(): void
}

/** `ExtState.prefs` when the plugin sends it (an older plugin does not). */
function statePrefs(state: ExtState | null | undefined): BrowserPrefs | null {
  const p = (state as { prefs?: unknown } | null | undefined)?.prefs
  return p && typeof p === 'object' ? normalizePrefs(p) : null
}

/** The mount an `ExtState` asks for (what the content runtime uses to attach the module at all). */
export function barPositionOf(state: ExtState | null | undefined): BarPosition {
  return (statePrefs(state) ?? normalizePrefs(null)).bar_position
}

export async function startSidebar(ctx: ContentContext, opts: SidebarOptions = {}): Promise<SidebarController> {
  const doc = opts.doc ?? document
  const now = opts.now ?? (() => Date.now())
  const win = doc.defaultView ?? window
  const urlOf = opts.url ?? (() => new URL(win.location.href))
  const trusted = opts.trusted ?? isTrustedEvent
  const gen = nextGen()

  let dead = false
  let raw: SidebarData = normalizeState(ctx.state)
  let prefs: BrowserPrefs = statePrefs(ctx.state) ?? normalizePrefs(null)
  let view = favoritesView(raw, prefs.only_favorites)
  let data: SidebarData = view.data
  let tree: FolderNode[] = buildFolderTree(data.folders)
  let conn: ConnState = 'unknown'
  const expanded = new Set<string>()
  let focusKey: string | null = null
  let open: PanelState | null = null
  let openKey: string | null = null
  let seq = 0
  let pendingRead: { scope: Scope; timer: ReturnType<typeof setTimeout> } | null = null
  let theme: 'light' | 'dark' = 'light'
  let placements: number[] = []
  let mode: BarPosition | null = null
  let ui: BarUiState = { collapsed: false, dock_open: false }
  let dockOpen = false
  let fullscreen = false
  let settings: SettingsState | null = null
  let lastPrefsCheck = -Infinity
  let section: Host | null = null
  let mini: Host | null = null
  let panel: Host | null = null
  let dock: Host | null = null
  let watcher: ReturnType<typeof watchGuide> | null = null
  const cleanups: Array<() => void> = []
  /** listeners and observers of the current mount (dropped when the mount changes) */
  const mountCleanups: Array<() => void> = []

  const tr: Tr = (key, vars) => ctx.t('sidebar', key, vars)

  // ------------------------------------------------------------------ guard

  function die(e: unknown): void {
    if (dead) return
    try {
      console.debug('[tube] sidebar off:', e instanceof Error ? e.message : String(e))
    } catch {
      /* console missing */
    }
    teardown(false)
  }

  function guard<A extends unknown[]>(fn: (...a: A) => void): (...a: A) => void {
    return (...a: A) => {
      if (dead) return
      try {
        fn(...a)
      } catch (e) {
        die(e)
      }
    }
  }

  const later = (p: Promise<unknown>): void => {
    p.catch(die)
  }

  // ------------------------------------------------------------------ hosts

  function makeHost(tag: string, kind: HostKind, css: string): Host {
    const el = doc.createElement(tag)
    el.setAttribute(GEN_ATTR, String(gen))
    el.setAttribute('data-theme', theme)
    const root = el.attachShadow({ mode: 'closed' })
    opts.inspect?.(kind, root)
    const base = doc.createElement('style')
    base.textContent = css
    const vars = doc.createElement('style')
    const mount = doc.createElement('div')
    mount.className = 'mount'
    root.append(base, vars, mount)
    // keys inside the bar do not reach YouTube's shortcuts (k, j, /, f…)
    for (const type of ['keydown', 'keyup', 'keypress']) mount.addEventListener(type, (e) => e.stopPropagation())
    return { el, root, vars, mount }
  }

  const hosts = (): Host[] => [section, mini, panel, dock].filter((x): x is Host => x !== null)
  /** where the bar itself is drawn: the guide section or the dock */
  const barRoot = (): ShadowRoot | null => section?.root ?? dock?.root ?? null

  /** Follows `html[dark]`; returns whether it changed (the section line is measured again in the new theme). */
  function setTheme(): boolean {
    const next = doc.documentElement.hasAttribute('dark') ? 'dark' : 'light'
    const changed = next !== theme
    theme = next
    for (const host of hosts()) if (host.el.getAttribute('data-theme') !== theme) host.el.setAttribute('data-theme', theme)
    return changed
  }

  function remeasure(): void {
    const sections = guideSections(doc)
    if (!sections) return
    const css = metricsCss(measureGuide(sections))
    for (const host of [section, mini, panel]) if (host && host.vars.textContent !== css) host.vars.textContent = css
  }

  function placed(): void {
    const t = Date.now()
    placements = placements.filter((x) => t - x < 10_000)
    placements.push(t)
    if (placements.length > MAX_PLACEMENTS) throw new Error('page keeps rebuilding; giving up')
  }

  /**
   * Hosts of another copy of the bar where ours live (guide sections, mini-guide, page body): an older copy's go away
   * (an orphan without the takeover puts its host back and gives up after `MAX_PLACEMENTS`; ours does not count
   * these removals); a newer copy's mean this one is the stale copy, so it turns itself off.
   */
  function evictOthers(parents: Array<Element | null>): void {
    const mine = new Set<Element>(hosts().map((x) => x.el))
    for (const parent of parents) {
      if (!parent) continue
      for (const el of [...parent.children]) {
        if (!HOST_TAGS.has(el.tagName) || mine.has(el)) continue
        if (Number(el.getAttribute(GEN_ATTR)) > gen) throw new Error('a newer copy of the bar is on the page')
        el.remove()
      }
    }
  }

  // ------------------------------------------------------------------ mounts

  /** Removes every host and the listeners of the current mount. */
  function unmount(): void {
    watcher?.dispose()
    watcher = null
    for (const c of mountCleanups.splice(0)) {
      try {
        c()
      } catch {
        /* nothing */
      }
    }
    for (const host of hosts()) {
      try {
        render(null, host.mount)
      } catch {
        /* nothing */
      }
      host.el.remove()
    }
    section = mini = panel = dock = null
    placements = []
  }

  function setMode(next: BarPosition): void {
    if (next === mode) return
    if (open) closePanel(false)
    settings = null
    unmount()
    mode = next
    if (mode === 'left') {
      watcher = watchGuide(doc, onMutate)
    } else if (mode === 'right') {
      // a video page always starts collapsed; elsewhere the dock remembers how it was left
      dockOpen = ui.dock_open === true && !isVideoPage(urlOf())
      startDockWatch()
    }
    syncListening()
    check()
  }

  /** Checks the position of the hosts (called by the observers and by navigation). */
  function check(): void {
    if (mode === 'left') checkLeft()
    else if (mode === 'right') checkRight()
  }

  function checkLeft(): void {
    let moved = setTheme()
    const sections = guideSections(doc)
    evictOthers([sections, miniItems(doc), doc.body])
    if (sections) {
      if (!section) {
        section = makeHost(SECTION_TAG, 'section', SECTION_CSS)
        moved = true
      }
      const r = placeSection(sections, section.el)
      if (r === true) {
        placed()
        moved = true
      }
    } else if (section?.el.isConnected) {
      section.el.remove()
    }
    const items = miniItems(doc)
    if (items) {
      if (!mini) {
        mini = makeHost(MINI_TAG, 'mini', MINI_CSS)
        moved = true
      }
      if (placeMini(items, mini.el)) {
        placed()
        moved = true
      }
    }
    if (moved) {
      remeasure()
      draw()
    }
    // pane: the anchor is gone or the drawer/mini-guide closed
    if (open) {
      const anchor = open.anchor === 'section' ? section?.el : mini?.el
      const visible = anchor?.isConnected && (open.anchor === 'section' ? drawerOpen(anchor) : miniVisible(anchor))
      if (!visible) closePanel(false)
    }
    watcher?.retarget()
  }

  function checkRight(): void {
    setTheme()
    evictOthers([doc.body, doc.documentElement])
    if (!dock) dock = makeHost(DOCK_TAG, 'dock', DOCK_CSS)
    const parent = doc.body ?? doc.documentElement
    if (dock.el.parentElement !== parent) {
      parent.append(dock.el)
      placed()
    }
    const fs = isFullscreen(doc)
    if (fs !== fullscreen) fullscreen = fs
    if (fullscreen) dock.el.setAttribute('hidden', '')
    else if (dock.el.hasAttribute('hidden')) dock.el.removeAttribute('hidden')
    if (open && (!dockOpen || fullscreen)) closePanel(false)
    retargetDockWatch()
    draw()
  }

  // right mode: theme, our host being removed, YouTube's full screen / theater flags, window size
  let dockMo: MutationObserver | null = null
  let dockTargets: Element[] = []

  function dockWanted(): Array<[Element, MutationObserverInit]> {
    const out: Array<[Element, MutationObserverInit]> = [[doc.documentElement, { attributes: true, attributeFilter: ['dark'] }]]
    if (doc.body) out.push([doc.body, { childList: true }])
    const watch = doc.querySelector(YT.watch)
    if (watch) out.push([watch, { attributes: true, attributeFilter: [...YT.watchAttrs] }])
    return out
  }

  function retargetDockWatch(): void {
    if (!dockMo) return
    const next = dockWanted()
    const same = next.length === dockTargets.length && next.every(([el], i) => el === dockTargets[i] && el.isConnected)
    if (same) return
    dockMo.disconnect()
    dockTargets = next.map(([el]) => el)
    for (const [el, init] of next) dockMo.observe(el, init)
  }

  function startDockWatch(): void {
    const onChange = guard(() => check())
    const onResize = guard(() => draw())
    // the player moves when the page scrolls (and the miniplayer is the same element): the tab follows, at most every 100 ms
    let scrollTimer: ReturnType<typeof setTimeout> | null = null
    const onScroll = guard(() => {
      if (scrollTimer || dockOpen) return
      scrollTimer = setTimeout(
        guard(() => {
          scrollTimer = null
          draw()
        }),
        100
      )
    })
    dockMo = new MutationObserver(onChange)
    dockTargets = []
    retargetDockWatch()
    doc.addEventListener('fullscreenchange', onChange)
    win.addEventListener('resize', onResize)
    win.addEventListener('scroll', onScroll, { passive: true })
    mountCleanups.push(() => {
      dockMo?.disconnect()
      dockMo = null
      dockTargets = []
      if (scrollTimer) clearTimeout(scrollTimer)
      doc.removeEventListener('fullscreenchange', onChange)
      win.removeEventListener('resize', onResize)
      win.removeEventListener('scroll', onScroll)
    })
  }

  // ------------------------------------------------------------------ rendering

  function scopeCount(scope: Scope | null): number {
    if (!scope) return data.total
    if (scope.kind === 'tab') return data.tabs.find((t) => t.id === scope.id)?.count ?? 0
    return findFolder(tree, scope.id)?.count ?? 0
  }

  /** The actions of the bar: the card of the page's channel, the edit mode and the notice with Undo. */
  let actions: LibraryUi | null = null

  /** A newer extension in Hermes (`ExtState.extension_version`): the notice with Update; never updates by itself. */
  let shipped: string | null = shippedNewer(ctx.state)
  function shippedNewer(state: ExtState | null | undefined): string | null {
    const offered = typeof state?.extension_version === 'string' ? state.extension_version : null
    return offered && isNewer(offered, runningVersion()) ? offered : null
  }
  function runningVersion(): string {
    try {
      return chrome.runtime.getManifest().version
    } catch {
      return ''
    }
  }
  function onUpdate(e: MouseEvent): void {
    if (!trusted(e)) return
    void ctx.send('update.open', {})
  }
  function topSlot(): ComponentChildren | null {
    const rest = actions?.top() ?? null
    if (!shipped) return rest
    return [h(UpdateNoticeView, { t: tr, version: shipped, onUpdate }), rest]
  }

  function barProps(placement: 'left' | 'right', shown: SidebarData, lang: ReturnType<typeof getLanguage>): SectionProps {
    return {
      t: tr,
      lang,
      data: shown,
      tree,
      expanded,
      focusKey: focusKey ?? keys()[0] ?? null,
      openKey: open?.anchor === 'section' ? openKey : null,
      conn,
      onClick: onTreeClick,
      onKeyDown: onTreeKey,
      onFocusIn: onTreeFocus,
      placement,
      collapsed: ui.collapsed,
      favEmpty: view.empty,
      prefs,
      settings,
      top: topSlot(),
      editing: actions?.editing() ?? false,
      editBody: actions?.editBody() ?? null,
      onEdit: actions && !isOff(conn) ? actions.onEditToggle : undefined,
      onHead: placement === 'left' ? onHead : undefined,
      onGear,
      onSetting,
      onSettingsKey,
      onSettingsClick,
      onSettingsPointer,
      onShowAll,
      onCloseBar: placement === 'right' ? onCloseBar : undefined
    }
  }

  function draw(): void {
    if (dead) return
    const lang = getLanguage()
    // built-in tab names follow the language; an open tab keeps its heading in step
    const shown = withTabLabels(data, (key) => tr(key))
    const tabName = open?.scope?.kind === 'tab' ? shown.tabs.find((tab) => tab.id === open!.scope!.id)?.name : undefined
    const openShown = tabName && open?.scope ? { ...open, scope: { ...open.scope, name: tabName } } : open
    if (section) render(h(SectionView, barProps('left', shown, lang)), section.mount)
    if (mini) render(h(MiniView, { t: tr, lang, total: shown.total, open: open?.anchor === 'mini', conn, onClick: onMiniClick }), mini.mount)
    const width = dockWidth(win.innerWidth || 1280)
    if (dock) {
      const top = dockTop(doc)
      render(
        h(DockView, {
          t: tr,
          lang,
          open: dockOpen,
          total: shown.total,
          conn,
          handleTop: handleTop({ width: win.innerWidth || 1280, height: win.innerHeight || 800 }, top, playerBox(doc)),
          width,
          top,
          onHandle: onDockHandle,
          onKeyDown: onDockKey,
          bar: barProps('right', shown, lang)
        }),
        dock.mount
      )
    }
    if (panel) {
      const anchorEl = open?.anchor === 'mini' ? mini?.el : section?.el
      render(
        h(PanelView, {
          t: tr,
          lang,
          now: now(),
          open: openShown,
          data: shown,
          tree,
          left: anchorEl ? guideEdge(anchorEl, open?.anchor ?? 'section') : 240,
          top: mode === 'right' ? dockTop(doc) : mastheadBottom(doc),
          side: mode === 'right' ? 'right' : 'left',
          right: width + 8,
          undoMs: UNDO_MS,
          scopeCount: scopeCount(open?.scope ?? null),
          on: panelOn
        }),
        panel.mount
      )
    }
  }

  // ------------------------------------------------------------------ state, preferences and connection

  /** Recomputes what the bar shows (only favorites) and keeps the focus on a row that still exists. */
  function recompute(): void {
    view = favoritesView(raw, prefs.only_favorites)
    data = view.data
    tree = buildFolderTree(data.folders)
    const list = visibleKeys(data.tabs, tree, expanded)
    if (focusKey && !list.includes(focusKey)) focusKey = null
    if (open?.scope && !scopeOf(keyOf(open.scope.kind, open.scope.id))) closePanel(false)
  }

  /** A preference value from anywhere (state, a save, a check): the most recent one wins; the mount follows. */
  function applyPrefs(next: BrowserPrefs): void {
    prefs = newerPrefs(next, prefs)
    recompute()
    setMode(prefs.bar_position)
    draw()
  }

  function applyState(state: ExtState | null): void {
    if (!state) return
    raw = normalizeState(state)
    shipped = shippedNewer(state)
    const sp = statePrefs(state)
    if (sp) applyPrefs(sp)
    else {
      recompute()
      draw()
    }
    // the same signal that redraws the folders and counters: a channel added to or removed from the library in Hermes
    // leaves no trace in them when it has no new videos, so the card asks again
    actions?.libraryChanged()
  }

  async function refreshConn(): Promise<void> {
    const res = (await ctx.send('conn.status', {})) as Envelope<ConnectionStatus>
    if (dead || !res?.ok || !res.data) return
    const next = res.data.state
    if (next !== conn) {
      conn = next
      draw()
    }
  }

  /** The tab got focus: a change made in Hermes since the last state read shows up now (spaced out). */
  function refreshPrefs(): void {
    const t = Date.now()
    if (t - lastPrefsCheck < PREFS_CHECK_MS) return
    lastPrefsCheck = t
    later(
      (async () => {
        const res = (await ctx.send('prefs.get', { refresh: true })) as Envelope<BrowserPrefs>
        if (dead || !res?.ok || !res.data) return
        applyPrefs(normalizePrefs(res.data))
      })()
    )
  }

  /**
   * Saves a preference through the background after a real click or key; on success the bar moves/filters at once.
   * A new place chosen in the bar's own settings keeps them open there, with the focus on the place just chosen (the
   * bar is drawn anew in the other place, so the focus would otherwise be lost).
   */
  async function savePrefs(e: Event, patch: BrowserPrefsPatch, fromSettings = false): Promise<void> {
    if (!trusted(e)) {
      draw() // puts the controls back as they were
      return
    }
    if (settings) settings = { status: 'saving', draft: settings.draft }
    draw()
    const res = await runAction(ctx, trusted, e, 'prefs.set', patch)
    if (dead) return
    if (res?.ok && res.data) {
      const before = mode
      if (settings) settings = { status: 'idle' }
      applyPrefs(normalizePrefs(res.data))
      if (fromSettings && mode !== before && (mode === 'left' || mode === 'right')) {
        settings = { status: 'idle' }
        if (mode === 'right') setDockOpen(true, { focus: false })
        draw()
        barRoot()?.querySelector<HTMLElement>(`input[name="tube-bar-position"][value="${mode}"]`)?.focus()
      }
    } else {
      if (settings) settings = { status: 'error', draft: settings.draft, error: res && !res.ok ? res.error : null }
      draw()
      // the radios were off while saving: the focus goes back to the one picked
      if (fromSettings) barRoot()?.querySelector<HTMLElement>('input[name="tube-bar-position"]:checked')?.focus()
    }
  }

  function saveUi(): Promise<void> {
    return chrome.storage.local.set({ [BAR_UI_KEY]: { ...ui } })
  }

  // ------------------------------------------------------------------ the bar's own controls

  function setCollapsed(on: boolean, persist: boolean): void {
    if (ui.collapsed === on) return
    ui = { ...ui, collapsed: on }
    if (on) {
      settings = null
      if (open?.anchor === 'section') closePanel(false)
    }
    draw()
    if (persist) later(saveUi())
  }

  function dockHasFocus(): boolean {
    return Boolean(dock && dock.root.activeElement)
  }

  function setDockOpen(on: boolean, opts2: { focus?: boolean; persist?: boolean } = {}): void {
    if (dockOpen === on) return
    dockOpen = on
    if (!on) {
      settings = null
      if (open) closePanel(false)
    }
    if (opts2.persist !== false) {
      ui = { ...ui, dock_open: on }
      later(saveUi())
    }
    draw()
    syncListening()
    if (opts2.focus === false) return
    if (on) {
      const k = focusKey ?? keys()[0]
      if (k) focusRow(k)
    } else {
      dock?.root.querySelector<HTMLElement>('[data-part="handle"]')?.focus()
    }
  }

  /** Keyboard shortcut (message from the service worker). */
  function toggleBar(): void {
    if (mode === 'left') setCollapsed(!ui.collapsed, true)
    else if (mode === 'right' && !fullscreen) setDockOpen(!dockOpen, { focus: !dockOpen || dockHasFocus() })
  }

  const onHead = guard((e: MouseEvent) => {
    if ((e.target as Element | null)?.closest?.('[data-part="gear"], [data-part="close-bar"], [data-part="edit"]')) return
    setCollapsed(!ui.collapsed, true)
  })

  const onGear = guard(() => {
    settings = settings ? null : { status: 'idle' }
    draw()
  })

  function closeSettings(): void {
    settings = null
    draw()
    barRoot()?.querySelector<HTMLElement>('[data-part="gear"]')?.focus()
  }

  /** The last key in the settings was an arrow key: the click that follows is the browser moving the radio choice. */
  let arrowPick = false

  const onSettingsKey = guard((e: KeyboardEvent) => {
    if (!settings) return
    arrowPick = e.key === 'ArrowUp' || e.key === 'ArrowDown' || e.key === 'ArrowLeft' || e.key === 'ArrowRight'
    if (e.key === 'Escape') {
      e.preventDefault()
      closeSettings()
      return
    }
    // Enter applies the place picked with the arrow keys (a real key from the person only)
    const input = e.target as HTMLInputElement | null
    if (e.key === 'Enter' && settings.draft && input?.type === 'radio' && settings.status !== 'saving') {
      e.preventDefault()
      const draft = settings.draft
      later(savePrefs(e, { bar_position: draft }, true))
    }
  })

  const onSettingsPointer = guard(() => {
    arrowPick = false
  })

  /**
   * The settings save on `change`, which the browser fires after the click on a radio or checkbox (mouse, Space or the
   * arrow keys). Whether the person made it is told by that click: it is remembered here, and `change` needs it.
   * The arrow keys move the radio choice one place at a time and each step is such a click: a step only picks (the
   * bar would otherwise move, or hide, at every key), and Enter applies what was picked.
   */
  let armed: { target: EventTarget; click: Event; arrow: boolean } | null = null
  const onSettingsClick = guard((e: MouseEvent) => {
    armed = e.target && trusted(e) ? { target: e.target, click: e, arrow: arrowPick } : null
  })

  const onSetting = guard((e: Event) => {
    const input = e.currentTarget as HTMLInputElement | null
    const click = armed?.target === input ? armed.click : null
    const arrow = armed?.arrow === true
    armed = null
    if (!input || !click) {
      draw() // not from the person: the controls go back to the saved values
      return
    }
    let patch: BrowserPrefsPatch
    if (input.type === 'radio') {
      if (!isBarPosition(input.value)) return
      if (arrow) {
        settings = { status: settings?.status === 'saving' ? 'saving' : 'idle', draft: input.value === prefs.bar_position ? undefined : input.value }
        draw()
        input.focus()
        return
      }
      patch = { bar_position: input.value }
    } else {
      patch = { only_favorites: input.checked }
    }
    later(savePrefs(click, patch, true))
  })

  const onShowAll = guard((e: MouseEvent) => later(savePrefs(e, { only_favorites: false })))

  const onDockHandle = guard(() => setDockOpen(true))
  const onCloseBar = guard(() => setDockOpen(false))

  const onDockKey = guard((e: KeyboardEvent) => {
    if (e.key !== 'Escape' || e.defaultPrevented || e.isComposing) return
    e.preventDefault()
    if (settings) closeSettings()
    else setDockOpen(false)
  })

  // ------------------------------------------------------------------ tree

  const keys = (): string[] => visibleKeys(data.tabs, tree, expanded)

  /** Row by key (ids come from the server: text comparison, never a built selector). */
  function rowEl(key: string): HTMLElement | null {
    const root = barRoot()
    if (!root) return null
    for (const el of root.querySelectorAll<HTMLElement>('[data-key]')) if (el.getAttribute('data-key') === key) return el
    return null
  }

  function focusRow(key: string): void {
    focusKey = key
    draw()
    rowEl(key)?.focus()
  }

  function scopeOf(key: string): Scope | null {
    const id = key.slice(2)
    if (key.startsWith('t:')) {
      const tab = data.tabs.find((t) => t.id === id)
      return tab ? { kind: 'tab', id, name: tab.name } : null
    }
    const f = findFolder(tree, id)
    return f ? { kind: 'folder', id, name: f.name } : null
  }

  function setExpanded(id: string, on: boolean): void {
    if (on === expanded.has(id)) return
    if (on) expanded.add(id)
    else expanded.delete(id)
    draw()
    later(chrome.storage.local.set({ [SIDEBAR_TREE_KEY]: { expanded: [...expanded] } }))
  }

  const keyFromEvent = (e: Event): string | null => (e.target as Element | null)?.closest?.('[data-key]')?.getAttribute('data-key') ?? null

  const onTreeClick = guard((e: MouseEvent) => {
    const key = keyFromEvent(e)
    if (!key) return
    if ((e.target as Element).closest('[data-part="toggle"]')) {
      e.preventDefault()
      setExpanded(key.slice(2), !expanded.has(key.slice(2)))
      return
    }
    focusKey = key
    toggleScope(key, 'section')
  })

  const onTreeFocus = guard((e: FocusEvent) => {
    const key = keyFromEvent(e)
    if (key && key !== focusKey) {
      focusKey = key
      draw()
    }
  })

  const onTreeKey = guard((e: KeyboardEvent) => {
    const key = keyFromEvent(e)
    if (!key || e.altKey || e.ctrlKey || e.metaKey) return
    const list = keys()
    const i = list.indexOf(key)
    const folder = key.startsWith('f:') ? findFolder(tree, key.slice(2)) : null
    const go = (k: string | undefined) => {
      if (k) focusRow(k)
      e.preventDefault()
    }
    switch (e.key) {
      case 'ArrowDown':
        return go(list[Math.min(list.length - 1, i + 1)])
      case 'ArrowUp':
        return go(list[Math.max(0, i - 1)])
      case 'Home':
        return go(list[0])
      case 'End':
        return go(list[list.length - 1])
      case 'ArrowRight':
        e.preventDefault()
        if (folder?.children.length) {
          if (!expanded.has(folder.id)) setExpanded(folder.id, true)
          else focusRow(keyOf('folder', folder.children[0].id))
        }
        return
      case 'ArrowLeft':
        e.preventDefault()
        if (folder?.children.length && expanded.has(folder.id)) setExpanded(folder.id, false)
        else if (folder?.parentId) focusRow(keyOf('folder', folder.parentId))
        return
      case 'Enter':
      case ' ':
        e.preventDefault()
        focusKey = key
        toggleScope(key, 'section')
        return
      case 'Escape':
        if (open) {
          e.preventDefault()
          closePanel(true)
        }
        return
      case 'Tab':
        if (!e.shiftKey && open && open.anchor === 'section' && openKey === key && focusFirstInPanel()) e.preventDefault()
        return
    }
  })

  const onMiniClick = guard(() => {
    if (open?.anchor === 'mini') return closePanel(true)
    flushRead()
    openPanel({ anchor: 'mini', view: 'tree', scope: null, status: 'ready', items: [], cursor: null, more: 'idle', read: 'idle' }, null)
  })

  // ------------------------------------------------------------------ pane

  function ensurePanel(): Host {
    if (!panel) {
      panel = makeHost(PANEL_TAG, 'panel', PANEL_CSS)
      remeasure()
    }
    if (!panel.el.isConnected) (doc.body ?? doc.documentElement).append(panel.el)
    return panel
  }

  function focusables(): HTMLElement[] {
    if (!panel || !open) return []
    return [...panel.root.querySelectorAll<HTMLElement>('button, a[href]')].filter((el) => !el.hasAttribute('disabled'))
  }

  function focusFirstInPanel(): boolean {
    const first = focusables()[0]
    if (!first) return false
    first.focus()
    return true
  }

  function anchorEl(): HTMLElement | null {
    if (!open) return null
    if (open.anchor === 'mini') return mini?.root.querySelector<HTMLElement>('[data-part="mini"]') ?? null
    return openKey ? rowEl(openKey) : null
  }

  function openPanel(state: PanelState, key: string | null): void {
    ensurePanel()
    open = state
    openKey = key
    draw()
    syncListening()
  }

  function toggleScope(key: string, anchor: 'section' | 'mini'): void {
    if (open && openKey === key && open.anchor === anchor && open.view === 'feed') {
      closePanel(true)
      return
    }
    const scope = scopeOf(key)
    if (!scope) return
    flushRead()
    openPanel({ anchor, view: 'feed', scope, status: 'loading', items: [], cursor: null, more: 'idle', read: 'idle' }, key)
    later(load(false))
  }

  async function load(more: boolean): Promise<void> {
    if (!open?.scope) return
    const mine = ++seq
    const scope = open.scope
    const req: Record<string, unknown> = { [scope.kind]: scope.id, limit: FEED_LIMIT }
    if (more && open.cursor) req.cursor = open.cursor
    if (more) open = { ...open, more: 'loading' }
    else open = { ...open, status: 'loading', items: [], cursor: null, more: 'idle' }
    draw()
    const res = (await ctx.send('feed.get', req as never)) as Envelope<FeedPage>
    if (dead || mine !== seq || !open?.scope || open.scope.id !== scope.id || open.scope.kind !== scope.kind) return
    if (res?.ok && res.data && Array.isArray(res.data.items)) {
      const items: FeedItem[] = more ? [...open.items, ...res.data.items] : res.data.items
      const seen = new Set<string>()
      const unique = items.filter((i) => {
        const id = i?.video?.id
        if (typeof id !== 'string' || seen.has(id)) return false
        seen.add(id)
        return true
      })
      const cursor = typeof res.data.next_cursor === 'string' && res.data.next_cursor ? res.data.next_cursor : null
      open = { ...open, status: 'ready', items: unique, cursor, more: 'idle' }
      if (conn !== 'connected' && conn !== 'unknown') later(refreshConn())
    } else {
      open = more ? { ...open, more: 'error' } : { ...open, status: 'error' }
      later(refreshConn())
    }
    draw()
  }

  function closePanel(restoreFocus: boolean): void {
    if (!open) return
    const target = restoreFocus ? anchorEl() : null
    flushRead()
    open = null
    openKey = null
    seq++
    draw()
    syncListening()
    target?.focus()
  }

  // ------------------------------------------------------------------ mark as read (5 s with Undo)

  function scopeBody(scope: Scope): ReadScope {
    return { kind: scope.kind, id: scope.id }
  }

  async function sendRead(scope: Scope): Promise<void> {
    const res = (await ctx.send('read.mark', scopeBody(scope))) as Envelope<unknown>
    if (dead) return
    const here = open?.scope && open.scope.kind === scope.kind && open.scope.id === scope.id
    if (!res?.ok) {
      if (here) {
        open = { ...open!, read: 'error' }
        draw()
      }
      return
    }
    if (here) {
      open = { ...open!, read: 'done', items: open!.items.map((i) => ({ ...i, is_new: false })) }
      draw()
    }
    const fresh = (await ctx.send('state.get', { refresh: true })) as Envelope<ExtState | null>
    if (!dead && fresh?.ok && fresh.data) applyState(fresh.data)
  }

  function flushRead(): void {
    if (!pendingRead) return
    const { scope, timer } = pendingRead
    pendingRead = null
    clearTimeout(timer)
    if (open?.read === 'pending') open = { ...open, read: 'sending' }
    later(sendRead(scope))
  }

  const panelOn = {
    close: guard(() => closePanel(true)),
    back: guard(() => {
      if (!open) return
      flushRead()
      seq++
      open = { ...open, view: 'tree', scope: null, status: 'ready', items: [], cursor: null, more: 'idle', read: 'idle' }
      openKey = null
      draw()
      panel?.root.querySelector<HTMLElement>('[data-pick]')?.focus()
    }),
    pick: guard((e: MouseEvent) => {
      const key = (e.currentTarget as Element | null)?.getAttribute('data-pick')
      if (!key) return
      const scope = scopeOf(key)
      if (!scope || !open) return
      flushRead()
      open = { ...open, view: 'feed', scope, status: 'loading', items: [], cursor: null, more: 'idle', read: 'idle' }
      openKey = key
      draw()
      panel?.root.querySelector<HTMLElement>('[data-part="heading"]')?.focus()
      later(load(false))
    }),
    // a write like any other: only after the person's own click or key (C18)
    mark: guard((e: Event) => {
      if (!trusted(e) || !open?.scope || open.read !== 'idle') return
      const scope = open.scope
      const timer = setTimeout(
        guard(() => {
          if (pendingRead?.timer !== timer) return
          flushRead()
        }),
        UNDO_MS
      )
      pendingRead = { scope, timer }
      open = { ...open, read: 'pending' }
      draw()
      panel?.root.querySelector<HTMLElement>('[data-part="undo-bar"] button')?.focus()
    }),
    undo: guard(() => {
      if (!pendingRead) return
      clearTimeout(pendingRead.timer)
      pendingRead = null
      if (open) open = { ...open, read: 'idle' }
      draw()
      panel?.root.querySelector<HTMLElement>('[data-part="mark"]')?.focus()
    }),
    retry: guard(() => later(load(false))),
    more: guard(() => later(load(true))),
    keydown: guard((e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        closePanel(true)
        return
      }
      if (e.key !== 'Tab') return
      const list = focusables()
      const at = list.indexOf(panel!.root.activeElement as HTMLElement)
      const back = anchorEl()
      if (!back) return
      if ((e.shiftKey && at <= 0) || (!e.shiftKey && at === list.length - 1)) {
        e.preventDefault()
        back.focus()
      }
    }),
    imgError: guard((e: Event) => {
      const img = e.currentTarget as HTMLImageElement | null
      if (img) img.style.visibility = 'hidden'
    })
  }

  // ------------------------------------------------------------------ document listeners (pane open or dock open)

  let listening = false
  const pathHasOurs = (e: Event): boolean => {
    const path = e.composedPath()
    return hosts().some((host) => path.includes(host.el))
  }
  const onPointerDown = guard((e: Event) => {
    if (pathHasOurs(e)) return
    if (open) {
      const anchor = anchorEl()
      closePanel(false)
      // click on something that does not take focus: focus goes back to the entry (without stealing from a page field)
      setTimeout(
        guard(() => {
          const active = doc.activeElement
          if (!active || active === doc.body || active === doc.documentElement) anchor?.focus({ preventScroll: true })
        }),
        0
      )
    }
    if (mode === 'right' && dockOpen) setDockOpen(false, { focus: false })
  })
  const onDocKey = guard((e: KeyboardEvent) => {
    if (e.key !== 'Escape' || pathHasOurs(e)) return
    if (open) closePanel(true)
    else if (mode === 'right' && dockOpen) setDockOpen(false, { focus: false })
  })
  const onResize = guard(() => draw())

  function listen(on: boolean): void {
    listening = on
    const fn = on ? 'addEventListener' : 'removeEventListener'
    doc[fn]('pointerdown', onPointerDown as EventListener, true)
    doc[fn]('mousedown', onPointerDown as EventListener, true)
    doc[fn]('keydown', onDocKey as EventListener, true)
    win[fn]('resize', onResize as EventListener)
  }

  /** The document listeners live only while something of ours floats over the page (pane or open dock). */
  function syncListening(): void {
    const want = Boolean(open) || (mode === 'right' && dockOpen)
    if (want !== listening) listen(want)
  }

  // ------------------------------------------------------------------ start and end

  function teardown(sendPending: boolean): void {
    if (dead) return
    if (sendPending && pendingRead) {
      const { scope, timer } = pendingRead
      clearTimeout(timer)
      pendingRead = null
      void Promise.resolve()
        .then(() => ctx.send('read.mark', scopeBody(scope)))
        .catch(() => undefined)
    }
    if (pendingRead) clearTimeout(pendingRead.timer)
    pendingRead = null
    dead = true
    actions?.stop()
    if (listening) {
      try {
        listen(false)
      } catch {
        /* nothing */
      }
    }
    for (const c of cleanups.splice(0)) {
      try {
        c()
      } catch {
        /* nothing */
      }
    }
    unmount()
  }

  const onNavigate = guard(() => {
    // the dock collapses on a video page (without changing what it remembers for other pages)
    if (mode === 'right' && dockOpen && isVideoPage(urlOf())) setDockOpen(false, { focus: false, persist: false })
    check()
    actions?.navigate()
  })

  // Guide not drawn yet = observing the whole document (the page changes all the time): at most one check
  // every 200 ms, the first one immediately. Once the guide is found, only the drawer is observed and the check is immediate.
  let lastBoot = 0
  let bootTimer: ReturnType<typeof setTimeout> | null = null
  const onMutate = guard(() => {
    if (!watcher?.booting()) return check()
    const t = Date.now()
    if (t - lastBoot >= 200) {
      lastBoot = t
      check()
    } else if (!bootTimer) {
      bootTimer = setTimeout(
        guard(() => {
          bootTimer = null
          lastBoot = Date.now()
          check()
        }),
        200 - (t - lastBoot)
      )
    }
  })
  cleanups.push(() => {
    if (bootTimer) clearTimeout(bootTimer)
  })
  const onStorage = guard((changes: Record<string, chrome.storage.StorageChange>, area: string) => {
    if (area !== 'local') return
    // the credential is never read: the change only triggers the `conn.status` question to the background
    if (STORAGE_KEYS.connection in changes) later(refreshConn())
    if (SIDEBAR_TREE_KEY in changes) {
      const list = (changes[SIDEBAR_TREE_KEY].newValue as { expanded?: unknown } | undefined)?.expanded
      if (Array.isArray(list)) {
        expanded.clear()
        for (const id of list) if (typeof id === 'string') expanded.add(id)
        draw()
      }
    }
    // block collapsed in another tab: every tab follows (the dock's open/closed is per tab, remembered for the next page)
    if (BAR_UI_KEY in changes) setCollapsed(normalizeBarUi(changes[BAR_UI_KEY].newValue).collapsed, false)
  })
  const onVisible = guard(() => {
    if (doc.visibilityState !== 'visible') return
    later(refreshConn())
    refreshPrefs()
    actions?.visible()
  })
  const onFocus = guard(() => refreshPrefs())
  const onPageHide = guard(() => flushRead())
  /** Keyboard shortcut: only from this extension's service worker (not another extension, not a content script). */
  const onMessage = (msg: unknown, sender: chrome.runtime.MessageSender | undefined): boolean => {
    if ((msg as { type?: unknown } | null)?.type !== BAR_TOGGLE_MESSAGE) return false
    if (!sender || sender.id !== chrome.runtime.id || sender.tab) return false
    guard(toggleBar)()
    return false
  }

  try {
    const got = await chrome.storage.local.get([SIDEBAR_TREE_KEY, BAR_UI_KEY])
    const saved = (got?.[SIDEBAR_TREE_KEY] as { expanded?: unknown } | undefined)?.expanded
    if (Array.isArray(saved)) for (const id of saved) if (typeof id === 'string') expanded.add(id)
    ui = normalizeBarUi(got?.[BAR_UI_KEY])
  } catch {
    /* no stored state: everything closed, the block open */
  }

  actions = createLibraryUi({
    send: ctx.send,
    trusted,
    t: tr,
    lang: getLanguage,
    url: urlOf,
    doc,
    conn: () => conn,
    folders: () => raw.folders,
    root: barRoot,
    draw: () => draw(),
    guard,
    later,
    closePanel: () => {
      if (open) closePanel(false)
    },
    refreshConn: () => later(refreshConn()),
    noticeMs: opts.noticeMs,
    cardRetryMs: opts.cardRetryMs
  })

  try {
    cleanups.push(ctx.onState(guard((s: ExtState | null) => applyState(s))))
    cleanups.push(onLanguageChange(guard(() => draw())))
    doc.addEventListener('yt-navigate-finish', onNavigate)
    cleanups.push(() => doc.removeEventListener('yt-navigate-finish', onNavigate))
    doc.addEventListener('visibilitychange', onVisible)
    cleanups.push(() => doc.removeEventListener('visibilitychange', onVisible))
    win.addEventListener('focus', onFocus)
    cleanups.push(() => win.removeEventListener('focus', onFocus))
    win.addEventListener('pagehide', onPageHide)
    cleanups.push(() => win.removeEventListener('pagehide', onPageHide))
    chrome.storage.onChanged.addListener(onStorage)
    cleanups.push(() => chrome.storage.onChanged.removeListener(onStorage))
    chrome.runtime.onMessage.addListener(onMessage)
    cleanups.push(() => chrome.runtime.onMessage.removeListener(onMessage))
    setMode(prefs.bar_position)
    actions.navigate()
    later(refreshConn())
  } catch (e) {
    die(e)
  }

  return {
    stop() {
      teardown(true)
    }
  }
}
