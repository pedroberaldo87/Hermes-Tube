// ⭐ folders: favorite folders come first among their siblings (the order the person set stays inside each group), the
// panel and Manage star and unstar a folder with the same gesture and icon as a channel (optimistic, with Undo), and
// the panel's "Only favorites" button keeps the ⭐ folders (with everything in them) and the ⭐ channels, remembered
// locally like the panel's other preferences.
import { act } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Channel, ChannelRow, Folder, StatusResponse } from '../../shared/api-types'
import { PLUGIN_ID } from '../../shared/ids'
import { setPluginContext } from '../lib/ctx'
import { registerLocales } from './locales'
import enManage from '../locales/en/manage.json'
import enPanes from '../locales/en/panes.json'
import ptManage from '../locales/pt-BR/manage.json'
import { ManageView } from '../pages/manage'
import { folderTree } from '../pages/manage/model'
import { SubscriptionsPane } from '../panes'
import { buildTree, favoritesOnly } from '../panes/model'
import { PANE_KEYS } from '../panes/prefs'
import { $, $$, type FakeRest, buttonBy, installFakeRest, textOf } from './fake-rest'
import { click, flush, render } from './render'
import { createMockCtx, sdkMock } from './sdk-mock'

vi.mock('@hermes/plugin-sdk', async (importOriginal) => {
  const mod = await importOriginal<Record<string, unknown>>()
  const { createElement } = await import('react')
  type AnyProps = Record<string, unknown>
  const SearchField = ({ onChange, value, inputRef, onClear: _c, variant: _v, ...rest }: AnyProps) =>
    createElement('input', {
      'data-slot': 'search-field',
      ref: inputRef,
      value,
      onChange: (e: { target: { value: string } }) => (onChange as (v: string) => void)?.(e.target.value),
      ...rest
    })
  return { ...mod, SearchField }
})

const P = (key: string, vars?: Record<string, string | number>) => textOf(enPanes, key, vars)
const M = (key: string, vars?: Record<string, string | number>) => textOf(enManage, key, vars)

const NOW_S = Math.floor(Date.now() / 1000)

function folder(id: string, name: string, parent: string | null, sort: number, favorite?: boolean): Folder {
  return { id, name, parent_id: parent, color: null, sort, ...(favorite === undefined ? {} : { favorite }) }
}

function channel(id: string, title: string, folderId: string | null, over: Partial<Channel> = {}): Channel {
  return {
    id,
    title,
    relation: 'subscribed',
    source: 'extension',
    added_at: NOW_S - 86400,
    handle: null,
    thumb: null,
    url: null,
    folder_id: folderId,
    favorite: false,
    muted: false,
    unsubscribed_at: null,
    last_video_at: NOW_S,
    videos_per_week: 1,
    shorts_ratio: 0,
    ai_note: null,
    tag_ids: [],
    ...over
  }
}

const A = 'UCaaaaaaaaaaaaaaaaaaaaaa'
const B = 'UCbbbbbbbbbbbbbbbbbbbbbb'
const C = 'UCcccccccccccccccccccccc'
const D = 'UCdddddddddddddddddddddd'

function status(): StatusResponse {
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
    rss_fallback_channels: 0
  }
}

// ------------------------------------------------------------------ pure order and filter

describe('order: ⭐ folders first among siblings, the set order kept inside each group', () => {
  const FOLDERS = [
    folder('f1', 'Alpha', null, 0),
    folder('f2', 'Beta', null, 1, true),
    folder('f3', 'Gamma', null, 2),
    folder('f4', 'Delta', null, 3, true),
    folder('k1', 'Kid one', 'f1', 0),
    folder('k2', 'Kid two', 'f1', 1, true)
  ]

  it('panel tree', () => {
    const tree = buildTree(FOLDERS, [])
    expect(tree.roots.map((n) => n.folder.id)).toEqual(['f2', 'f4', 'f1', 'f3'])
    expect(tree.roots[2].children.map((n) => n.folder.id)).toEqual(['k2', 'k1'])
  })

  it('Manage folder list', () => {
    expect(folderTree(FOLDERS).map((x) => x.folder.id)).toEqual(['f2', 'f4', 'f1', 'k2', 'k1', 'f3'])
  })

  it('a folder without the field (older plugin) is not a favorite', () => {
    const tree = buildTree([folder('x', 'X', null, 1), folder('y', 'Y', null, 0)], [])
    expect(tree.roots.map((n) => n.folder.id)).toEqual(['y', 'x'])
  })
})

