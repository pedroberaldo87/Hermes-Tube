// The HermesTube bar on youtube.com, the parts every surface shares (service worker, content script, popup).
//
// - Keyboard shortcut: the manifest's `commands` key (not a permission). Chrome tells the service worker, which sends
//   `BAR_TOGGLE_MESSAGE` to the YouTube tab the key was pressed in. The person can change the key in
//   chrome://extensions/shortcuts. Only this extension's service worker can send the message: the page cannot.
// - Positions: `BrowserPrefs.bar_position` (synced through Hermes). The bar's local state (block collapsed, dock open)
//   lives in `STORAGE_KEYS.barUi`.
import type { BarPosition, BrowserPrefs, BrowserPrefsPatch } from '../../../shared/api-types'
import type { BarUiState } from '../../../shared/ext-messages'

/** Defaults of `BrowserPrefs`: what an `ExtState` without `prefs` (an older plugin) means. */
export const BROWSER_PREFS_DEFAULTS: BrowserPrefs = {
  bar_position: 'left',
  only_favorites: false,
  home_enabled: false,
  home_replaces_youtube: false,
  updated_at: null
}

/** Name of the manifest command that opens and collapses the bar. */
export const BAR_COMMAND = 'toggle-bar'

/** Message type the service worker sends to the tab for the shortcut (outside `ExtTabCommands`: it has no reply). */
export const BAR_TOGGLE_MESSAGE = 'bar.toggle'

/** The three positions, in the order the settings show them. */
export const BAR_POSITIONS: readonly BarPosition[] = ['left', 'right', 'off']

/** Where Chrome lets the person change extension shortcuts. */
export const SHORTCUTS_URL = 'chrome://extensions/shortcuts'

export const isBarPosition = (v: unknown): v is BarPosition => typeof v === 'string' && (BAR_POSITIONS as readonly string[]).includes(v)

const BOOL_KEYS = ['only_favorites', 'home_enabled', 'home_replaces_youtube'] as const

/** Untrusted preferences (cache, server, older plugin) → always a full `BrowserPrefs`; anything odd = the default. */
export function normalizePrefs(raw: unknown): BrowserPrefs {
  const r = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {}
  const out: BrowserPrefs = { ...BROWSER_PREFS_DEFAULTS }
  if (isBarPosition(r.bar_position)) out.bar_position = r.bar_position
  for (const k of BOOL_KEYS) if (typeof r[k] === 'boolean') out[k] = r[k] as boolean
  out.updated_at = typeof r.updated_at === 'number' && Number.isFinite(r.updated_at) ? r.updated_at : null
  return out
}

/** The more recent of two (by `updated_at`; never written = oldest); a tie keeps `a`. */
export function newerPrefs(a: BrowserPrefs, b: BrowserPrefs | null): BrowserPrefs {
  if (!b) return a
  return (b.updated_at ?? -1) > (a.updated_at ?? -1) ? b : a
}

export function samePrefs(a: BrowserPrefs, b: BrowserPrefs): boolean {
  return a.bar_position === b.bar_position && BOOL_KEYS.every((k) => a[k] === b[k]) && a.updated_at === b.updated_at
}

/** Only the known keys with the right type; `null` when nothing valid is left. */
export function cleanPrefsPatch(raw: unknown): BrowserPrefsPatch | null {
  const r = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {}
  const out: BrowserPrefsPatch = {}
  if (isBarPosition(r.bar_position)) out.bar_position = r.bar_position
  for (const k of BOOL_KEYS) if (typeof r[k] === 'boolean') out[k] = r[k] as boolean
  return Object.keys(out).length ? out : null
}

/** `STORAGE_KEYS.barUi` value (untrusted) → `BarUiState`. */
export function normalizeBarUi(raw: unknown): BarUiState {
  const r = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {}
  return { collapsed: r.collapsed === true, dock_open: r.dock_open === true }
}
