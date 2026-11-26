// The extension's internal messages (chrome.runtime / chrome.tabs.sendMessage) — written by hand.
// Only the service worker (background) talks to the plugin's server (Chrome blocks a web page and a content script
// on loopback). The popup and the content scripts ask the background through these messages; the router
// (extension/src/lib) dispatches by `type` and always answers `Envelope<res>`.
// Prose and rules: contract/ext-protocol.md §7.

import type {
  ApiError,
  BrowserPrefs,
  BrowserPrefsPatch,
  ChangedResult,
  ChannelIn,
  Envelope,
  ExtChannelChange,
  ExtChannelPatch,
  ExtChannelView,
  ExtFolderChange,
  ExtFolderCreate,
  ExtFollowBody,
  ExtLibrary,
  ExtPackageFiles,
  ExtPlaylistItemsResult,
  ExtReorderResult,
  ExtState,
  ExtVideoStateResult,
  FeedPage,
  PlaylistsView,
  QueueAction,
  ReadScope,
  SyncReport,
  SyncSignal,
  UndoResult,
  VideoStateChange,
  WatchEvent,
} from './api-types';

/** Connection state with Hermes, as the popup and the sidebar show it. */
export type ConnectionState =
  /** no stored token */
  | 'unpaired'
  /** the last authenticated request succeeded */
  | 'connected'
  /** none of the 10 ports answers (gateway restarted, Desktop closed): "open Hermes to reconnect" */
  | 'reconnect_needed'
  /** token refused (401) or revoked: pair again */
  | 'unauthorized'
  /** another error (see `error`) */
  | 'error';

export interface ConnectionStatus {
  state: ConnectionState;
  port: number | null;
  /** Hermes on another computer of the local network (its private IPv4 address); absent = this computer */
  host?: string;
  device_id: string | null;
  /** epoch ms of the last successful request */
  last_ok_at: number | null;
  error: ApiError | null;
}

/** popup/content → background. `req` = payload; `res` = `data` of the answer envelope. */
export interface ExtRequests {
  /**
   * Scans the ports (only `pairing_open`), `POST /pair/complete`, stores `{port, token, device_id}`.
   * `port`: the address typed in "Connect another way" (only that port; the background keeps a port of this computer
   * in `STORAGE_KEYS.pairPort`); absent = automatic discovery. `host` (with `port`): Hermes on another computer of the
   * local network, a literal private IPv4 address; the connection keeps it.
   */
  'pair.submit': { req: { code: string; name?: string; host?: string; port?: number }; res: ConnectionStatus };
  /**
   * Exchanges the invitation in the extension package for a pairing (`POST /pair/invite`), once: a used or refused
   * one is not sent again (`STORAGE_KEYS.invite`). Also runs by itself when the extension is installed or starts.
   */
  'pair.invite': { req: Record<string, never>; res: { outcome: InviteOutcome; reason?: string } };
  /** `POST /ext/unpair` (best effort) and deletes the local token. */
  'pair.unpair': { req: Record<string, never>; res: ConnectionStatus };
  /** Opens the extension's own update page in a tab (the bar on YouTube cannot open tabs). */
  'update.open': { req: Record<string, never>; res: { opened: boolean } };
  /** `GET /ext/package`: the files of the newer extension Hermes ships (only the update page asks; nothing is written). */
  'update.fetch': { req: Record<string, never>; res: ExtPackageFiles };
  /** Connection state (no network, unless `probe`). */
  'conn.status': { req: { probe?: boolean }; res: ConnectionStatus };
  /** Last `ExtState` (cache of the 30 s alarm); `refresh` forces `GET /ext/state`. */
  'state.get': { req: { refresh?: boolean }; res: ExtState | null };
  /** `GET /ext/feed` (exactly one of tab/folder/channel). */
  'feed.get': {
    req: { tab?: string; folder?: string; channel?: string; limit?: number; cursor?: string | null };
    res: FeedPage;
  };
  /** `POST /ext/videos/state`. */
  'videos.state': { req: VideoStateChange; res: ExtVideoStateResult };
  /** `POST /ext/read`. */
  'read.mark': { req: ReadScope; res: ChangedResult };
  /** The scraper finished scrolling /feed/channels: the whole list + signal. */
  'sync.subscriptions': { req: { channels: ChannelIn[]; signal: SyncSignal }; res: SyncReport };
  /** The tracker recorded a watched video; the background batches them (≤ 500) for `POST /ext/sync/watch`. */
  'sync.watch': { req: WatchEvent; res: { queued: number } };
  /**
   * Sync now: opens /feed/channels in a **visible** tab and runs the scraper. `trigger` goes to
   * the `SyncStatus`: `manual` (default, the popup button) or `pair` (1st sync right after pairing; also
   * visible).
   */
  'sync.now': { req: { trigger?: 'manual' | 'pair' }; res: { started: boolean } };
  /**
   * The popup's "Stop": the queue stops after the click in progress and stays stopped until `queue.resume`.
   * Returns the current progress (`STORAGE_KEYS.queueRun`).
   */
  'queue.stop': { req: Record<string, never>; res: QueueProgress | null };
  /**
   * The popup's "Resume"/"Try again": only **releases** the queue (stopped or held) and asks for a fresh `ExtState`;
   * what runs is still exclusively what `GET /ext/queue` hands out. Never runs an item on its own.
   */
  'queue.resume': { req: Record<string, never>; res: QueueProgress | null };