describe('favoritesOnly', () => {
  it('keeps ⭐ folders with everything in them, and the path to ⭐ channels elsewhere', () => {
    const folders = [folder('fav', 'Fav', null, 0, true), folder('sub', 'Sub', 'fav', 0), folder('plain', 'Plain', null, 1), folder('deep', 'Deep', 'plain', 0)]
    const channels = [
      channel(A, 'In fav', 'fav'),
      channel(B, 'In sub', 'sub'),
      channel(C, 'Starred deep', 'deep', { favorite: true }),
      channel(D, 'Plain one', 'plain'),
      channel('UCeeeeeeeeeeeeeeeeeeeeee', 'Starred unfiled', null, { favorite: true }),
      channel('UCffffffffffffffffffffff', 'Unfiled', null)
    ]
    const out = favoritesOnly(buildTree(folders, channels))
    expect(out.tree.roots.map((n) => n.folder.id)).toEqual(['fav', 'plain'])
    const fav = out.tree.roots[0]
    expect(fav.channels.map((c) => c.id)).toEqual([A])
    expect(fav.children.map((n) => n.folder.id)).toEqual(['sub'])
    expect(fav.children[0].channels.map((c) => c.id)).toEqual([B])
    const plain = out.tree.roots[1]
    expect(plain.channels).toEqual([])
    expect(plain.children.map((n) => n.folder.id)).toEqual(['deep'])
    expect(plain.children[0].channels.map((c) => c.id)).toEqual([C])
    expect(out.tree.unfiled.map((c) => c.title)).toEqual(['Starred unfiled'])
    expect(out.matches).toBeGreaterThan(0)
  })

  it('nothing starred → no matches', () => {
    const out = favoritesOnly(buildTree([folder('f', 'F', null, 0)], [channel(A, 'A', 'f')]))
    expect(out.matches).toBe(0)
    expect(out.tree.roots).toEqual([])
  })
})

// ------------------------------------------------------------------ fake world

let world: { folders: Folder[]; channels: Channel[] }
let rest: FakeRest
let storage: Map<string, unknown>

function rows(): ChannelRow[] {
  return world.channels.map((c) => ({ channel: { ...c }, new_count: 0, watched_90d: null }))
}

beforeEach(() => {
  world = {
    folders: [folder('f_tech', 'Tech', null, 0), folder('f_food', 'Food', null, 1), folder('f_music', 'Music', null, 2)],
    channels: [channel(A, 'Alpha', 'f_tech'), channel(B, 'Bravo', 'f_food', { favorite: true }), channel(C, 'Charlie', 'f_music'), channel(D, 'Delta', null)]
  }
  rest = installFakeRest({
    'GET /folders': () => ({ items: world.folders.map((f) => ({ ...f })) }),
    'GET /channels': () => ({ items: rows(), total: world.channels.length }),
    'GET /state': () => ({ counts: { total: 0, by_tab: {}, by_folder: {}, by_channel: {} }, videos: {} }),
    'GET /status': () => status(),
    'GET /tabs': () => ({ items: [] }),
    'GET /tags': () => ({ items: [] }),
    'GET /devices': () => ({ items: [] }),
    'GET /demo': () => ({ loaded: false }),
    'GET /changes': () => ({ items: [] }),
    'PATCH /folders/{id}': (req) => {
      const f = world.folders.find((x) => x.id === req.params.id)!
      Object.assign(f, req.body as Partial<Folder>)
      return { ...f }
    }
  })
  const h = createMockCtx(PLUGIN_ID)
  storage = h.storage
  setPluginContext(h.ctx)
  registerLocales(h.ctx)
})

const rootOrder = (root: ParentNode) =>
  $$(root, '[data-part="pane-tree"] [role="treeitem"][aria-level="1"]').map((li) => li.getAttribute('data-id'))

function openMenu(root: ParentNode, id: string) {
  const row = $(root, `[role="treeitem"][data-id="${id}"] > [data-part="tree-row"]`)
  if (!row) throw new Error(`no row ${id}`)
  act(() => {
    row.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 5, clientY: 5 }))
  })
}

