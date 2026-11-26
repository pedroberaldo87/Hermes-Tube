// Updating the browser extension from the strip at the top of Subscriptions, Manage and Cleanup: the pure part (which
// browsers count, which browser the click names, which step the strip is on) and the state of the click, kept here so
// the step survives moving between those pages. The strip itself is components/ext-update.tsx.
//
// Nothing here writes or opens anything: only the second click (in the dialog the strip opens) sends
// `POST /extension/setup`.
import { atom } from '@hermes/plugin-sdk'
import type { Device, ExtensionBrowser, ExtensionSetupResult, ExtensionSetupStatus } from '../../shared/api-types'
import { onShellReset } from './lifecycle'

/** A browser counts only if it talked to Hermes this recently: an old pairing nobody uses keeps no strip on. */
export const RECENT_DEVICE_S = 7 * 86_400

/** While the strip waits for Reload, `GET /devices` is read again at this pace (the setup dialog's Reload step uses the
 * same, `LIVE_POLL_MS` in dialogs/onboarding/model.ts), only with the window visible. */
export const RELOAD_POLL_MS = 2_000

/** Otherwise, while the window is visible and Hermes runs on this computer, `GET /devices` is read again at this slow
 * pace: a browser that stays online and starts to run other files changes no count, and is noticed this way. */
export const DEVICES_RECHECK_MS = 60_000

/** After the click, a browser that talked to Hermes and still runs the old copy this long after gets, under the Reload
 * step, the help for the case where Reload was pressed and nothing changed (it loads another folder). The step itself
 * stays: a browser that was not reloaded yet looks exactly the same. */
export const OTHER_FOLDER_HELP_AFTER_MS = 60_000

/** A browser seen this recently is alive (its extension reads the state every 30 s); the device list in the Welcome
 * dialog uses the same window (`ONLINE_WINDOW_S` in dialogs/onboarding/model.ts). */
export const BROWSER_ALIVE_S = 120

/** `N.N.N` → its numbers; anything else → `null`. */
function versionParts(v: string): number[] | null {
  const m = /^(\d{1,5})\.(\d{1,5})\.(\d{1,5})$/.exec(v.trim())
  return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : null
}

/**
 * The browser runs an older extension than the one the plugin ships. `reported`: `GET /devices` `ext_version`
 * (`null` = the extension does not report it, which only extensions older than the report do; `undefined` = a plugin
 * that does not send the field, so nothing is known). `bundled`: `GET /extension/setup` `bundled_version` (`null` =
 * no bundled build). A newer copy in the browser is not "older" (updating the files would go back).
 */
export function olderExtension(reported: string | null | undefined, bundled: string | null | undefined): boolean {
  if (reported === undefined || !bundled) return false
  if (reported === null) return true
  if (reported === bundled) return false
  const a = versionParts(reported)
  const b = versionParts(bundled)
  if (!a || !b) return true
  for (let i = 0; i < 3; i++) if (a[i] !== b[i]) return a[i] < b[i]
  return false
}

/**
 * The extension the plugin ships: `GET /extension/setup` `bundled_version` and `bundled_build` (the build stamp: the hash
 * of its built files, compiled into its service worker). `build: null` = not known (an older plugin that does not answer
 * it, or a build without a stamp): browsers are then compared by version only, as before the stamp. A bare string is a
 * version alone.
 */
export interface ShippedExtension {
  version: string | null
  build: string | null
}
export type Shipped = ShippedExtension | string | null | undefined

const BUILD = /^[0-9a-f]{64}$/

function stampOf(value: unknown): string | null {
  return typeof value === 'string' && BUILD.test(value) && /[^0]/.test(value) ? value : null
}

function shippedParts(s: Shipped): ShippedExtension {
  if (s == null || typeof s === 'string') return { version: s ?? null, build: null }
  return { version: s.version ?? null, build: stampOf(s.build) }
}

