// background/update — the extension updates itself, only when the person asks (contract/ext-protocol.md §3).
//
// - `update.open`: opens the extension's own update page in a tab (`UPDATE_PAGE`). The popup and the bar on YouTube
//   show "Update" when `ExtState.extension_version` is newer than this extension's manifest; the bar cannot open a
//   tab itself (a content script), so it asks here. The page needs a tab: a popup closes when the folder picker opens.
// - `update.fetch`: `GET /ext/package` for the update page (only the service worker talks to Hermes). Nothing is
//   written here; the page checks everything (lib/self-update.ts) before it writes into the folder.
import type { ExtRouteKey } from '../../../shared/api-types'
import type { BackgroundModule } from '../lib/background'
import { fail, ok } from '../lib/envelope'
import { fromOwnPage, senderAllowed } from '../lib/sender'

export const MODULE = 'background/update'
export const ROUTES = ['GET /ext/package'] as const satisfies readonly ExtRouteKey[]
export const REAL_ROUTES: readonly ExtRouteKey[] = ROUTES
export const MESSAGES = ['update.open', 'update.fetch'] as const

/** The update page (the popup's page in a tab). */
export const UPDATE_PAGE = 'popup/index.html?update=1'

/** `true` when the popup page was opened as the update page (by its query string). */
export function isUpdateSurface(search: string): boolean {
  return new URLSearchParams(search).get('update') === '1'
}

export function createUpdate(): BackgroundModule {
  return {
    MODULE,
    ROUTES,
    REAL_ROUTES,
    MESSAGES,
    register(ctx) {
      ctx.router.onEnvelope('update.open', async (_p, sender) => {
        if (!fromOwnPage(sender) && !senderAllowed(sender)) return fail('origin_forbidden', 'update.open: not from this extension', { reason: 'sender' })
        try {
          await chrome.tabs.create({ url: chrome.runtime.getURL(UPDATE_PAGE), active: true })
          return ok({ opened: true })
        } catch {
          return ok({ opened: false })
        }
      })
      ctx.router.onEnvelope('update.fetch', async (_p, sender) => {
        // only the extension's own pages: a page on YouTube never gets the files
        if (!fromOwnPage(sender)) return fail('origin_forbidden', 'update.fetch: only the update page', { reason: 'sender' })
        return ctx.client.request('GET /ext/package')
      })
    }
  }
}

export const update: BackgroundModule = /* @__PURE__ */ createUpdate()
