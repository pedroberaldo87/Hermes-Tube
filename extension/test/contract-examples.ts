// Contract examples (the `example` of the x-transport: ext routes in contract/api.yaml), as sample data for the
// extension tests. They lived in extension/src/lib/stubs.ts as skeleton responses; no source module uses them
// (B6), so they are test fixtures now. `BROWSER_PREFS_DEFAULTS` is real behaviour and lives in src/lib/bar.ts.
import type {
  BrowserPrefs,
  Channel,
  ExtChannelChange,
  ExtChannelView,
  ExtFolderChange,
  ExtLibrary,
  ExtPlaylistItemsResult,
  ExtReorderResult,
  ExtState,
  PlaylistsView,
  SyncReport,
  SyncSignal,
  UndoResult
} from '../../shared/api-types'
import { BROWSER_PREFS_DEFAULTS } from '../src/lib/bar'

/** `GET /ext/state` (contract example). */
export const EXT_STATE_EXAMPLE: ExtState = {
  new_total: 12,
  tabs: [{ tab_id: 'all-new', name: 'Tudo novo', count: 12, icon: null }],
  folders: [{ folder_id: 'f_tech', name: 'Tech', count: 9, parent_id: null, favorite: true, sort: 0 }],
  search_pending: 0,
  queue_pending: 1,
  home_on_youtube: true,
  extras_honest_thumbnails: false,
  extras_hn_lens: false,
  extras_hn_channels: false,
  extras_import_lists: false,
  refresh_running: false,
  last_rss_at: 1762700000,
  language: 'auto',
  device_id: 'dev_1',
  server_time: 1762700100,
  prefs: { ...BROWSER_PREFS_DEFAULTS }
}

/** `POST /ext/sync/subscriptions` (contract example, with the given signal). */
export function syncReportStub(signal: SyncSignal): SyncReport {
  return { signal, added: [], updated: [], marked_ex: [] }
}

// ---- browser library, actions and preferences (0.2)

const MKBHD: Channel = {
  id: 'UCBJycsmduvYEL83R_U4JriQ',
  title: 'Marques Brownlee',
  relation: 'subscribed',
  source: 'extension',
  added_at: 1762000000,
  handle: '@mkbhd',
  thumb: null,
  url: 'https://www.youtube.com/@mkbhd',
  folder_id: 'f_tech',
  favorite: true,
  muted: false,
  unsubscribed_at: null,
  last_video_at: 1762690000,
  videos_per_week: 2.5,
  shorts_ratio: 0.1,
  ai_note: null,
  tag_ids: []
}

/** `GET /ext/library` (contract example). */
export const EXT_LIBRARY_EXAMPLE: ExtLibrary = {
  folders: [
    { folder_id: 'f_tech', name: 'Tech', count: 9, parent_id: null, favorite: true, sort: 0 },
    { folder_id: 'f_ai', name: 'AI', count: 4, parent_id: 'f_tech', favorite: false, sort: 0 },
    { folder_id: 'f_music', name: 'Music', count: 0, parent_id: null, favorite: false, sort: 1 }
  ],
  channels: [MKBHD],
  new_by_channel: { UCBJycsmduvYEL83R_U4JriQ: 2 },
  unfiled_new: 3,
  new_total: 12
}

/** `GET /ext/channels/{id}` (contract example). */
export const EXT_CHANNEL_VIEW_EXAMPLE: ExtChannelView = {
  known: true,
  channel: { ...MKBHD, folder_id: 'f_ai', favorite: false },
  folder_path: [
    { id: 'f_tech', name: 'Tech', parent_id: null, color: null, sort: 0, favorite: true },
    { id: 'f_ai', name: 'AI', parent_id: 'f_tech', color: null, sort: 0, favorite: false }
  ],
  new_count: 2
}

/** `GET /ext/channels/{id}` for a channel that is not in the library. */
export const EXT_CHANNEL_UNKNOWN: ExtChannelView = { known: false, channel: null, folder_path: [], new_count: 0 }

/** `PATCH /ext/channels/{id}` (contract example). */
export const EXT_CHANNEL_CHANGE_EXAMPLE: ExtChannelChange = { channel: MKBHD, change_id: 57 }

/** `POST /ext/channels/follow` (contract example). */
export const EXT_FOLLOW_EXAMPLE: ExtChannelChange = {
  channel: {
    id: 'UCsBjURrPoezykLs9EqgamOA',
    title: 'Fireship',
    relation: 'followed',
    source: 'link',
    added_at: 1762700100,
    handle: '@fireship',
    thumb: null,
    url: 'https://www.youtube.com/@fireship',
    folder_id: 'f_tech',
    favorite: false,
    muted: false,
    unsubscribed_at: null,
    last_video_at: null,
    videos_per_week: null,
    shorts_ratio: null,
    ai_note: null,
    tag_ids: []
  },
  change_id: 58
}

/** `POST /ext/folders` (contract example). */
export const EXT_FOLDER_CREATE_EXAMPLE: ExtFolderChange = {
  folder: { id: 'f_web', name: 'Web dev', parent_id: 'f_tech', color: null, sort: 1, favorite: false },
  change_id: 59
}

/** `PATCH /ext/folders/{id}` (contract example). */
export const EXT_FOLDER_PATCH_EXAMPLE: ExtFolderChange = {
  folder: { id: 'f_tech', name: 'Tech', parent_id: null, color: null, sort: 0, favorite: true },
  change_id: 60
}

/** `POST /ext/folders/reorder` (contract example). */
export const EXT_REORDER_EXAMPLE: ExtReorderResult = { count: 2, change_id: 61 }

/** `POST /ext/changes/{id}/undo` (contract example). */
export const EXT_UNDO_EXAMPLE: UndoResult = {
  undone: [
    {
      id: 57,
      ts: 1762700000,
      actor: 'extension',
      action: 'channel_move',
      payload: { label: 'Move 1 channel to Tech', count: 1, device_id: 'dev_1' },
      undo: { before: { UCBJycsmduvYEL83R_U4JriQ: 'f_ai' } },
      group_id: null,
      undone_at: 1762700030
    }
  ]
}

/** `GET /ext/prefs` (contract example). */
export const EXT_PREFS_EXAMPLE: BrowserPrefs = { ...BROWSER_PREFS_DEFAULTS, updated_at: 1762700200 }

/** `PATCH /ext/prefs` (contract example, after `{bar_position: 'right'}`). */
export const EXT_PREFS_PATCH_EXAMPLE: BrowserPrefs = { ...BROWSER_PREFS_DEFAULTS, bar_position: 'right', updated_at: 1762700300 }

/** `GET /ext/playlists` (contract example). */
export const EXT_PLAYLISTS_EXAMPLE: PlaylistsView = {
  items: [{ id: 'pl_3f9a1c2b7d4e', name: 'Physics', count: 2, first_video_id: 'dQw4w9WgXcQ', created_at: 1762700000, updated_at: 1762710000 }],
  member_of: ['pl_3f9a1c2b7d4e']
}

/** `POST /ext/playlists/{id}/items` (contract example). */
export const EXT_PLAYLIST_ADD_EXAMPLE: ExtPlaylistItemsResult = {
  playlist: { id: 'pl_3f9a1c2b7d4e', name: 'Physics', count: 3, first_video_id: 'dQw4w9WgXcQ', created_at: 1762700000, updated_at: 1762710100 },
  changed: 1,
  change_id: 63
}
