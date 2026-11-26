// background/prefs — the browser preferences (contract/ext-protocol.md §6, `GET/PATCH /ext/prefs`) and the bar's
// keyboard shortcut.
//
// - Both messages come only from this extension's popup (also when it is open as the first-load tab) or its content
//   script in a top-level YouTube page (lib/sender.ts); anything else gets `origin_forbidden`.
// - `prefs.set` → `PATCH /ext/prefs` with only the known keys (anything else never reaches the server). The answer goes
//   into the state cache at once (`ExtState.prefs`): every open YouTube tab hears the change and moves or filters its
//   bar without a reload. Then the whole state is read again.
// - `prefs.get` answers the cached `ExtState.prefs` (defaults when the plugin is older or there is no state yet); with
//   `refresh` it asks `GET /ext/prefs` and, when Hermes changed something since the last state read, updates the cache
//   for every tab. A YouTube tab that becomes active, or a window that gets focus on one, triggers the same check
//   (spaced out), so a change made in the Desktop shows up at once even when the bar is off.
// - Shortcut: the manifest's `commands` key (`BAR_COMMAND`, not a permission). The service worker forwards it to the
//   YouTube tab it was pressed in (`BAR_TOGGLE_MESSAGE`).
import type { BrowserPrefs, Envelope, ExtRouteKey } from '../../../shared/api-types'
import { STORAGE_KEYS } from '../../../shared/ext-messages'
import { BAR_COMMAND, BAR_TOGGLE_MESSAGE, cleanPrefsPatch, normalizePrefs, samePrefs } from '../lib/bar'
import type { BackgroundContext, BackgroundModule, CachedState } from '../lib/background'
import { fail, ok } from '../lib/envelope'
import { senderAllowed } from '../lib/sender'

export const MODULE = 'background/prefs'
export const ROUTES = ['GET /ext/prefs', 'PATCH /ext/prefs'] as const satisfies readonly ExtRouteKey[]
export const REAL_ROUTES: readonly ExtRouteKey[] = ROUTES
export const MESSAGES = ['prefs.get', 'prefs.set'] as const

/** At most one `GET /ext/prefs` per this many ms from tab activation / window focus. */
export const FOCUS_CHECK_MS = 5000

const YOUTUBE = /^https:\/\/www\.youtube\.com\//

/**
 * Puts `prefs` into the cached `ExtState` (only when paired and different). Writing the cache is what reaches every
 * tab: the content scripts listen to it.
 */
async function cachePrefs(ctx: BackgroundContext, prefs: BrowserPrefs): Promise<void> {
  const cached = await ctx.getState()
  if (!cached?.state) return
  if (cached.state.prefs && samePrefs(normalizePrefs(cached.state.prefs), prefs)) return
  const next: CachedState = { ...cached, state: { ...cached.state, prefs } }
  await chrome.storage.local.set({ [STORAGE_KEYS.stateCache]: next })
}

async function fetchPrefs(ctx: BackgroundContext): Promise<Envelope<BrowserPrefs>> {
  const res = await ctx.client.request('GET /ext/prefs')
  if (!res.ok) return res
  const prefs = normalizePrefs(res.data)
  await cachePrefs(ctx, prefs)
  return ok(prefs)
}

export function createPrefsModule(): BackgroundModule {
  return {
    MODULE,
    ROUTES,
    REAL_ROUTES,
    MESSAGES,
    register(ctx) {
      /** prefs written by this browser and not yet in a state from the server (a plugin whose state has no prefs) */
      let written: BrowserPrefs | null = null

      const forbidden = (type: string) => fail('origin_forbidden', `${type}: not from this extension's popup or a YouTube page`, { reason: 'sender' })

      ctx.router.onEnvelope('prefs.get', async (p, sender) => {
        if (!senderAllowed(sender)) return forbidden('prefs.get')
        if (p?.refresh) return fetchPrefs(ctx)
        return ok(normalizePrefs((await ctx.getState())?.state.prefs))
      })

      ctx.router.onEnvelope('prefs.set', async (p, sender) => {
        if (!senderAllowed(sender)) return forbidden('prefs.set')
        const body = cleanPrefsPatch(p)
        if (!body) return fail('invalid', 'no known preference in the request', { details: { field: 'bar_position|only_favorites|home_enabled|home_replaces_youtube' } })
        const res = await ctx.client.request('PATCH /ext/prefs', { body })
        if (!res.ok) return res
        const prefs = normalizePrefs(res.data)
        written = prefs
        await cachePrefs(ctx, prefs)
        // fresh counters and the server's word for everything else; not awaited (the bar already moved)
        void ctx.refreshState().catch(() => undefined)
        return ok(prefs)
      })

      // A state read from a plugin that does not send `prefs` yet would bring the defaults back: keep what was saved.
      ctx.onState(async (state) => {
        if (!written) return
        if (state.prefs) {
          written = null
          return
        }
        await cachePrefs(ctx, written)
      })

      // ---- a YouTube tab comes to the front: a change made in Hermes shows up now (also when the bar is off)
      let lastCheck = -Infinity
      const checkTab = async (tab: chrome.tabs.Tab | undefined): Promise<void> => {
        if (!tab?.url || !YOUTUBE.test(tab.url)) return
        const t = Date.now()
        if (t - lastCheck < FOCUS_CHECK_MS) return
        lastCheck = t // before any await: focus events come in bursts
        if (!(await ctx.getState())?.state) {
          lastCheck = -Infinity // not paired: nothing to compare with, and nothing was asked
          return
        }
        await fetchPrefs(ctx)
      }
      const quietly = (p: Promise<unknown>) => void p.catch(() => undefined)
      chrome.tabs?.onActivated?.addListener((info) => quietly(chrome.tabs.get(info.tabId).then(checkTab)))
      chrome.windows?.onFocusChanged?.addListener((windowId) => {
        if (windowId === chrome.windows.WINDOW_ID_NONE) return
        quietly(chrome.tabs.query({ active: true, windowId }).then((tabs) => checkTab(tabs[0])))
      })

      // ---- keyboard shortcut
      chrome.commands?.onCommand?.addListener((command, tab) => {
        if (command !== BAR_COMMAND) return
        quietly(
          (async () => {
            const target = tab?.id !== undefined ? tab : (await chrome.tabs.query({ active: true, currentWindow: true }))[0]
            if (target?.id === undefined || (target.url !== undefined && !YOUTUBE.test(target.url))) return
            await chrome.tabs.sendMessage(target.id, { type: BAR_TOGGLE_MESSAGE })
          })()
        )
      })
    }
  }
}

export const prefs: BackgroundModule = createPrefsModule()