const menuItem = (root: ParentNode, label: string) => $$(root, '[role="menuitem"]').find((m) => (m.textContent ?? '').trim() === label) ?? null
const lastNote = () => sdkMock.notifications[sdkMock.notifications.length - 1]

// ------------------------------------------------------------------ panel

describe('panel: ⭐ on a folder', () => {
  it('the menu stars a folder (optimistic, first among siblings, star on the row) and Undo unstars it', async () => {
    const view = render(<SubscriptionsPane />)
    await flush(12)
    expect(rootOrder(view.container).filter((x) => x?.startsWith('folder:'))).toEqual(['folder:f_tech', 'folder:f_food', 'folder:f_music'])

    openMenu(view.container, 'folder:f_music')
    click(menuItem(view.container, P('menu.favorite')))
    // optimistic: before the server answers, Music already leads and shows the star
    expect(rootOrder(view.container).filter((x) => x?.startsWith('folder:'))[0]).toBe('folder:f_music')
    expect($(view.container, '[data-id="folder:f_music"] > [data-part="tree-row"] [data-icon="star-full"]')).not.toBeNull()
    await flush(12)
    expect(rest.callsTo('PATCH', '/folders/f_music').map((c) => c.body)).toEqual([{ favorite: true }])
    expect(lastNote().message).toBe(P('toast.favorite_on', { name: 'Music' }))

    // the menu now offers the way back
    openMenu(view.container, 'folder:f_music')
    expect(menuItem(view.container, P('menu.unfavorite'))).not.toBeNull()

    act(() => lastNote().action.onClick())
    await flush(12)
    expect(rest.callsTo('PATCH', '/folders/f_music').map((c) => c.body)).toEqual([{ favorite: true }, { favorite: false }])
    expect(rootOrder(view.container).filter((x) => x?.startsWith('folder:'))).toEqual(['folder:f_tech', 'folder:f_food', 'folder:f_music'])
  })

  it('a failed write puts the folder back and says why', async () => {
    rest.routes['PATCH /folders/{id}'] = () => {
      throw { code: 'busy', message: 'busy' }
    }
    const view = render(<SubscriptionsPane />)
    await flush(12)
    openMenu(view.container, 'folder:f_food')
    click(menuItem(view.container, P('menu.favorite')))
    await flush(12)
    expect(rootOrder(view.container).filter((x) => x?.startsWith('folder:'))).toEqual(['folder:f_tech', 'folder:f_food', 'folder:f_music'])
    expect(lastNote().kind).toBe('error')
  })
})

describe('panel: "Only favorites"', () => {
  it('filters to the ⭐ folders and ⭐ channels, is a pressed toggle and is remembered locally', async () => {
    world.folders[0].favorite = true // Tech
    const view = render(<SubscriptionsPane />)
    await flush(12)
    const toggle = buttonBy(view.container, P('filter.only_favorites'))
    expect(toggle).not.toBeNull()
    expect(toggle?.getAttribute('aria-pressed')).toBe('false')
    click(toggle)
    await flush()
    expect(buttonBy(view.container, P('filter.only_favorites'))?.getAttribute('aria-pressed')).toBe('true')
    expect(storage.get(PANE_KEYS.onlyFavorites)).toBe(true)
    const ids = $$(view.container, '[data-part="pane-tree"] [role="treeitem"]').map((li) => li.getAttribute('data-id'))
    expect(ids).toContain('folder:f_tech')
    expect(ids).toContain('folder:f_food') // the path to ⭐ Bravo
    expect(ids).not.toContain('folder:f_music')
    expect(ids).not.toContain('channel:' + C)
    expect(ids).not.toContain('channel:' + D)

    // remembered: a new panel starts filtered
    view.unmount()
    const again = render(<SubscriptionsPane />)
    await flush(12)
    expect(buttonBy(again.container, P('filter.only_favorites'))?.getAttribute('aria-pressed')).toBe('true')
    expect($(again.container, '[data-id="folder:f_music"]')).toBeNull()
  })

  it('with nothing starred: an empty state with the way back', async () => {
    world.channels = world.channels.map((c) => ({ ...c, favorite: false }))
    storage.set(PANE_KEYS.onlyFavorites, true)
    const view = render(<SubscriptionsPane />)
    await flush(12)
    expect(view.text()).toContain(P('favorites_empty.title'))
    click(buttonBy(view.container, P('favorites_empty.action')))
    await flush()
    expect($(view.container, '[data-id="folder:f_music"]')).not.toBeNull()
    expect(storage.get(PANE_KEYS.onlyFavorites)).toBe(false)
  })
})

