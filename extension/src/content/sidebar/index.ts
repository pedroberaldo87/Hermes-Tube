// content/sidebar — the HermesTube bar on youtube.com: Hermes tabs and folders with counters of new items, a pane with
// the videos of a tab/folder and "mark as read" with Undo.
//
// - Attaches when there is an `ExtState` (paired) and `ExtState.prefs.bar_position` is not `off`. Where it goes follows
//   that preference without a reload (controller.ts): `left` inside YouTube's left guide (guide.ts; collapsed guide:
//   only the icon in the mini-guide; video page: inside the guide drawer), `right` as an own dock on the right edge
//   (dock-layout.ts). The header collapses the whole block (left) and its gear opens the bar settings.
// - Actions (library-ui.ts): the "this channel" card at the top on a channel or video page (follow, star, folder,
//   "New folder…", "Watch later", "Add to playlist"), an edit mode that reorders folders and moves channels (drag or
//   keyboard) with stars on both, and a notice with Undo after every change.
// - Talks only to the background: `state.get`, `feed.get`, `read.mark`, `conn.status`, `prefs.get`, `prefs.set` and
//   the library messages (`library.get`, `channel.get`, `playlists.get`, and the writes listed in actions.ts). Writes
//   go through actions.ts (`runAction`) and only after a real click, drop or key. The keyboard shortcut arrives as a
//   message from the service worker (lib/bar.ts). Nothing here reaches the unsubscribe queue.
// - Any internal error turns the bar off silently (controller.ts); the page never sees an exception of ours.
// - Language namespace: `sidebar`.
import type { ExtRouteKey } from '../../../../shared/api-types'
import type { ContentContext, ContentModule } from '../../lib/content'
import { type SidebarController, type SidebarOptions, barPositionOf, startSidebar } from './controller'

export { BAR_UI_KEY, SIDEBAR_TREE_KEY, UNDO_MS, FEED_LIMIT } from './controller'

export const MODULE = 'content/sidebar'
export const ROUTES = [
  'GET /ext/state',
  'GET /ext/feed',
  'POST /ext/read',
  'GET /ext/prefs',
  'PATCH /ext/prefs',
  'GET /ext/library',
  'GET /ext/channels/{id}',
  'PATCH /ext/channels/{id}',
  'POST /ext/channels/follow',
  'POST /ext/folders',
  'PATCH /ext/folders/{id}',
  'POST /ext/folders/reorder',
  'POST /ext/changes/{id}/undo',
  'GET /ext/playlists',
  'POST /ext/playlists/{id}/items',
  'POST /ext/videos/state'
] as const satisfies readonly ExtRouteKey[]
export const REAL_ROUTES: readonly ExtRouteKey[] = ROUTES

export type SidebarModule = ContentModule & { start(ctx: ContentContext): Promise<void>; stop(): void }

export function createSidebarModule(opts: SidebarOptions = {}): SidebarModule {
  let ctl: SidebarController | null = null
  let gen = 0
  return {
    MODULE,
    ROUTES,
    REAL_ROUTES,
    COMMANDS: [],
    // `off` = the module is not even attached: nothing on the page can bring the bar back, only a new state can
    matches: (url, state) => state !== null && !url.pathname.startsWith('/embed/') && barPositionOf(state) !== 'off',
    async start(ctx: ContentContext) {
      const mine = ++gen
      ctl?.stop()
      ctl = null
      try {
        const c = await startSidebar(ctx, opts)
        if (mine !== gen) c.stop()
        else ctl = c
      } catch (e) {
        console.debug('[tube] sidebar did not start:', e instanceof Error ? e.message : String(e))
      }
    },
    stop() {
      gen++
      ctl?.stop()
      ctl = null
    }
  }
}

export const sidebar: SidebarModule = createSidebarModule()
