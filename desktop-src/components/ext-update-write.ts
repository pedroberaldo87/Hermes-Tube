// What the extension update (components/ext-update.tsx) sends: the write (`POST /extension/setup`, which also opens the
// browser's Extensions page again) and Disconnect for a browser that did not respond. Each is the person's click; the
// strip never writes or disconnects by itself.
import type { Dispatch, SetStateAction } from 'react'
import type { Device, ExtensionSetupRequest } from '../../shared/api-types'
import { $extUpdateDialog, $extUpdateRun, type ExtUpdateRun, type ShippedExtension, browserAlive, otherFiles } from '../lib/ext-update'
import { invalidateRest, restCall, toApiError } from '../lib/rest'

export interface DisconnectInput {
  setRemoved: Dispatch<SetStateAction<ReadonlySet<string>>>
  setFailed: Dispatch<SetStateAction<string | null>>
  /** The name shown when the browser has none. */
  unnamed: string
}

/** Disconnect: the line goes away at once and comes back, with the error, if the request fails. */
export function disconnectBrowser(d: Device, { setRemoved, setFailed, unnamed }: DisconnectInput): void {
  setFailed(null)
  setRemoved((s) => new Set(s).add(d.id))
  restCall('POST /devices/{id}/revoke', { path: { id: d.id } }).then(
    () => void invalidateRest('GET /devices', 'GET /status'),
    () => {
      setRemoved((s) => {
        const next = new Set(s)
        next.delete(d.id)
        return next
      })
      setFailed(d.name?.trim() || unnamed)
    }
  )
}

export interface SendInput {
  scope: string
  /** The browser whose Extensions page opens (`null`: the backend opens the first one it finds). */
  key: string | null
  /** The browsers that need the update at the moment of the click. */
  outdated: readonly Device[]
  shipped: ShippedExtension | null
}

/** The POST, one at a time across the tabs. `first` = the update itself; otherwise the Extensions page again. */
export function sendSetup(first: boolean, { scope, key, outdated, shipped }: SendInput): void {
  const cur = $extUpdateRun.get()
  const mine = cur?.scope === scope ? cur : null
  if (mine?.busy) return
  // the update itself needs no file manager: the browser already loads this folder
  const body: ExtensionSetupRequest = { open_folder: false }
  if (key) body.browser = key as ExtensionSetupRequest['browser']
  const nowMs = Date.now()
  const alive = first ? outdated.filter((d) => browserAlive(d, nowMs)).map((d) => d.id) : (mine?.alive ?? [])
  $extUpdateRun.set({ scope, busy: true, result: first ? null : (mine?.result ?? null), error: null, at: mine?.at ?? nowMs, alive })
  // the browsers the dialog follows are the outdated ones at the moment of this click; what it says after the write is
  // decided here, once: one of them with other files under the shipped number makes it say "the files"
  const dlg = $extUpdateDialog.get()
  if (first && dlg?.scope === scope && !dlg.done) $extUpdateDialog.set({ ...dlg, ids: outdated.map((d) => d.id), files: outdated.some((d) => otherFiles(d, shipped)) })
  const settle = (patch: Partial<ExtUpdateRun>) => {
    const now = $extUpdateRun.get()
    if (now?.scope === scope) $extUpdateRun.set({ ...now, busy: false, ...patch })
  }
  restCall('POST /extension/setup', { body }).then(
    (out) => {
      // opening the page again answers `unchanged` (the files are there now): what the write did stays the first answer
      const before = $extUpdateRun.get()?.result
      settle(first ? { result: out, at: Date.now() } : { result: before ? { ...out, action: before.action } : out })
      const now = $extUpdateDialog.get()
      if (first && now?.scope === scope && !now.done) $extUpdateDialog.set({ ...now, unchanged: out.action === 'unchanged' })
      void invalidateRest('GET /extension/setup', 'GET /devices')
    },
    (err: unknown) => {
      const api = toApiError(err)
      settle({ error: api.code === 'conflict' && api.reason === 'not_ours' ? 'not_ours' : 'generic' })
      void invalidateRest('GET /extension/setup')
    }
  )
}
