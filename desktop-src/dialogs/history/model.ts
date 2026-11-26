// Pure model of the history screen: entries of one group become one row, which rows can be undone, and the readable
// line of each change. No React, no network.
import type { Actor, ChangeAction, ChangeRecord } from '../../../shared/api-types'

/** Entries per read (`GET /changes?limit=`); a full page means there may be older ones. */
export const HISTORY_PAGE = 50

export interface HistoryRow {
  /** Id of the newest entry (the row's key; undoing it undoes the whole group). */
  id: number
  /** Every entry id of the row, newest first. */
  ids: number[]
  /** How many entries the row stands for. */
  size: number
  ts: number
  actor: Actor
  /** The entry that names the row (in a group: the one that says what the group was). */
  lead: ChangeRecord
  entries: ChangeRecord[]
  undone: boolean
}

/** In a group, these entries say what the whole group was (the others are its steps). */
const GROUP_LEADS: ReadonlySet<ChangeAction> = new Set([
  'organize_accept',
  'theme_save',
  'demo_load',
  'data_import',
  'cleanup_approve',
  'cleanup_resubscribe',
  'channel_batch'
])

/** Entries the backend never undoes (an import is merged, not recorded entry by entry).
 *  A Cleanup approval is not here on purpose: its Undo takes the approved items out of the unsubscribe queue
 *  before they run. The backend refuses it once an item ran, and an undo can never add an item to the queue. */
const NOT_UNDOABLE: ReadonlySet<ChangeAction> = new Set(['data_import'])

/** Consecutive entries of the same group (newest first, as the route returns them) become one row. */
export function groupChanges(items: readonly ChangeRecord[]): HistoryRow[] {
  const out: HistoryRow[] = []
  for (const c of items) {
    const last = out[out.length - 1]
    if (last && c.group_id && last.entries[0].group_id === c.group_id) {
      last.entries.push(c)
      last.ids.push(c.id)
      last.size += 1
      if (GROUP_LEADS.has(c.action) && !GROUP_LEADS.has(last.lead.action)) last.lead = c
      continue
    }
    out.push({ id: c.id, ids: [c.id], size: 1, ts: c.ts, actor: c.actor, lead: c, entries: [c], undone: c.undone_at != null })
  }
  return out
}

/** "Undo" shows where the backend may do it: not undone yet, and nothing in the row that has no undo. */
export function canUndo(row: HistoryRow): boolean {
  return !row.undone && !row.entries.some((e) => NOT_UNDOABLE.has(e.action))
}

/** Entries without duplicates (a later read wins), newest first. */
export function mergeEntries(...lists: ReadonlyArray<readonly ChangeRecord[]>): ChangeRecord[] {
  const byId = new Map<number, ChangeRecord>()
  for (const list of lists) for (const c of list) if (!byId.has(c.id)) byId.set(c.id, c)
  return [...byId.values()].sort((a, b) => b.id - a.id)
}

// ------------------------------------------------------------------ readable line

export interface LineText {
  /** Key under `line.` in the `history` namespace. */
  key: string
  vars: Record<string, string | number>
}

export interface LineContext {
  folderName: (id: string) => string | null
}

const str = (v: unknown): string => (typeof v === 'string' ? v : '')
const num = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) ? v : 0)
const plural = (base: string, n: number) => `${base}_${n === 1 ? 'one' : 'other'}`

function before(c: ChangeRecord): Record<string, unknown> {
  const b = (c.undo as { before?: unknown } | null)?.before
  return b && typeof b === 'object' && !Array.isArray(b) ? (b as Record<string, unknown>) : {}
}

function fields(c: ChangeRecord): string[] {
  const f = c.payload?.fields
  return Array.isArray(f) ? f.filter((x): x is string => typeof x === 'string') : []
}

const BATCH_OPS = new Set(['favorite', 'unfavorite', 'mute', 'unmute', 'tag', 'untag', 'follow', 'ignore'])

