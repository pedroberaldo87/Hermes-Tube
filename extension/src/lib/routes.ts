// Runtime lists of the contract keys. `shared/` only exports types for routes and messages;
// these lists are checked against the types at compile time (missing or extra = tsc error).
import type { ExtRouteKey } from '../../../shared/api-types'
import type { ExtRequestType, ExtTabCommandType } from '../../../shared/ext-messages'

/** Ensures the list has all the keys of type `T` (and only those). */
type Exhaustive<T, L extends readonly T[]> = [Exclude<T, L[number]>] extends [never] ? L : { missing: Exclude<T, L[number]> }
const exhaustive =
  <T>() =>
  <const L extends readonly T[]>(list: L & Exhaustive<T, L>): L =>
    list

/** Routes of the plugin's own server (`ExtRoutes` in shared/api-types.ts). */
export const EXT_ROUTE_KEYS = exhaustive<ExtRouteKey>()([
  'GET /health',
  'POST /pair/complete',
  // the invitation in the extension package, and the extension updating itself
  'POST /pair/invite',
  'GET /ext/package',
  'POST /ext/unpair',
  // removing the extension tells Hermes (0.2)
  'POST /ext/uninstall-key',
  'GET /ext/uninstalled',
  'GET /ext/state',
  'POST /ext/sync/subscriptions',
  'POST /ext/sync/watch',
  'GET /ext/feed',
  'POST /ext/videos/state',
  'POST /ext/read',
  'GET /ext/queue',
  'POST /ext/queue/{id}/result',
  'GET /ext/search-jobs',
  'POST /ext/search-jobs/{id}/result',
  // browser library, actions and preferences (0.2)
  'GET /ext/library',
  'GET /ext/channels/{id}',
  'PATCH /ext/channels/{id}',
  'POST /ext/channels/follow',
  'POST /ext/folders',
  'PATCH /ext/folders/{id}',
  'POST /ext/folders/reorder',
  'POST /ext/changes/{id}/undo',
  'GET /ext/prefs',
  'PATCH /ext/prefs',
  'GET /ext/playlists',
  'POST /ext/playlists/{id}/items'
])

/**
 * Write routes the bar can reach (0.2): each one needs a real click in the page before the content script asks.
 * `POST /ext/videos/state` is the card's "Watch later" (also used by the video pane's quick actions).
 */
export const BROWSER_WRITE_ROUTES = [
  'POST /ext/videos/state',
  'PATCH /ext/channels/{id}',
  'POST /ext/channels/follow',
  'POST /ext/folders',
  'PATCH /ext/folders/{id}',
  'POST /ext/folders/reorder',
  'POST /ext/changes/{id}/undo',
  'PATCH /ext/prefs',
  'POST /ext/playlists/{id}/items'
] as const satisfies readonly ExtRouteKey[]

/** Routes without `Authorization: Bearer` (the rest require a token). */
// `GET /ext/uninstalled` is opened by the browser itself after the extension is removed (background/uninstall)
export const UNAUTHENTICATED_ROUTES = ['GET /health', 'POST /pair/complete', 'POST /pair/invite', 'GET /ext/uninstalled'] as const satisfies readonly ExtRouteKey[]
export type AuthedRouteKey = Exclude<ExtRouteKey, (typeof UNAUTHENTICATED_ROUTES)[number]>

/** Popup/content → background messages (`ExtRequests`). */
export const EXT_REQUEST_TYPES = exhaustive<ExtRequestType>()([
  'pair.submit',
  'pair.invite',
  'pair.unpair',
  'update.open',
  'update.fetch',
  'conn.status',
  'state.get',
  'feed.get',
  'videos.state',
  'read.mark',
  'sync.subscriptions',
  'sync.watch',
  'sync.now',
  'queue.stop',
  'queue.resume',
  // browser library, actions and preferences (0.2)
  'library.get',
  'channel.get',
  'channel.update',
  'channel.follow',
  'folder.create',
  'folder.update',
  'folders.reorder',
  'change.undo',
  'prefs.get',
  'prefs.set',
  'playlists.get',
  'playlist.add'
])

/**
 * Who may send each popup/content → background message (plan B24), enforced once by the background router
 * (`lib/sender.ts` `messageSenderAllowed`). `pages` = only this extension's own pages (the popup, the first-load tab,
 * the update page): pairing, the subscription list, the queue controls and the update download. `pages_and_youtube` =
 * also the content script in the top frame of a https://www.youtube.com page (the bar, the tracker, the page notices).
 * A message from anywhere else (a subframe, another site, another extension) is refused before its handler runs.
 */
export type MessageSenders = 'pages' | 'pages_and_youtube'
export const EXT_REQUEST_SENDERS: { readonly [K in ExtRequestType]: MessageSenders } = {
  'pair.submit': 'pages',
  'pair.invite': 'pages',
  'pair.unpair': 'pages',
  'update.open': 'pages_and_youtube',
  'update.fetch': 'pages',
  'conn.status': 'pages_and_youtube',
  'state.get': 'pages_and_youtube',
  'feed.get': 'pages_and_youtube',
  'videos.state': 'pages_and_youtube',
  'read.mark': 'pages_and_youtube',
  'sync.subscriptions': 'pages',
  'sync.watch': 'pages_and_youtube',
  'sync.now': 'pages',
  'queue.stop': 'pages',
  'queue.resume': 'pages',
  'library.get': 'pages_and_youtube',
  'channel.get': 'pages_and_youtube',
  'channel.update': 'pages_and_youtube',
  'channel.follow': 'pages_and_youtube',
  'folder.create': 'pages_and_youtube',
  'folder.update': 'pages_and_youtube',
  'folders.reorder': 'pages_and_youtube',
  'change.undo': 'pages_and_youtube',
  'prefs.get': 'pages_and_youtube',
  'prefs.set': 'pages_and_youtube',
  'playlists.get': 'pages_and_youtube',
  'playlist.add': 'pages_and_youtube'
}

/** Background → content script commands for a tab (`ExtTabCommands`). */
export const EXT_TAB_COMMAND_TYPES = exhaustive<ExtTabCommandType>()(['queue.execute', 'search.extract', 'scrape.subscriptions'])