/** What the plugin ships, from its `GET /extension/setup` answer (`null` before the answer). */
export function shippedOf(data: Pick<ExtensionSetupStatus, 'bundled_version' | 'bundled_build'> | null | undefined): ShippedExtension | null {
  if (!data) return null
  return { version: data.bundled_version ?? null, build: stampOf(data.bundled_build) }
}

/**
 * The folder Hermes keeps holds the version it ships and its files (`GET /extension/setup`: `installed` at the bundled
 * version; `update_available` with the same number means other files). The write is then done: what a browser that
 * still needs the update has left is Reload.
 */
export function folderHoldsShipped(data: Pick<ExtensionSetupStatus, 'state' | 'bundled_version' | 'installed_version'> | null | undefined): boolean {
  return !!data?.bundled_version && data.installed_version === data.bundled_version && data.state === 'installed'
}

/** What a write put in the folder (`POST /extension/setup`): its version, and its stamp when the plugin says it. */
export function writtenOf(result: Pick<ExtensionSetupResult, 'version' | 'build'>): ShippedExtension {
  return { version: result.version, build: stampOf(result.build) }
}

function sameVersion(a: string, b: string): boolean {
  if (a === b) return true
  const x = versionParts(a)
  const y = versionParts(b)
  return !!x && !!y && x.every((n, i) => n === y[i])
}

/**
 * The one rule for "this browser needs the extension update" (the Devices list, the update strip and its dialog, the
 * setup dialog's Reload step): its version is older than the shipped one (`olderExtension`), or the same and its stamp
 * (`GET /devices` `ext_build`) is not the shipped stamp. A missing stamp counts as different once the plugin knows its
 * own: an extension older than the stamp reports none. A newer version is never asked to go back. Without the shipped
 * stamp (an older plugin), by version only.
 */
export function needsUpdate(d: Pick<Device, 'ext_version' | 'ext_build'>, shipped: Shipped): boolean {
  const { version, build } = shippedParts(shipped)
  if (olderExtension(d.ext_version, version)) return true
  if (!build || !version || typeof d.ext_version !== 'string') return false
  return sameVersion(d.ext_version, version) && d.ext_build !== build
}

/**
 * The browser needs the update while it reports the very version the plugin ships: other files under the same number
 * (another stamp, or none). It is not older, and its extension offers no Update of its own (the extension compares
 * numbers only), so the texts say it does not run the files Hermes ships and the update goes through the dialog.
 */
export function otherFiles(d: Pick<Device, 'ext_version' | 'ext_build'>, shipped: Shipped): boolean {
  return needsUpdate(d, shipped) && !olderExtension(d.ext_version, shippedParts(shipped).version)
}

/**
 * The browser's own extension can update itself: its popup shows Update only when it reports a version, older than the
 * shipped one. An extension that reports no version (the first ones) has no Update, nor one with the shipped number and
 * other files; for those the update goes through the dialog.
 */
export function updatesItself(d: Pick<Device, 'ext_version'>, shipped: Shipped): boolean {
  return typeof d.ext_version === 'string' && olderExtension(d.ext_version, shippedParts(shipped).version)
}

/**
 * The browser runs exactly what a write put in the folder: the same version and, when the write says its stamp, the
 * same stamp (the same number alone does not tell other files apart). Ends the Reload wait (`reloadEnd`).
 */
export function runsWritten(d: Pick<Device, 'ext_version' | 'ext_build'>, written: Shipped): boolean {
  const { version, build } = shippedParts(written)
  if (!version || d.ext_version !== version) return false
  return !build || d.ext_build === build
}

/** Paired, not revoked and seen in the last `RECENT_DEVICE_S` seconds. */
export function recentDevice(d: Device, nowS: number): boolean {
  return d.revoked_at == null && d.last_seen != null && nowS - d.last_seen <= RECENT_DEVICE_S
}