  // ---- browser library and actions (0.2; contract/ext-protocol.md §6 "Browser library and actions").
  // One message per route; the background forwards it and answers the route's envelope. A content script sends a
  // write message only after a real click (`event.isTrusted`). None of these reaches the unsubscribe queue.
  /** `GET /ext/library`: folder tree (order, ⭐, new counts) and the channels in it. */
  'library.get': { req: Record<string, never>; res: ExtLibrary };
  /** `GET /ext/channels/{id}`: the page's channel; `id` = `UC…` id or `@handle`. Unknown = `known: false`. */
  'channel.get': { req: { id: string }; res: ExtChannelView };
  /** `PATCH /ext/channels/{id}`: move to a folder (`folder_id: null` = no folder) and/or ⭐. */
  'channel.update': { req: ExtChannelPatch & { channel_id: string }; res: ExtChannelChange };
  /** `POST /ext/channels/follow`: follow without subscribing. */
  'channel.follow': { req: ExtFollowBody; res: ExtChannelChange };
  /** `POST /ext/folders`: create a folder; with `channel_id`, also move that channel into it (one undo). */
  'folder.create': { req: ExtFolderCreate; res: ExtFolderChange };
  /** `PATCH /ext/folders/{id}`: ⭐ a folder (nothing else). */
  'folder.update': { req: { folder_id: string; favorite: boolean }; res: ExtFolderChange };
  /** `POST /ext/folders/reorder`: sibling folders, the given ids first. */
  'folders.reorder': { req: { ids: string[] }; res: ExtReorderResult };
  /** `POST /ext/changes/{id}/undo`: the "Undo" of the notice; only a change the extension made. */
  'change.undo': { req: { change_id: number }; res: UndoResult };
  /** `GET /ext/prefs` (`refresh: false` may answer `ExtState.prefs` from the state cache, no network). */
  'prefs.get': { req: { refresh?: boolean }; res: BrowserPrefs };
  /** `PATCH /ext/prefs` (partial); the background refreshes the state so every tab sees the change. */
  'prefs.set': { req: BrowserPrefsPatch; res: BrowserPrefs };
  /** `GET /ext/playlists`: local playlists; with `video_id`, `member_of` lists the ones that hold it. */
  'playlists.get': { req: { video_id?: string }; res: PlaylistsView };
  /** `POST /ext/playlists/{id}/items`: add the page's video to a local playlist. */
  'playlist.add': { req: { playlist_id: string; video_ids: string[] }; res: ExtPlaylistItemsResult };
}

/** Queue item in progress (service worker restart): `claimed` came from the GET; `running` the server knows; `executing`
 *  in the tab; `finished` with the result ready. */
