// Manage table scroll scope (plan A11): the table scrolls itself. Mounted inside a fake app shell that scrolls and
// overflows, nothing above the table is measured, read or scrolled, and no listener goes on the document or the
// window. The row window stays right with 900 channels when the table's own scroller moves.
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Channel, ChannelRow } from '../../../shared/api-types'
import { PLUGIN_ID } from '../../../shared/ids'
import { setPluginContext } from '../../lib/ctx'
import { registerLocales } from '../../test/locales'
import { createMockCtx } from '../../test/sdk-mock'
import { type Column, ROW_H } from './model'
import { ManageTable, type ManageTableProps } from './Table'

const NOW_S = Math.floor(Date.now() / 1000)
const cid = (n: number) => `UC${String(n).padStart(22, 'x')}`

function channel(n: number): Channel {
  return {
    id: cid(n),
    title: `Channel ${String(n).padStart(4, '0')}`,
    relation: 'subscribed',
    source: 'extension',
    added_at: NOW_S - 400 * 86400,
    handle: `@ch${n}`,
    thumb: null,
    url: null,
    folder_id: null,
    favorite: false,
    muted: false,
    unsubscribed_at: null,
    last_video_at: NOW_S - 86400,
    videos_per_week: 1,
    shorts_ratio: 0.2,
    ai_note: null,
    tag_ids: []
  }
}

const rowsOf = (n: number): ChannelRow[] => Array.from({ length: n }, (_, i) => ({ channel: channel(i + 1), new_count: 0, watched_90d: 1 }))

const COLUMNS: readonly Column[] = ['select', 'name', 'folder', 'tags', 'last']

function props(rows: ChannelRow[]): ManageTableProps {
  const noop = () => undefined
  return {
    rows,
    columns: COLUMNS,
    sort: { key: 'name', dir: 'asc' },
    onSort: noop,
    selected: new Set(),
    onExtend: noop,
    onSelectAll: noop,
    onClearSelection: noop,
    allSelected: false,
    someSelected: false,
    folders: new Map(),
    folderOptions: [],
    tags: new Map(),
    tagOptions: [],
    errors: {},
    editing: null,
    nowS: NOW_S,
    onToggle: noop,
    onFavorite: noop,
    onEdit: noop,
    onSetFolder: noop,
    onCreateFolder: noop,
    onSetTags: noop,
    onCreateTag: noop,
    onDragStart: noop
  }
}

/** Every read or write the plugin makes on the fake shell's nodes. */
let touched: string[]
let shell: HTMLElement
let pane: HTMLElement
let root: Root | null

/** A node of the app: it scrolls, it overflows, and it records every access to its scroll geometry. */
function appNode(name: string): HTMLElement {
  const el = document.createElement('div')
  el.setAttribute('data-app', name)
  el.style.overflowY = 'auto'
  let top = 0
  const record = (what: string) => touched.push(`${name}.${what}`)
  Object.defineProperty(el, 'scrollTop', {
    configurable: true,
    get: () => (record('scrollTop get'), top),
    set: (v: number) => {
      record('scrollTop set')
      top = v
    }
  })
  for (const [prop, value] of [
    ['scrollHeight', 50_000],
    ['clientHeight', 600]
  ] as const)
    Object.defineProperty(el, prop, { configurable: true, get: () => (record(prop), value) })
  el.getBoundingClientRect = () => (record('getBoundingClientRect'), new DOMRect(0, 0, 800, 600))
  el.scrollTo = () => record('scrollTo')
  return el
}

beforeEach(() => {
  const handle = createMockCtx(PLUGIN_ID)
  setPluginContext(handle.ctx)
  registerLocales(handle.ctx)
  touched = []
  shell = appNode('shell')
  pane = appNode('pane')
  shell.appendChild(pane)
  document.body.appendChild(shell)
  root = null
})

afterEach(() => {
  if (root) act(() => root!.unmount())
  shell.remove()
  vi.restoreAllMocks()
})

/** The plugin's own page body inside the app's pane (it does not overflow), with a React root (the host's part). */
function pageBodyInShell(): HTMLElement {
  const pageBody = document.createElement('div')
  pageBody.setAttribute('data-part', 'page-body')
  pane.appendChild(pageBody)
  root = createRoot(pageBody)
  return pageBody
}