/** The recent browsers that need the update to what the plugin ships (`needsUpdate`), most recently seen first. */
export function outdatedDevices(items: readonly Device[], bundled: Shipped, nowS: number): Device[] {
  return items
    .filter((d) => recentDevice(d, nowS) && needsUpdate(d, bundled))
    .sort((a, b) => (b.last_seen ?? 0) - (a.last_seen ?? 0))
}

/**
 * Where one browser stands in the update, decided by what it said, not by how long it has been:
 *   - `updated`: it reports the version and stamp the plugin ships (or a newer version): `needsUpdate` is false;
 *   - `silent`: the files are already the new ones, it has not talked to Hermes since (since the click, or at all when
 *     the folder was already up to date) and it is not alive now. A browser that is gone for good (removed, profile
 *     deleted) never talks again: the person may disconnect it, never Hermes by itself;
 *   - `waiting`: anything else (before the update, or not reloaded yet). A browser that talked after the files were
 *     written with the old copy stays here however long it takes: Reload not pressed yet and Reload pressed on a copy
 *     loaded from another folder look the same, so nothing is claimed.
 */
export type BrowserUpdateState = 'updated' | 'waiting' | 'silent'

export interface BrowserUpdateInput {
  bundled: Shipped
  /** When the click wrote the files (ms); `null` without a click in this session. */
  runAt: number | null
  /** The folder Hermes keeps already has the version it ships (written now, or before). */
  folderCurrent: boolean
  nowMs: number
}

export function browserUpdateState(d: Device, { bundled, runAt, folderCurrent, nowMs }: BrowserUpdateInput): BrowserUpdateState {
  if (!needsUpdate(d, bundled)) return 'updated'
  const seenMs = d.last_seen == null ? null : d.last_seen * 1000
  if (runAt !== null && seenMs !== null && seenMs > runAt) return 'waiting'
  const alive = browserAlive(d, nowMs)
  if (alive || !folderCurrent) return 'waiting'
  return 'silent'
}

/**
 * After a write (`runAt`), a living browser is expected to report: one of the recent browsers that need the update is
 * not `silent` (it talked after the write, or is alive). Only then, or with the dialog open, is `GET /devices` read at
 * the Reload pace: a browser that did not respond may stay recent for days, and gets only the slow read.
 */
export function livingBrowserWaits(items: readonly Device[], shipped: Shipped, runAt: number, nowMs: number): boolean {
  const input: BrowserUpdateInput = { bundled: shipped, runAt, folderCurrent: true, nowMs }
  return outdatedDevices(items, shipped, Math.floor(nowMs / 1000)).some((d) => browserUpdateState(d, input) !== 'silent')
}

/** One browser of the update dialog: the device and where it stands. */
export interface BrowserRow {
  device: Device
  state: BrowserUpdateState
}

/**
 * The browsers the dialog follows: the ones it was opened for (`ids`) that are still paired, else (no `ids`) the
 * outdated ones; most recently seen first. A disconnected one leaves the list.
 */
export function browserRows(ids: readonly string[] | undefined, items: readonly Device[], outdated: readonly Device[], input: BrowserUpdateInput): BrowserRow[] {
  const list = ids?.length ? items.filter((d) => ids.includes(d.id) && d.revoked_at == null) : [...outdated]
  return list.sort((a, b) => (b.last_seen ?? 0) - (a.last_seen ?? 0)).map((device) => ({ device, state: browserUpdateState(device, input) }))
}

/**
 * How an open update dialog ends once no living browser is outdated (the silent ones never hold it):
 * `updated` when one of the browsers it was opened for runs what the plugin ships (`needsUpdate` false); `gone` when
 * none of them is paired any more; `null` while it still waits (only silent browsers left, none updated: nothing to
 * claim).
 */
