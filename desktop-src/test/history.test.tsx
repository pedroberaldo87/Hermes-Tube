// The history screen (dialog `history`, opened from Manage): GET /changes newest first, one readable line per change,
// who did it (you, Hermes, the browser, a routine) and when, "Undo" where the backend allows it
// (POST /changes/{id}/undo), a group of entries shown as one row, older pages through `before_id`, and the loading,
// empty and error states.
import { type ComponentType, act } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { ChangeRecord, Folder } from '../../shared/api-types'
import { DIALOG_IDS, PLUGIN_ID } from '../../shared/ids'
import { HistoryDialog } from '../dialogs/history'
import { HISTORY_PAGE, canUndo, groupChanges } from '../dialogs/history/model'
import { setPluginContext } from '../lib/ctx'
import { $dialogStack } from '../lib/dialogs'
import { registerLocales } from './locales'
import enHistory from '../locales/en/history.json'
import enManage from '../locales/en/manage.json'
import ptHistory from '../locales/pt-BR/history.json'
import { DIALOGS } from '../main'
import { ManageView } from '../pages/manage'
import { scenarios } from '../dialogs/history/preview.scenarios'
import { ScenarioView } from '../preview/ScenarioView'
import { installScenario } from '../preview/scenario'
import { $, $$, type FakeRest, buttonBy, deferred, installFakeRest, leafKeys, textOf } from './fake-rest'
import { click, flush, render } from './render'
import { MockQueryClient, createMockCtx, queryClient, sdkMock } from './sdk-mock'

vi.mock('@hermes/plugin-sdk', async (importOriginal) => {
  const mod = await importOriginal<Record<string, unknown>>()
  const { createElement } = await import('react')
  type AnyProps = Record<string, unknown>
  // menu items as plain buttons-in-a-list (the real one is a Radix menu)
  const DropdownMenuItem = ({ children, onSelect, ...rest }: AnyProps) =>
    createElement('div', { role: 'menuitem', tabIndex: 0, onClick: onSelect, ...rest }, children as never)
  return { ...mod, DropdownMenuItem }
})

const H = (key: string, vars?: Record<string, string | number>) => textOf(enHistory, key, vars)
const M = (key: string, vars?: Record<string, string | number>) => textOf(enManage, key, vars)

const NOW_S = Math.floor(Date.now() / 1000)

function rec(id: number, over: Partial<ChangeRecord> = {}): ChangeRecord {
  return { id, ts: NOW_S - 60 * id, actor: 'user', action: 'folder_create', payload: { label: `Folder ${id}` }, undo: { folder_id: `f${id}` }, group_id: null, undone_at: null, ...over }
}

const FOLDERS: Folder[] = [{ id: 'f_music', name: 'Music', parent_id: null, color: null, sort: 0 }]

let changes: ChangeRecord[]
let rest: FakeRest

beforeEach(() => {
  changes = [
    rec(10, { actor: 'extension', action: 'channel_move', payload: { count: 1, folder_id: 'f_music' }, undo: { before: {} } }),
    rec(9, { actor: 'hermes', action: 'organize_accept', payload: { label: 'Organize', count: 4, folders: ['Music'] }, group_id: 'g1' }),
    rec(8, { actor: 'hermes', action: 'channel_move', payload: { count: 4, folder_id: 'f_music' }, group_id: 'g1' }),
    rec(7, { actor: 'routine', action: 'mark_read', payload: { scope: 'all', count: 12 } }),
    rec(6, { actor: 'user', action: 'data_import', payload: { label: 'import', kind: 'json', channels: 3 }, undo: {} }),
    rec(5, { actor: 'user', action: 'folder_create', payload: { label: 'Cooking' }, undone_at: NOW_S - 10 })
  ]
  rest = installFakeRest({
    'GET /changes': (req) => {
      const limit = Number(req.query.limit ?? 50)
      const before = req.query.before_id ? Number(req.query.before_id) : Infinity
      return { items: changes.filter((c) => c.id < before).slice(0, limit) }
    },
    'GET /folders': () => ({ items: FOLDERS }),
    'POST /changes/{id}/undo': (req) => {
      const id = Number(req.params.id)
      const target = changes.find((c) => c.id === id)!
      const group = target.group_id ? changes.filter((c) => c.group_id === target.group_id) : [target]
      for (const c of group) c.undone_at = NOW_S
      return { undone: group }
    }
  })
  const h = createMockCtx(PLUGIN_ID)
  setPluginContext(h.ctx)
  registerLocales(h.ctx)
})

