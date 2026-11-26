// background/uninstall — removing the extension tells Hermes (contract/ext-protocol.md §3, item 10).
//
// While paired, the browser keeps an address to open after the extension is removed
// (`chrome.runtime.setUninstallURL`): `http://<host>:<port>/ext/uninstalled?d=<device_id>&k=<key>` (the pairing's host:
// `127.0.0.1`, or Hermes on another computer of the local network). The key comes
// from `POST /ext/uninstall-key` (Bearer) and can only disconnect this device; Hermes keeps only its hash, and every
// call replaces it. The key is asked for:
//   - when the service worker starts paired (this module registers on every start);
//   - when the stored connection changes token (a new pairing) or port (Hermes moved to another port);
// and the address is cleared (`setUninstallURL('')`) when the connection goes away (unpairing, "Pair again") or Hermes
// says the token is no longer valid. Best effort: nothing waits for it and a failure keeps the last address.
// The key is never logged and never stored by the extension (only inside the address the browser keeps).
import type { ExtRouteKey } from '../../../shared/api-types'
import { STORAGE_KEYS } from '../../../shared/ext-messages'
import { extBaseUrl } from '../../../shared/ids'
import type { BackgroundContext, BackgroundModule } from '../lib/background'
import { credentialId, type StoredConnection } from '../lib/client'

export const MODULE = 'background/uninstall'
/** `GET /ext/uninstalled` is opened by the browser itself (never requested from here). */
export const ROUTES = ['POST /ext/uninstall-key', 'GET /ext/uninstalled'] as const satisfies readonly ExtRouteKey[]
export const REAL_ROUTES: readonly ExtRouteKey[] = ROUTES
export const MESSAGES = [] as const

/** The address the browser opens after removing the extension (the pairing's host; this computer by default). */
export function uninstallUrl(port: number, deviceId: string, key: string, host?: string): string {
  return `${extBaseUrl(port, host)}/ext/uninstalled?d=${encodeURIComponent(deviceId)}&k=${encodeURIComponent(key)}`
}

function setUninstallUrl(url: string): Promise<void> {
  try {
    const set = chrome.runtime.setUninstallURL as ((url: string) => Promise<void> | void) | undefined
    return Promise.resolve(set?.call(chrome.runtime, url)).catch(() => undefined)
  } catch {
    return Promise.resolve()
  }
}

/**
 * The pairing's non-secret fields (the token stays in the extension's own store). Two of them are compared with
 * `credentialId(a.record) === credentialId(b.record)` once both are read: an older record moved out of storage.local in
 * between is the same pairing.
 */
type Paired = Pick<StoredConnection, 'port' | 'device_id' | 'host'> & { record: unknown }

async function loadConnection(): Promise<Paired | null> {
  const got = await chrome.storage.local.get(STORAGE_KEYS.connection)
  const c = got[STORAGE_KEYS.connection] as StoredConnection | undefined
  return c && credentialId(c) && typeof c.port === 'number' ? { port: c.port, host: c.host, device_id: c.device_id, record: c } : null
}

export function createUninstall(): BackgroundModule {
  return {
    MODULE,
    ROUTES,
    REAL_ROUTES,
    MESSAGES,
    register(ctx: BackgroundContext) {
      let running: Promise<void> | null = null
      let again = false

      /** One request at a time; a change meanwhile asks once more when it ends. */
      function refresh(): void {
        if (running) {
          again = true
          return
        }
        running = (async () => {
          do {
            again = false
            await refreshOnce(ctx)
          } while (again)
        })()
          .catch(() => undefined)
          .finally(() => (running = null))
      }

      chrome.storage.onChanged.addListener((changes, area) => {
        if (area !== 'local' || !(STORAGE_KEYS.connection in changes)) return
        const { oldValue, newValue } = changes[STORAGE_KEYS.connection] as { oldValue?: StoredConnection; newValue?: StoredConnection }
        if (!newValue || !credentialId(newValue)) {
          if (credentialId(oldValue)) void setUninstallUrl('')
          return
        }
        if (
          oldValue &&
          credentialId(oldValue) === credentialId(newValue) &&
          oldValue.port === newValue.port &&
          oldValue.host === newValue.host &&
          oldValue.device_id === newValue.device_id
        )
          return
        refresh()
      })
      // the service worker started (browser start, wake-up for an alarm or a message, reload of the extension)
      refresh()
    }
  }
}

async function refreshOnce(ctx: BackgroundContext): Promise<void> {
  const before = await loadConnection()
  if (!before) return
  const res = await ctx.client.request('POST /ext/uninstall-key')
  const now = await loadConnection()
  // unpaired, paired again or moved to another port meanwhile: this key came from the old one (the change asks again)
  if (!now || credentialId(now.record) !== credentialId(before.record) || now.port !== before.port || now.host !== before.host) return
  if (!res.ok) {
    // the token is no longer valid: there is nothing left for Hermes to disconnect
    if (res.error.code === 'unauthorized' && !res.error.reason) await setUninstallUrl('')
    return
  }
  const key = (res.data as { key?: unknown } | null)?.key
  if (typeof key !== 'string' || !/^[A-Za-z0-9_-]{22,64}$/.test(key)) return
  await setUninstallUrl(uninstallUrl(now.port, now.device_id, key, now.host))
}

// `@__PURE__`: importing `uninstallUrl` elsewhere does not register anything.
export const uninstall: BackgroundModule = /* @__PURE__ */ createUninstall()
