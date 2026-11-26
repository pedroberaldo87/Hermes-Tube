// What the extension update (components/ext-update.tsx) reads and derives: the browsers (`GET /devices`) and their
// pace, the extension folder (`GET /extension/setup`), the click in progress and the open dialog (atoms shared by the
// tabs), and from them the browsers that still need the update, the living ones, the ones that did not respond and the
// one the texts name. It also ends the click and the dialog once every living browser runs the shipped files. No text
// and no write here.
//
// The pace of `GET /devices`: the Reload pace while the dialog is open or, after a write, while a living browser is
// expected to report (lib/ext-update.ts `livingBrowserWaits`); otherwise `DEVICES_RECHECK_MS` (window visible, Hermes
// on this computer), and at once when the count of browsers online changes: a browser that stays online and starts to
// run other files brings the strip by itself, and a browser that did not respond is not read every 2 s for the days
// it stays recent.
import { useValue } from '@hermes/plugin-sdk'
import { type Dispatch, type SetStateAction, useEffect, useRef, useState } from 'react'
import type { Device, ExtensionBrowser, ExtensionSetupStatus } from '../../shared/api-types'
import {
  $extUpdateDialog,
  $extUpdateRun,
  type BrowserUpdateInput,
  type ExtUpdateDialogState,
  type ExtUpdateRun,
  type ShippedExtension,
  DEVICES_RECHECK_MS,
  OTHER_FOLDER_HELP_AFTER_MS,
  RELOAD_POLL_MS,
  browserUpdateState,
  dialogEnd,
  livingBrowserWaits,
  namingOrder,
  outdatedDevices,
  recentDevice,
  shippedOf
} from '../lib/ext-update'
import { maybePluginContext } from '../lib/ctx'
import { useLeader } from '../lib/leader'
import { useRest, useRestScope } from '../lib/rest'
import { $windowVisible, useExtensionSetupStatus, useGatewayPlace, useStatus } from '../lib/status'

export interface ExtUpdateModel {
  /** `restScope()` of this window: a click or a dialog of another connection or profile is not this one's. */
  scope: string
  /** The click in progress (the write and its answer), for this scope. */
  run: ExtUpdateRun | null
  /** The update dialog while it is open, for this scope. */
  open: ExtUpdateDialogState | null
  /** This instance renders the dialog (the tabs may be mounted together: one dialog). */
  leader: boolean
  place: ReturnType<typeof useGatewayPlace>
  /** The browsers, without the ones being disconnected. */
  items: Device[]
  nowMs: number
  setupData: ExtensionSetupStatus | undefined
  /** The extension the plugin ships: its version alone, and with its files. */
  bundled: string | null
  shipped: ShippedExtension | null
  /** Recent browsers that need the update. */
  outdated: Device[]
  input: BrowserUpdateInput
  /** Of those, the ones that hold the update (not `silent`), and the ones that did not respond. */
  live: Device[]
  silent: Device[]
  /** The browsers Hermes found installed. */
  browsers: ExtensionBrowser[]
  /** The browsers the strip and the dialog name, first the one named (lib/ext-update.ts `namingOrder`). */
  named: Device[]
  /** The name of a browser whose disconnect failed. */
  failed: string | null
  setFailed: Dispatch<SetStateAction<string | null>>
  setRemoved: Dispatch<SetStateAction<ReadonlySet<string>>>
}