const rows = (root: ParentNode) => $$(root, '[data-part="history-row"]')
const row = (root: ParentNode, id: number) => $(root, `[data-part="history-row"][data-id="${id}"]`)

// ------------------------------------------------------------------ model

describe('model', () => {
  it('a group of consecutive entries becomes one row (newest id, every id, entry count)', () => {
    const out = groupChanges(changes)
    expect(out.map((r) => r.id)).toEqual([10, 9, 7, 6, 5])
    expect(out[1].ids).toEqual([9, 8])
    expect(out[1].size).toBe(2)
  })

  it('Undo only where the backend can: not on an import, not twice', () => {
    const out = groupChanges(changes)
    expect(out.map((r) => canUndo(r))).toEqual([true, true, true, false, false])
  })

  it('a Cleanup approval keeps its Undo: it takes the approved items out of the queue', () => {
    const rows = groupChanges([
      rec(31, { action: 'cleanup_approve', payload: { label: 'cleanup', count: 2 }, undo: { queue_ids: ['q1', 'q2'] } }),
      rec(30, { action: 'cleanup_resubscribe', payload: { label: 'cleanup', count: 1 }, undo: { queue_ids: ['q3'] } })
    ])
    expect(rows.map((r) => canUndo(r))).toEqual([true, true])
  })
})

// ------------------------------------------------------------------ the browser's video writes

describe("the bar's Watch later and Add to playlist", () => {
  const browserVideoChanges = (): ChangeRecord[] => [
    rec(41, {
      actor: 'extension',
      action: 'playlist_add',
      payload: { label: 'Physics', playlist_id: 'pl_1', count: 1, video_ids: ['dQw4w9WgXcQ'], device_id: 'dev_1' },
      undo: { playlist_id: 'pl_1', video_ids: ['dQw4w9WgXcQ'], added_at: NOW_S - 100 }
    }),
    rec(40, {
      actor: 'extension',
      action: 'video_state',
      payload: { label: '1 video: later', count: 1, state: 'later', device_id: 'dev_1' },
      undo: { before: { dQw4w9WgXcQ: null } }
    })
  ]

  it('read as the browser, with what they did, and Undo offered', async () => {
    changes = browserVideoChanges()
    const view = render(<HistoryDialog onClose={() => undefined} />)
    await flush(12)
    expect(row(view.container, 41)?.textContent).toContain(H('line.playlist_add_one', { count: 1, label: 'Physics' }))
    expect(row(view.container, 40)?.textContent).toContain(H('line.video_state_one', { count: 1 }))
    for (const id of [41, 40]) {
      expect(row(view.container, id)?.textContent).toContain(H('actor.extension'))
      expect(row(view.container, id)?.querySelector('[data-part="history-undo"]')).not.toBeNull()
    }
    expect(groupChanges(changes).map((r) => canUndo(r))).toEqual([true, true])
  })

  it('the Undo of a playlist add goes to the same route as every other change', async () => {
    changes = browserVideoChanges()
    const view = render(<HistoryDialog onClose={() => undefined} />)
    await flush(12)
    click(row(view.container, 41)?.querySelector('[data-part="history-undo"]') ?? null)
    await flush(12)
    expect(rest.callsTo('POST', '/changes/41/undo')).toHaveLength(1)
    expect(row(view.container, 41)?.textContent).toContain(H('undone'))
  })

  it('the playlist line exists in both languages, singular and plural', () => {
    for (const key of ['playlist_add_one', 'playlist_add_other']) {
      expect((enHistory.line as Record<string, string>)[key]).toContain('{label}')
      expect((ptHistory.line as Record<string, string>)[key]).toContain('{label}')
    }
  })
})