// ------------------------------------------------------------------ Manage

describe('Manage: ⭐ on a folder in the folder list', () => {
  it('the star button stars the folder, moves it first and offers Undo', async () => {
    const view = render(<ManageView />)
    await flush(15)
    const railOrder = () => $$(view.container, '[data-part="rail-item"]').map((el) => el.getAttribute('data-folder'))
    expect(railOrder()).toEqual(['all', 'f_tech', 'f_food', 'f_music', 'none'])
    const star = $(view.container, '[data-part="rail-item"][data-folder="f_music"] [data-part="rail-fav"]')
    expect(star?.getAttribute('aria-pressed')).toBe('false')
    expect(star?.getAttribute('aria-label')).toBe(M('rail.favorite', { name: 'Music' }))
    expect(star?.querySelector('[data-icon="star-empty"]')).not.toBeNull()
    click(star)
    expect(railOrder()).toEqual(['all', 'f_music', 'f_tech', 'f_food', 'none'])
    await flush(15)
    expect(rest.callsTo('PATCH', '/folders/f_music').map((c) => c.body)).toEqual([{ favorite: true }])
    const fav = $(view.container, '[data-part="rail-item"][data-folder="f_music"] [data-part="rail-fav"]')
    expect(fav?.getAttribute('aria-pressed')).toBe('true')
    // a fixed name, the state only in aria-pressed (like the channel star): never "Remove … , pressed"
    expect(fav?.getAttribute('aria-label')).toBe(M('rail.favorite', { name: 'Music' }))
    expect(fav?.querySelector('[data-icon="star-full"]')).not.toBeNull()
    expect(lastNote().message).toBe(M('toast.folder_favorite_on', { name: 'Music' }))
    act(() => lastNote().action.onClick())
    await flush(15)
    expect(rest.callsTo('PATCH', '/folders/f_music').map((c) => c.body)).toEqual([{ favorite: true }, { favorite: false }])
    expect(railOrder()).toEqual(['all', 'f_tech', 'f_food', 'f_music', 'none'])
  })

  it('the star has the same fixed name as the channel star, in both languages (no add/remove wording)', () => {
    for (const bundle of [enManage, ptManage]) {
      const label = textOf(bundle, 'rail.favorite', { name: 'Music' })
      expect(label).toContain('Music')
      expect(label).not.toMatch(/\b(add|remove)\b|adicionar|tirar/i)
      expect(textOf(bundle, 'rail.favorite', { name: 'X' }).startsWith(textOf(bundle, 'favorite'))).toBe(true)
    }
    expect(() => textOf(enManage, 'rail.unfavorite')).toThrow()
  })

  it('a write that worked keeps the star even when the folder list read after it fails', async () => {
    const view = render(<ManageView />)
    await flush(15)
    rest.routes['GET /folders'] = () => {
      throw { code: 'busy', message: 'locked' }
    }
    click($(view.container, '[data-part="rail-item"][data-folder="f_music"] [data-part="rail-fav"]'))
    await flush(15)
    expect(world.folders.find((f) => f.id === 'f_music')?.favorite).toBe(true)
    const fav = $(view.container, '[data-part="rail-item"][data-folder="f_music"] [data-part="rail-fav"]')
    expect(fav?.getAttribute('aria-pressed')).toBe('true')
    expect($$(view.container, '[data-part="rail-item"]').map((el) => el.getAttribute('data-folder'))).toEqual(['all', 'f_music', 'f_tech', 'f_food', 'none'])
  })

  it('the panel too: a folder star that was saved stays when the read after it fails', async () => {
    const view = render(<SubscriptionsPane />)
    await flush(12)
    rest.routes['GET /folders'] = () => {
      throw { code: 'busy', message: 'locked' }
    }
    openMenu(view.container, 'folder:f_music')
    click(menuItem(view.container, P('menu.favorite')))
    await flush(15)
    expect(world.folders.find((f) => f.id === 'f_music')?.favorite).toBe(true)
    expect(rootOrder(view.container).filter((x) => x?.startsWith('folder:'))[0]).toBe('folder:f_music')
    expect($(view.container, '[data-id="folder:f_music"] > [data-part="tree-row"] [data-icon="star-full"]')).not.toBeNull()
  })
})
