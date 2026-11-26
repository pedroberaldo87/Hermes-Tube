// Preview scenarios of the history screen: the REAL dialog over a fake `ctx` (GET /changes, GET /folders,
// POST /changes/{id}/undo). The list mixes every actor (you, Hermes, the browser, a routine), a group shown as one row,
// an entry already undone and an import (no Undo).
import type { ChangeRecord, Folder } from '../../../shared/api-types'
import type { Scenario } from '../../components'
import { HistoryDialog } from './index'

const WIDTHS = [360, 560, 900]
const nowS = () => Math.floor(Date.now() / 1000)
const MIN = 60

const FOLDERS: Folder[] = [
  { id: 'f_science', name: 'Science', parent_id: null, color: null, sort: 0, favorite: true },
  { id: 'f_music', name: 'Music', parent_id: null, color: null, sort: 1 }
]

function entry(id: number, agoS: number, over: Partial<ChangeRecord>): ChangeRecord {
  return { id, ts: nowS() - agoS, actor: 'user', action: 'folder_create', payload: {}, undo: {}, group_id: null, undone_at: null, ...over }
}

function changes(): ChangeRecord[] {
  return [
    entry(48, 40, { actor: 'extension', action: 'channel_update', payload: { label: 'Veritasium', fields: ['folder_id'] }, undo: { channel_id: 'UCHnyfMqiRRG1u-2MsSQLbXA', before: { folder_id: null } } }),
    entry(47, 3 * MIN, { actor: 'extension', action: 'folder_update', payload: { label: 'Science', fields: ['favorite'] }, undo: { folder_id: 'f_science', before: { favorite: false } } }),
    entry(46, 25 * MIN, { actor: 'user', action: 'channel_batch', payload: { op: 'move', count: 5, value: 'f_music' }, undo: { before: {} } }),
    entry(45, 2 * 3600, { actor: 'hermes', action: 'organize_accept', payload: { label: 'Organize', count: 12, folders: ['Science', 'Music'] }, group_id: 'g_org' }),
    entry(44, 2 * 3600, { actor: 'hermes', action: 'channel_move', payload: { count: 7, folder_id: 'f_science' }, group_id: 'g_org' }),
    entry(43, 2 * 3600, { actor: 'hermes', action: 'channel_move', payload: { count: 5, folder_id: 'f_music' }, group_id: 'g_org' }),
    entry(42, 9 * 3600, { actor: 'routine', action: 'mark_read', payload: { scope: 'all', count: 31 } }),
    entry(41, 26 * 3600, { actor: 'user', action: 'channel_update', payload: { label: 'Kurzgesagt – In a Nutshell', fields: ['favorite'] }, undo: { before: { favorite: false } }, undone_at: nowS() - 20 * 3600 }),
    entry(40, 3 * 86400, { actor: 'user', action: 'data_import', payload: { label: 'import', kind: 'json', channels: 212 } }),
    entry(39, 4 * 86400, { actor: 'user', action: 'folder_create', payload: { label: 'Music' }, undo: { folder_id: 'f_music' } })
  ]
}

/** Built once: the same entries on every read (the live pulse only reads again on a real change). */
const CHANGES = changes()

const BASE = {
  'GET /folders': { items: FOLDERS },
  'GET /changes': { items: CHANGES },
  'POST /changes/{id}/undo': () => ({ undone: [] })
}

export const scenarios: Scenario[] = [
  {
    id: 'history-list',
    title: 'History · who, when and what, with Undo (browser, Hermes group, routine, undone, import)',
    widths: WIDTHS,
    rest: BASE,
    render: () => <HistoryDialog onClose={() => undefined} />
  },
  {
    id: 'history-empty',
    title: 'History · nothing yet',
    widths: [360, 900],
    rest: { ...BASE, 'GET /changes': { items: [] } },
    render: () => <HistoryDialog onClose={() => undefined} />
  },
  {
    id: 'history-loading',
    title: 'History · loading',
    widths: [360, 900],
    rest: { ...BASE, 'GET /changes': () => new Promise<never>(() => undefined) },
    render: () => <HistoryDialog onClose={() => undefined} />
  },
  {
    id: 'history-error',
    title: 'History · could not load (retry)',
    widths: [360, 900],
    rest: {
      ...BASE,
      'GET /changes': () => {
        throw { code: 'internal', message: 'database is locked' }
      }
    },
    render: () => <HistoryDialog onClose={() => undefined} />
  }
]