// ------------------------------------------------------------------ screen

describe('history screen', () => {
  it('lists who, when and what, in readable lines; Undo where allowed; "Undone" where already undone', async () => {
    const view = render(<HistoryDialog onClose={() => undefined} />)
    await flush(12)
    expect(rows(view.container).map((r) => r.getAttribute('data-id'))).toEqual(['10', '9', '7', '6', '5'])
    expect(row(view.container, 10)?.textContent).toContain(H('line.channel_move_one', { count: 1, folder: 'Music' }))
    expect(row(view.container, 10)?.textContent).toContain(H('actor.extension'))
    expect(row(view.container, 9)?.textContent).toContain(H('actor.hermes'))
    expect(row(view.container, 7)?.textContent).toContain(H('actor.routine'))
    expect(row(view.container, 7)?.textContent).toContain(H('line.mark_read_all'))
    expect(row(view.container, 6)?.textContent).toContain(H('actor.user'))
    expect(row(view.container, 5)?.textContent).toContain(H('line.folder_create', { label: 'Cooking' }))
    expect(row(view.container, 5)?.textContent).toContain(H('undone'))
    const undoIn = (id: number) => row(view.container, id)?.querySelector('[data-part="history-undo"]') ?? null
    expect(undoIn(10)).not.toBeNull()
    expect(undoIn(9)).not.toBeNull()
    expect(undoIn(6)).toBeNull()
    expect(undoIn(5)).toBeNull()
  })

  it('Undo calls the route, shows the row as undone and tells the other screens', async () => {
    const view = render(<HistoryDialog onClose={() => undefined} />)
    await flush(12)
    const invalidated: string[] = []
    const spy = vi.spyOn(queryClient, 'invalidateQueries').mockImplementation(function (this: typeof queryClient, filters = {}) {
      invalidated.push(String((filters.queryKey ?? [])[2] ?? '*'))
      return MockQueryClient.prototype.invalidateQueries.call(this, filters)
    })
    click(row(view.container, 9)?.querySelector('[data-part="history-undo"]') ?? null)
    await flush(12)
    spy.mockRestore()
    expect(rest.callsTo('POST', '/changes/9/undo')).toHaveLength(1)
    expect(row(view.container, 9)?.textContent).toContain(H('undone'))
    expect(sdkMock.notifications.some((n) => n.kind === 'success')).toBe(true)
    // the other screens: the library, its counters and the feed are read again
    for (const route of ['GET /folders', 'GET /channels', 'GET /state', 'GET /status', 'GET /feed', 'GET /changes']) expect(invalidated).toContain(route)
  })

  it('a refusal because it was already undone elsewhere marks the row as undone and reads the list again', async () => {
    rest.routes['POST /changes/{id}/undo'] = () => {
      throw { code: 'undo_refused', message: 'already undone', reason: 'already_undone' }
    }
    const view = render(<HistoryDialog onClose={() => undefined} />)
    await flush(12)
    const reads = rest.callsTo('GET', '/changes').filter((c) => c.query.limit === String(HISTORY_PAGE)).length
    click(row(view.container, 10)?.querySelector('[data-part="history-undo"]') ?? null)
    await flush(12)
    expect(sdkMock.notifications.at(-1)?.message).toBe(H('toast.already_undone'))
    expect(row(view.container, 10)?.querySelector('[data-part="history-undo"]')).toBeNull()
    expect(row(view.container, 10)?.textContent).toContain(H('undone'))
    expect(rest.callsTo('GET', '/changes').filter((c) => c.query.limit === String(HISTORY_PAGE)).length).toBeGreaterThan(reads)
  })

  it.each(['already_executed', 'not_undoable'])('a refusal with %s takes the Undo button off that row only', async (reason) => {
    rest.routes['POST /changes/{id}/undo'] = () => {
      throw { code: 'undo_refused', message: 'no', reason }
    }
    const view = render(<HistoryDialog onClose={() => undefined} />)
    await flush(12)
    const reads = rest.callsTo('GET', '/changes').filter((c) => c.query.limit === String(HISTORY_PAGE)).length
    click(row(view.container, 10)?.querySelector('[data-part="history-undo"]') ?? null)
    await flush(12)
    expect(sdkMock.notifications.at(-1)?.kind).toBe('error')
    expect(row(view.container, 10)?.querySelector('[data-part="history-undo"]')).toBeNull()
    expect(row(view.container, 10)?.textContent).not.toContain(H('undone'))
    expect(row(view.container, 9)?.querySelector('[data-part="history-undo"]')).not.toBeNull()
    expect(rest.callsTo('GET', '/changes').filter((c) => c.query.limit === String(HISTORY_PAGE)).length).toBeGreaterThan(reads)
  })

  it('a failure that is not a refusal keeps the button (it can be tried again)', async () => {
    rest.routes['POST /changes/{id}/undo'] = () => {
      throw { code: 'busy', message: 'locked' }
    }
    const view = render(<HistoryDialog onClose={() => undefined} />)
    await flush(12)
    click(row(view.container, 10)?.querySelector('[data-part="history-undo"]') ?? null)
    await flush(12)
    expect(sdkMock.notifications.at(-1)?.kind).toBe('error')
    expect(row(view.container, 10)?.querySelector('[data-part="history-undo"]')).not.toBeNull()
  })

  it('a refusal says why (an executed unsubscription points to Resubscribe)', async () => {
    rest.routes['POST /changes/{id}/undo'] = () => {
      throw { code: 'undo_refused', message: 'nope', reason: 'already_executed' }
    }
    const view = render(<HistoryDialog onClose={() => undefined} />)
    await flush(12)
    click(row(view.container, 10)?.querySelector('[data-part="history-undo"]') ?? null)
    await flush(12)
    const last = sdkMock.notifications[sdkMock.notifications.length - 1]
    expect(last?.kind).toBe('error')
    expect(String(last?.message)).toContain('Resubscribe')
  })

  it('a full page offers older changes through before_id', async () => {
    changes = Array.from({ length: HISTORY_PAGE + 5 }, (_, i) => rec(HISTORY_PAGE + 5 - i))
    const view = render(<HistoryDialog onClose={() => undefined} />)
    await flush(12)
    expect(rows(view.container)).toHaveLength(HISTORY_PAGE)
    click(buttonBy(view.container, H('more')))
    await flush(12)
    expect(rest.calls.some((c) => c.path === '/changes' && c.query.before_id === '6')).toBe(true)
    expect(rows(view.container)).toHaveLength(HISTORY_PAGE + 5)
    expect(buttonBy(view.container, H('more'))).toBeNull()
  })

  it('exactly one full page: "Show older" goes away once the next page comes back empty', async () => {
    changes = Array.from({ length: HISTORY_PAGE }, (_, i) => rec(HISTORY_PAGE - i))
    const view = render(<HistoryDialog onClose={() => undefined} />)
    await flush(12)
    expect(buttonBy(view.container, H('more'))).not.toBeNull()
    click(buttonBy(view.container, H('more')))
    await flush(12)
    expect(rows(view.container)).toHaveLength(HISTORY_PAGE)
    expect(buttonBy(view.container, H('more'))).toBeNull()
  })

  it('new entries after "Show older": reading the first page again loses no entry in between', async () => {
    changes = Array.from({ length: HISTORY_PAGE + 20 }, (_, i) => rec(HISTORY_PAGE + 20 - i))
    const view = render(<HistoryDialog onClose={() => undefined} />)
    await flush(12)
    click(buttonBy(view.container, H('more')))
    await flush(12)
    expect(rows(view.container)).toHaveLength(HISTORY_PAGE + 20)
    changes.unshift(rec(HISTORY_PAGE + 22), rec(HISTORY_PAGE + 21))
    await act(async () => {
      await queryClient.invalidateQueries({ queryKey: [PLUGIN_ID, 'rest', 'GET /changes'] })
    })
    await flush(16)
    const ids = rows(view.container).map((r) => Number(r.getAttribute('data-id')))
    const missing = changes.map((c) => c.id).filter((id) => !ids.includes(id))
    expect(missing).toEqual([])
    expect(ids).toEqual([...ids].sort((a, b) => b - a))
    expect(new Set(ids).size).toBe(ids.length)
  })

  it('loading, empty and error states', async () => {
    const wait = deferred<unknown>()
    rest.routes['GET /changes'] = () => wait.promise
    const loading = render(<HistoryDialog onClose={() => undefined} />)
    await flush(4)
    expect($(loading.container, '[data-part="history-skeleton"]')).not.toBeNull()
    loading.unmount()
    wait.resolve({ items: [] })
    await flush()
    queryClient.clear()

    rest.routes['GET /changes'] = () => ({ items: [] })
    const close = vi.fn()
    const empty = render(<HistoryDialog onClose={close} />)
    await flush(12)
    expect(empty.text()).toContain(H('empty.title'))
    click(buttonBy(empty.container, H('empty.action')))
    expect(close).toHaveBeenCalled()
    empty.unmount()
    queryClient.clear()

    rest.routes['GET /changes'] = () => {
      throw { code: 'internal', message: 'db' }
    }
    const failed = render(<HistoryDialog onClose={() => undefined} />)
    await flush(12)
    expect(failed.text()).toContain(H('error.title'))
  })

  it('is the registered `history` dialog (no more "Coming soon")', async () => {
    const Registered = DIALOGS.history as unknown as ComponentType<{ onClose: () => void }>
    const view = render(<Registered onClose={() => undefined} />)
    await flush(12)
    expect(rows(view.container).length).toBeGreaterThan(0)
    expect(view.text()).not.toContain('Coming soon')
  })

  it('the texts exist in both languages with the same keys', () => {
    expect(leafKeys(ptHistory).sort()).toEqual(leafKeys(enHistory).sort())
    expect(leafKeys(enHistory).length).toBeGreaterThan(20)
  })
})