export function dialogEnd(ids: readonly string[] | undefined, items: readonly Device[], bundled: Shipped): 'updated' | 'gone' | null {
  if (!ids?.length) return 'updated'
  const mine = items.filter((d) => ids.includes(d.id) && d.revoked_at == null)
  if (!mine.length) return 'gone'
  return mine.some((d) => !needsUpdate(d, bundled)) ? 'updated' : null
}

/**
 * The browser key the click sends: the one the outdated browser names (the extension calls itself "Brave — Linux",
 * "Edge — Windows"…) when Hermes found it installed, else the first browser found (what the setup dialog offers
 * first); `null` without any (the backend then picks by itself).
 */
export function setupBrowserFor(outdated: readonly Device[], browsers: readonly ExtensionBrowser[]): string | null {
  for (const d of outdated) {
    const hit = installedBrowserOf(d, browsers)
    if (hit) return hit.key
  }
  return browsers[0]?.key ?? null
}

/** Browsers whose extension calls itself "Chrome" (it has no name of its own to read). */
const CALLS_ITSELF_CHROME: readonly string[] = ['chromium', 'arc']

/**
 * The installed browser a device names (its name starts with the browser: "Brave — Linux"); `null` if Hermes did not
 * find that browser. A device called "Chrome" where Hermes found no Chrome is the one browser found that calls itself
 * Chrome, when there is exactly one; with two of them nothing is guessed.
 */
export function installedBrowserOf(d: Pick<Device, 'name'>, browsers: readonly ExtensionBrowser[]): ExtensionBrowser | null {
  const word = (d.name ?? '').trim().split(/[\s—-]+/)[0]?.toLowerCase() ?? ''
  const exact = browsers.find((b) => b.key === word)
  if (exact || word !== 'chrome') return exact ?? null
  const alike = browsers.filter((b) => CALLS_ITSELF_CHROME.includes(b.key))
  return alike.length === 1 ? alike[0] : null
}

/**
 * The order in which the strip and its dialog name the browsers that still need the update: a browser Hermes found
 * installed first (its Extensions page can be opened), then the one connected first (`created_at`), then by id. Never
 * by `last_seen`: two living browsers both report every 30 s, so that order would swap the named browser, its sentence
 * and its button at every read.
 */