export function useExtUpdateModel(): ExtUpdateModel {
  const scope = useRestScope()
  const visible = useValue($windowVisible)
  const stored = useValue($extUpdateRun)
  const run = stored && stored.scope === scope ? stored : null
  const storedDialog = useValue($extUpdateDialog)
  const open = storedDialog && storedDialog.scope === scope ? storedDialog : null
  // the tabs may be mounted together (previews): one dialog
  const leader = useLeader('ext-update-dialog')
  const waiting = Boolean(run?.result) && !run?.error
  const place = useGatewayPlace()
  // what the plugin ships, as last read (the pace below is decided before this render reads it again)
  const shippedRef = useRef<ShippedExtension | null>(null)
  // the Reload pace while the dialog is open (a browser disconnected meanwhile closes it: never a false "updated") or,
  // after a write, while a living browser is expected to report (decided on each answer of the list); a browser that
  // did not respond alone gets the slow read. Otherwise a slow read, only with the window visible and Hermes on this
  // computer: a browser that stays online and starts to run other files changes no count (the read stops with the page,
  // when the plugin is unloaded)
  const slow = place.known && !place.remote ? DEVICES_RECHECK_MS : false
  const pace = (data: { items: Device[] } | undefined): number | false => {
    if (!visible) return false
    if (open !== null) return RELOAD_POLL_MS
    if (waiting && run && livingBrowserWaits(data?.items ?? [], shippedRef.current, run.at, Date.now())) return RELOAD_POLL_MS
    return slow
  }
  const devices = useRest('GET /devices', {}, { refetchInterval: pace })
  // Disconnect: the line goes away at once and comes back, with the error, if the request fails
  const [removed, setRemoved] = useState<ReadonlySet<string>>(() => new Set())
  const [failed, setFailed] = useState<string | null>(null)
  const items = (devices.data?.items ?? []).filter((d) => !removed.has(d.id))
  const nowMs = Date.now()
  const nowS = Math.floor(nowMs / 1000)
  // the plugin's version is only worth reading for a recent browser that reports one (`undefined` = an older plugin);
  // not read again on every tab switch (the backend looks for the installed browsers)
  const wanted = items.some((d) => recentDevice(d, nowS) && d.ext_version !== undefined)
  const setup = useExtensionSetupStatus(wanted, 60_000)
  const bundled = setup.data?.bundled_version ?? null
  // what the plugin ships, version and stamp: the browsers are compared with both (by version alone when an older plugin
  // does not answer the stamp)
  const shipped = shippedOf(setup.data)
  shippedRef.current = shipped
  const outdated = outdatedDevices(items, shipped, nowS)

  const input: BrowserUpdateInput = {
    bundled: shipped,
    runAt: waiting && run ? run.at : null,
    // the folder holds the shipped version and its files (`update_available` with the same number: other files)
    folderCurrent: waiting || (bundled !== null && setup.data?.installed_version === bundled && setup.data?.state !== 'update_available'),
    nowMs
  }
  // a browser that did not respond never holds the update: the steps are for the living ones
  const live = outdated.filter((d) => browserUpdateState(d, input) !== 'silent')
  const silent = outdated.filter((d) => browserUpdateState(d, input) === 'silent')
  // the browsers the strip and the dialog name, first the one named: living ones that still need the update, in a fixed
  // order (lib/ext-update.ts `namingOrder`), so a browser that already runs the shipped files is never named
  const browsers = setup.data?.browsers ?? []
  const named = namingOrder(live.length ? live : outdated, browsers)

  // a browser that comes online (or drops) may run another copy: read the list again when the count changes
  const online = useStatus().data?.devices_online
  const lastOnline = useRef(online)
  useEffect(() => {
    if (lastOnline.current !== undefined && online !== undefined && lastOnline.current !== online) void devices.refetch()
    if (online !== undefined) lastOnline.current = online
    // only the count matters
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [online])

  // while it waits, where each browser stands moves with what it said and when: one render per read
  const [, setTick] = useState(0)
  const runAt = run?.at ?? null
  useEffect(() => {
    const left = runAt === null ? -1 : runAt + OTHER_FOLDER_HELP_AFTER_MS - Date.now()
    if (!waiting || left < 0) return undefined
    // scoped timers (cleared on plugin unload/reload/disable), never bare ones
    return maybePluginContext()?.setTimeout(() => setTick((n) => n + 1), left + 1)
  }, [waiting, runAt])
  // only while a living browser waits (a browser that did not respond changes nothing on screen by waiting)
  const ticking = waiting && visible && live.length > 0
  useEffect(() => {
    if (!ticking) return undefined
    return maybePluginContext()?.setInterval(() => setTick((n) => n + 1), RELOAD_POLL_MS)
  }, [ticking])

  // every living browser reports the new version: an open dialog says so and waits for OK (the browsers that did not
  // respond stay listed in it); once no recent browser is outdated at all, the click is over (a later outdated browser
  // starts from the first step)
  const known = devices.data !== undefined && setup.data !== undefined && bundled !== null
  const current = known && live.length === 0
  const settled = known && outdated.length === 0 && run !== null && !run.busy
  const end = current && open !== null && !open.done ? dialogEnd(open.ids, items, shipped) : null
  useEffect(() => {
    if (settled) $extUpdateRun.set(null)
    const now = $extUpdateDialog.get()
    if (end && now?.scope === scope) $extUpdateDialog.set(end === 'updated' ? { ...now, done: true } : null)
  }, [settled, end, scope])

  return {
    scope,
    run,
    open,
    leader,
    place,
    items,
    nowMs,
    setupData: setup.data,
    bundled,
    shipped,
    outdated,
    input,
    live,
    silent,
    browsers,
    named,
    failed,
    setFailed,
    setRemoved
  }
}