/** Which text says what this change did (the screen translates it). */
export function lineOf(c: ChangeRecord, ctx: LineContext): LineText {
  const p = c.payload ?? {}
  const label = str(p.label)
  const count = num(p.count)
  switch (c.action) {
    case 'channel_add':
      return { key: 'channel_add', vars: { label } }
    case 'channel_update': {
      const f = fields(c)
      const b = before(c)
      if (f.length === 1 && f[0] === 'favorite') return { key: b.favorite === true ? 'channel_favorite_off' : 'channel_favorite_on', vars: { label } }
      if (f.length === 1 && f[0] === 'muted') return { key: b.muted === true ? 'channel_muted_off' : 'channel_muted_on', vars: { label } }
      if (f.length === 1 && f[0] === 'folder_id') return { key: 'channel_folder', vars: { label } }
      return { key: 'channel_update', vars: { label } }
    }
    case 'channel_relation': {
      const to = str(p.to)
      return { key: ['followed', 'subscribed', 'ignored', 'ex'].includes(to) ? `channel_relation_${to}` : 'channel_update', vars: { label } }
    }
    case 'channel_move': {
      const folderId = str(p.folder_id)
      const folder = folderId ? ctx.folderName(folderId) : null
      if (!folderId) return { key: plural('channel_move_none', count), vars: { count } }
      return folder ? { key: plural('channel_move', count), vars: { count, folder } } : { key: plural('channel_move_some', count), vars: { count } }
    }
    case 'channel_tags':
      return { key: 'channel_tags', vars: { label } }
    case 'channel_batch': {
      const op = str(p.op)
      if (op === 'move') {
        const folderId = str(p.value)
        const folder = folderId ? ctx.folderName(folderId) : null
        if (!folderId) return { key: plural('channel_move_none', count), vars: { count } }
        return folder ? { key: plural('channel_move', count), vars: { count, folder } } : { key: plural('channel_move_some', count), vars: { count } }
      }
      return BATCH_OPS.has(op) ? { key: plural(`batch_${op}`, count), vars: { count } } : { key: plural('batch', count), vars: { count } }
    }
    case 'folder_create':
      return { key: 'folder_create', vars: { label } }
    case 'folder_update': {
      const f = fields(c)
      if (f.length === 1 && f[0] === 'favorite') return { key: before(c).favorite === true ? 'folder_favorite_off' : 'folder_favorite_on', vars: { label } }
      if (f.includes('name')) return { key: 'folder_rename', vars: { label } }
      if (f.includes('parent_id')) return { key: 'folder_move', vars: { label } }
      return { key: 'folder_update', vars: { label } }
    }
    case 'folder_delete':
      return { key: 'folder_delete', vars: { label } }
    case 'folder_reorder':
      return { key: 'folder_reorder', vars: {} }
    case 'tag_create':
    case 'tag_update':
    case 'tag_delete':
    case 'tab_create':
    case 'tab_update':
    case 'tab_delete':
    case 'theme_save':
      return { key: c.action, vars: { label } }
    case 'tab_reorder':
      return { key: 'tab_reorder', vars: {} }
    case 'video_state':
      return { key: plural('video_state', count), vars: { count } }
    case 'playlist_add':
      return { key: plural('playlist_add', count), vars: { count, label } }
    case 'mark_read':
      return str(p.scope) === 'all' ? { key: 'mark_read_all', vars: {} } : { key: plural('mark_read', count), vars: { count } }
    case 'organize_accept':
    case 'cleanup_approve':
    case 'cleanup_resubscribe':
      return { key: plural(c.action, count), vars: { count } }
    case 'demo_load':
      return { key: 'demo_load', vars: {} }
    case 'data_import':
      return { key: str(p.kind) === 'mytube' ? 'data_import_mytube' : 'data_import', vars: {} }
    default:
      return { key: 'other', vars: {} }
  }
}