// ------------------------------------------------------------------ preview scenarios

describe('preview scenarios', () => {
  it('list, empty, loading and error exist', () => {
    expect(scenarios.map((s) => s.id).sort()).toEqual(['history-empty', 'history-error', 'history-list', 'history-loading'])
  })

  it.each(scenarios.map((s) => [s.id, s] as const))('%s renders with no missing route and no error', async (_id, s) => {
    const runtime = installScenario(s, PLUGIN_ID)
    try {
      const v = render(<ScenarioView scenario={s} runtime={runtime} />)
      await flush(20)
      expect(v.container.querySelector('[data-preview-crash]')).toBeNull()
      expect(runtime.missing()).toEqual([])
      expect(v.text()).not.toMatch(/history\.(line|actor|empty|error)\./)
      v.unmount()
    } finally {
      runtime.dispose()
    }
  })
})

// ------------------------------------------------------------------ entry in Manage

describe('Manage: the way in', () => {
  it('the "More" menu opens the history', async () => {
    installFakeRest({
      'GET /channels': () => ({ items: [], total: 0 }),
      'GET /folders': () => ({ items: [] }),
      'GET /tags': () => ({ items: [] }),
      'GET /changes': () => ({ items: [] }),
      'GET /devices': () => ({ items: [] }),
      'GET /demo': () => ({ loaded: false })
    })
    const view = render(<ManageView />)
    await flush(12)
    const more = buttonBy(view.container, M('more.label'))
    expect(more).not.toBeNull()
    const item = $$(view.container, '[role="menuitem"]').find((m) => (m.textContent ?? '').trim() === M('more.history'))
    expect(item).toBeDefined()
    act(() => item?.click())
    expect($dialogStack.get().map((d) => d.id)).toContain(DIALOG_IDS.history)
  })
})