export function namingOrder(devices: readonly Device[], browsers: readonly ExtensionBrowser[]): Device[] {
  const found = (d: Device) => (installedBrowserOf(d, browsers) ? 0 : 1)
  return [...devices].sort((a, b) => found(a) - found(b) || a.created_at - b.created_at || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
}

// ------------------------------------------------------------------ the click

export type ExtUpdateError = 'generic' | 'not_ours'

export interface ExtUpdateRun {
  /** `restScope()` of the click: another connection or profile starts over. */
  scope: string
  busy: boolean
  /** The answer of the first click (then of "Open the Extensions page", keeping the first click's `action`: what the
   * write did); `null` before it. */
  result: ExtensionSetupResult | null
  error: ExtUpdateError | null
  /** When the files were written (ms); the delay of the other-folder help counts from here. */
  at: number
  /** The browsers that were open at the click (`browserAlive`), by id: only these could have been reloaded right after
   * it, so only these get the other-folder help. */
  alive: readonly string[]
}

/** The browser talked to Hermes in the last `BROWSER_ALIVE_S` seconds: it is open. */
export function browserAlive(d: Pick<Device, 'last_seen'>, nowMs: number): boolean {
  return d.last_seen != null && nowMs - d.last_seen * 1000 <= BROWSER_ALIVE_S * 1000
}

/** The click of the strip, shared by the three pages. */
export const $extUpdateRun = atom<ExtUpdateRun | null>(null)

/** The update dialog the strip opens (`null` = closed). `done`: a browser reported the new version while it was open;
 * it then says so and waits for OK. Kept here so it survives moving between the three pages. */
export interface ExtUpdateDialogState {
  scope: string
  done: boolean
  /** The outdated browsers when it opened: only one of them reporting the new version is "updated"; when none of them
   * is paired any more (disconnected meanwhile), the dialog closes instead. Absent = not known (any end counts). */
  ids?: readonly string[]
  /** It was opened for a browser that reports the shipped number with other files (`otherFiles`): the update changes
   * its files, not its version, and the texts after the write say so. */
  files?: boolean
  /** The write answered `unchanged`: the folder already held the files Hermes ships, nothing was written; the texts
   * after the click say the files are in place, never that Hermes updated them. */
  unchanged?: boolean
}

/**
 * How an open update dialog ends once no recent browser is outdated: `updated` when one of the browsers it was opened
 * for is still paired (it now reports the new version); `gone` when all of them were disconnected meanwhile.
 */
export function updateEnd(ids: readonly string[] | undefined, items: readonly Device[]): 'updated' | 'gone' {
  if (!ids?.length) return 'updated'
  return items.some((d) => ids.includes(d.id) && d.revoked_at == null) ? 'updated' : 'gone'
}

/**
 * The same end for a Reload wait that knows what was written (the setup dialog's Reload step): `ids` are the browsers
 * that did not run it when the files were written. `updated` once one of them, still paired, reports the version written
 * and, when the write said it, its stamp (`runsWritten`; a browser that already ran it proves nothing, and the same
 * number alone never ends it); `gone` once none of them is paired any more; `null` while it waits.
 */
export function reloadEnd(ids: readonly string[], items: readonly Device[], written: Shipped): 'updated' | 'gone' | null {
  if (items.some((d) => ids.includes(d.id) && d.revoked_at == null && runsWritten(d, written))) return 'updated'
  return updateEnd(ids, items) === 'gone' ? 'gone' : null
}

export const $extUpdateDialog = atom<ExtUpdateDialogState | null>(null)

onShellReset(() => {
  $extUpdateRun.set(null)
  $extUpdateDialog.set(null)
})

export type ExtUpdatePhase = 'offer' | 'busy' | 'reload' | 'other_folder' | 'error' | 'not_ours'

export interface ExtUpdatePhaseInput {
  run: ExtUpdateRun | null
  /** The outdated browsers (`outdatedDevices`). */
  outdated: readonly Device[]
  nowMs: number
}

/**
 * Which step the strip is on:
 *   - offer: nothing clicked yet; busy: the POST is on its way; error / not_ours: it failed;
 *   - reload: the files are updated, Reload is left (for as long as a browser still runs the old copy);
 *   - other_folder: the click created the folder (it was not there), so the browser loads the extension from another
 *     folder: a fact, whatever number it reports.
 */
export function extUpdatePhase({ run }: Pick<ExtUpdatePhaseInput, 'run'>): ExtUpdatePhase {
  if (!run) return 'offer'
  if (run.busy && !run.result) return 'busy'
  if (run.error) return run.error === 'not_ours' ? 'not_ours' : 'error'
  if (!run.result) return 'offer'
  if (run.result.action === 'installed') return 'other_folder'
  return 'reload'
}

/**
 * The Reload step also shows, under it, what to do if Reload was pressed and the browser is still listed (it loads
 * another folder): only `OTHER_FOLDER_HELP_AFTER_MS` after the click and once a browser that was open at the click
 * talked to Hermes since then with the old copy. A browser that was closed at the click and opens later was not
 * reloaded yet: it gets the step alone. A condition the person checks, never a claim: a browser not reloaded yet
 * reports the same.
 */
export function otherFolderHelp({ run, outdated, nowMs }: ExtUpdatePhaseInput): boolean {
  if (!run || extUpdatePhase({ run }) !== 'reload') return false
  const talkedSince = outdated.some((d) => run.alive.includes(d.id) && d.last_seen != null && d.last_seen * 1000 > run.at)
  return talkedSince && nowMs - run.at >= OTHER_FOLDER_HELP_AFTER_MS
}