export interface QueueCurrentItem {
  queue_id: string;
  channel_id: string;
  action: QueueAction;
  phase: 'claimed' | 'running' | 'executing' | 'finished';
  result?: { status: 'done' | 'failed'; error: string | null };
  started_at: number;
}

/** Why the queue is held: logged out 1 h, challenge 6 h, 2 failures in a row 30 min, round cap 5 min. */
export type QueueHoldReason = 'logged_out' | 'challenge' | 'failures' | 'cap';

/** Progress of the unsubscribe queue (the executor writes it in `STORAGE_KEYS.queueRun`, the popup shows it). */
export interface QueueProgress {
  /** idle: nothing running; running: a round; paused: held until `hold_until`; stopped: "Stop" until resumed */
  state: 'idle' | 'running' | 'paused' | 'stopped';
  action: QueueAction | null;
  /** current item in the round (1, 2, …) and estimated total (`queue_pending` at the start, ≤ cap) */
  index: number;
  total: number;
  channel_id: string | null;
  channel_title: string | null;
  done: number;
  failed: number;
  last: { queue_id: string; status: 'done' | 'failed'; error: string | null } | null;
  consecutive_failures: number;
  hold_reason: QueueHoldReason | null;
  /** epoch ms */
  hold_until: number | null;
  started_at: number | null;
  updated_at: number;
  /** ready text (service worker language at write time) */
  message: string;
  tab_id: number | null;
  origin_tab_id: number | null;
  current: QueueCurrentItem | null;
}

/** background → content script of a tab the background itself opened. */
export interface ExtTabCommands {
  /** On the channel page: click unsubscribe/subscribe; one at a time, 3–6 s pause between items. */
  'queue.execute': {
    req: {
      queue_id: string;
      action: 'unsubscribe' | 'resubscribe';
      channel_url: string;
      /** the item's channel id: the page must be this channel's, otherwise `wrong_channel` and no click. */
      channel_id?: string;
      /** only for the notice on the page ("unsubscribing 2 of 5 · <channel>"). */
      channel_title?: string | null;
      index?: number;
      total?: number;
    };
    /** `error`: short, stable reason (`QUEUE_REASONS` in `background/queue.ts`), or a note when `done`. */
    res: { status: 'done' | 'failed'; error: string | null };
  };
  /** On the search tab: return the `ytInitialData` (object) for `POST /ext/search-jobs/{id}/result`. */
  'search.extract': { req: { job_id: string }; res: { payload: unknown } };
  /** On /feed/channels: scroll to the end and return the list + signal complete|partial. */
  'scrape.subscriptions': {
    req: { visible?: boolean };
    res: { channels: ChannelIn[]; signal: SyncSignal; reason?: string; stats?: object };
  };
}

export type ExtRequestType = keyof ExtRequests;
export type ExtTabCommandType = keyof ExtTabCommands;

/** Shape of the message on the wire (`chrome.runtime.sendMessage(msg)`). */
export interface ExtMessage<K extends ExtRequestType = ExtRequestType> {
  type: K;
  payload: ExtRequests[K]['req'];
}

export interface ExtTabMessage<K extends ExtTabCommandType = ExtTabCommandType> {
  type: K;
  payload: ExtTabCommands[K]['req'];
}

export type ExtReply<K extends ExtRequestType> = Envelope<ExtRequests[K]['res']>;
export type ExtTabReply<K extends ExtTabCommandType> = Envelope<ExtTabCommands[K]['res']>;

/**
 * Keys in chrome.storage.local (Hermes is the source of truth; here only cache and the connection's non-secret
 * fields). The pairing's token is not here: it lives in the extension's own IndexedDB (`extension/src/lib/token-store.ts`).
 */