/** The table inside the plugin's page body. */
function mountInShell(rows: ChannelRow[], pageBody = pageBodyInShell()): HTMLElement {
  act(() => root!.render(<ManageTable {...props(rows)} />))
  return pageBody.querySelector<HTMLElement>('[data-part="manage-table"]')!
}

function key(el: HTMLElement, k: string): void {
  act(() => {
    el.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }))
  })
}

const frame = () => act(() => new Promise<void>((r) => setTimeout(r, 40)))

const rowIndexes = (grid: HTMLElement) => [...grid.querySelectorAll('[data-part="manage-row"]')].map((r) => Number(r.getAttribute('aria-rowindex')))

describe('ManageTable scroll scope (A11)', () => {
  it('does_not_touch_ancestors', async () => {
    // the React root is the host's (React DOM listens on its document when a root is created): spies start after it
    const pageBody = pageBodyInShell()
    const docListen = vi.spyOn(document, 'addEventListener')
    const winListen = vi.spyOn(window, 'addEventListener')
    const computed = vi.spyOn(window, 'getComputedStyle')
    const grid = mountInShell(rowsOf(900), pageBody)
    grid.focus()
    key(grid, 'ArrowDown')
    key(grid, 'End')
    key(grid, 'Home')
    act(() => {
      grid.dispatchEvent(new Event('scroll'))
      pane.dispatchEvent(new Event('scroll', { bubbles: true }))
    })
    await frame()
    const shellNodes = new Set<unknown>([shell, pane, document.body, document.documentElement])
    const name = (el: Element) => el.getAttribute('data-app') ?? el.nodeName
    expect(computed.mock.calls.filter(([el]) => shellNodes.has(el)).map(([el]) => `getComputedStyle(${name(el)})`)).toEqual([])
    expect(touched).toEqual([])
    expect(docListen.mock.calls.map(([type]) => type)).toEqual([])
    expect(winListen.mock.calls.map(([type]) => type)).toEqual([])
  })

  it('900 channels: the window follows the table own scroller; End and Home scroll it', async () => {
    const grid = mountInShell(rowsOf(900))
    expect(grid.getAttribute('aria-rowcount')).toBe('901')
    const body = grid.querySelector<HTMLElement>('[data-part="manage-row"]')!.parentElement!
    // jsdom has no layout: the table's own scroller is 600 px tall, its body starts under the 32 px header
    let top = 0
    Object.defineProperty(grid, 'scrollTop', { configurable: true, get: () => top, set: (v: number) => (top = v) })
    Object.defineProperty(grid, 'clientHeight', { configurable: true, get: () => 600 })
    Object.defineProperty(grid, 'scrollHeight', { configurable: true, get: () => 32 + 900 * ROW_H })
    grid.getBoundingClientRect = () => new DOMRect(0, 100, 800, 600)
    body.getBoundingClientRect = () => new DOMRect(0, 100 + 32 - top, 800, 900 * ROW_H)

    top = 32 + ROW_H * 450
    act(() => {
      grid.dispatchEvent(new Event('scroll'))
    })
    await frame()
    const first = rowIndexes(grid)[0]
    expect(first).toBeGreaterThanOrEqual(450 - 10 + 2)
    expect(first).toBeLessThanOrEqual(450 + 2)
    expect(rowIndexes(grid).length).toBeLessThan(60)
    expect(grid.querySelector<HTMLElement>('[data-part="manage-spacer-top"]')?.style.height).toBe(`${(first - 2) * ROW_H}px`)

    grid.focus()
    key(grid, 'End')
    await frame()
    expect(top).toBe(32 + 900 * ROW_H - 600)
    expect(rowIndexes(grid).at(-1)).toBe(901)
    expect(grid.querySelector('[data-active="true"]')?.getAttribute('aria-rowindex')).toBe('901')

    key(grid, 'Home')
    await frame()
    expect(top).toBe(0)
    expect(rowIndexes(grid)[0]).toBe(2)
  })
})