export const STORAGE_KEYS = {
  /**
   * `{ port, device_id, paired_at, auth?, cred, status? }` (`StoredRecord`, `extension/src/lib/client.ts`): the connection
   * without its token; `cred` is the non-secret id of the token kept in `lib/token-store`. Never log the token.
   */
  connection: 'conn',
  /** last `ExtState` + `fetched_at` (ms). */
  stateCache: 'state_cache',
  /** local queue of `WatchEvent`s not sent yet. */
  watchOutbox: 'watch_outbox',
  /** `SyncStatus` of the last subscriptions sync (the popup reads it; the service worker dies). */
  syncStatus: 'sync_status',
  /** scraped batch not sent yet (resend; after 15 min it goes as `partial`). */
  syncPending: 'sync_pending',
  /** sync in progress (tab, start) — to close an orphan tab when the service worker restarts. */
  syncRun: 'sync_run',
  /** history events refused by the server (`invalid`): diagnostics, never resent. */
  watchRejected: 'watch_rejected',
  /** `{ device_name, paired_at }` of the current pairing (pairing writes it, the popup shows it). */
  pairInfo: 'pair_info',
  /** port chosen in the popup's "advanced" (absent = automatic discovery). */
  pairPort: 'pair_port',
  /** `QueueProgress` of the unsubscribe queue (the executor writes it, the popup shows it) + item in progress. */
  queueRun: 'queue_run',
  /** `{ stopped, by, at }` — "Stop" (popup/notice on the page). It only stops; never tells anything to run. */
  queueCtl: 'queue_ctl',
  /** items already started: never run again. */
  queueLedger: 'queue_ledger',
  /** folders open in the youtube.com sidebar (`{expanded: string[]}`). */
  sidebarTree: 'sidebar_tree',
  /**
   * `BarUiState`: what only this browser remembers about the bar (block collapsed, dock open). The synced preferences
   * (position, only favorites) live in the plugin (`ExtState.prefs`), never here.
   */
  barUi: 'bar_ui',
  /**
   * `InviteRecord`: what became of the invitation in the extension package (a short hash of the ticket, never the
   * ticket), so a used or refused one is never sent again.
   */
  invite: 'invite_state',
} as const;

/** How the invitation in the extension package went (`pair.invite`). */
export type InviteOutcome = 'paired' | 'refused' | 'expired' | 'unreachable' | 'none';

/** `STORAGE_KEYS.invite`. */
export interface InviteRecord {
  /** first 16 hex digits of sha256(ticket) */
  id: string;
  outcome: InviteOutcome;
  /** `invite_refused` reason (`unknown` | `used` | `expired` | `replaced`) or the error code */
  reason?: string;
  /** epoch ms */
  at: number;
}

/** `STORAGE_KEYS.barUi`: the bar's local state (valid for every tab of this browser). */
export interface BarUiState {
  /** `left` mode: the whole HermesTube block is collapsed to its header line. */
  collapsed: boolean;
  /** `right` mode: the dock is open (absent = closed; a video page starts closed). */
  dock_open?: boolean;
}

/** State of the last subscriptions sync (the sync writes it, the popup shows it). */
export interface SyncStatus {
  state: 'running' | 'ok' | 'error';
  trigger: 'manual' | 'alarm' | 'pair' | string;
  started_at: number;
  finished_at: number | null;
  signal: SyncSignal | null;
  /** why the signal ended up like this (e.g. `logged_out`, `scroll_stalled`, `timeout`). */
  reason: string | null;
  sent: number;
  dropped: number;
  report: { added: number; updated: number; marked_ex: number } | null;
  /** `code`: from the server (`invalid`, `unauthorized`, …) or local (`cancelled`, `tab_closed`, `logged_out`, …). */
  error: { code: string; message: string } | null;
  /** ready text for the popup. */
  message?: string | null;
  last_ok_at?: number | null;
  /** the background sync (alarm) got stuck: the popup highlights "Sync now" (visible tab). */
  needs_visible?: boolean;
}

/** Names of the chrome.alarms alarms. */
export const ALARMS = {
  /** every 30 s while paired: `GET /ext/state` (+ `kick_if_due` on the server). */
  state: 'tube-state',
  /** every 6 h: sync subscriptions. */
  sync: 'tube-sync',
} as const;
