// Where the pairing's Bearer token lives (plan B23): the extension origin's IndexedDB, not chrome.storage.
//
// Why: Chrome lets the extension's content scripts read all of `chrome.storage.local` (and `sync`) by default, and
// the content script runs inside every https://www.youtube.com page's renderer. `chrome.storage.session` is closed to
// content scripts by default, but it is cleared when the browser restarts, and a pairing must survive that.
// `chrome.storage.local.setAccessLevel({accessLevel: 'TRUSTED_CONTEXTS'})` would close `local` too (the API shipped
// for `session` only; the Chrome version that extended it to `local` is not documented, and the manifest's floor is
// 120), but it would also cut the content script off the state cache and the bar's own settings, which it reads
// from `local`. IndexedDB is per origin: the service worker and the popup are
// `chrome-extension://<id>`, the content script's IndexedDB is the page's (https://www.youtube.com), so it cannot open
// this database, and the browser keeps it across restarts until the extension is removed.
//
// The record is `{cred, token}`: `cred` is a random, non-secret id of the token (`newCredentialId`) written next to the
// connection's other fields in `chrome.storage.local`, so listeners there can tell a new pairing from a status change
// without ever seeing the token. A record whose `cred` differs from the one in `local` is stale and never used.

export interface TokenRecord {
  cred: string
  token: string
}

export interface TokenStore {
  get(): Promise<TokenRecord | null>
  set(rec: TokenRecord): Promise<void>
  clear(): Promise<void>
}

/** Records of an older version moved out in this context: their token → the id they got (moving is not a new pairing). */
const moved = new Map<string, string>()

/** The connection store moved an older record's `token` to this store under `cred` (see `credentialId`). */
export function noteMoved(token: string, cred: string): void {
  moved.set(token, cred)
}

/**
 * Non-secret id of the pairing's credential in a `STORAGE_KEYS.connection` value: it changes with every new token, so a
 * listener can tell a new pairing from a status change. A record from an older version still holds its token there
 * (moved out on the next load): the id it gets when moved, once the move happened in this context, else a stand-in
 * built from the token (the service worker's own listeners only). `null` = not paired.
 */
export function credentialId(value: unknown): string | null {
  const c = value as { cred?: unknown; token?: unknown } | null | undefined
  if (!c || typeof c !== 'object') return null
  if (typeof c.cred === 'string' && c.cred) return c.cred
  if (typeof c.token !== 'string' || !c.token) return null
  return moved.get(c.token) ?? `legacy:${c.token}`
}

const DB = 'tube-credential'
const STORE = 'credential'
const KEY = 'pairing'

/**
 * A new non-secret id for a token: 16 random bytes in hex. It says nothing about the token; it only changes when the
 * token does. Only the service worker writes the connection, one operation at a time (`lib/client`).
 */
export function newCredentialId(): string {
  return [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, '0')).join('')
}

/**
 * The longest one operation of the store may take. IndexedDB answers in milliseconds; a request that gets neither a
 * success nor an error (a browser whose storage for this extension is in a bad state) would otherwise hold the
 * connection store's queue of reads and writes, and every pairing step behind it, forever.
 */
export const TOKEN_STORE_DEADLINE_MS = 5_000

/** One operation's connection: kept to close it when the operation ends; one that opens after the end is closed unused. */
interface Slot {
  ended: boolean
  db: IDBDatabase | null
}

/** `op` ended, or a `TimeoutError` once `TOKEN_STORE_DEADLINE_MS` passed (a late answer is then never acted on). */
function bounded<T>(op: (slot: Slot) => Promise<T>): Promise<T> {
  const slot: Slot = { ended: false, db: null }
  let timer: ReturnType<typeof setTimeout> | undefined
  const deadline = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new DOMException('the token store did not answer', 'TimeoutError')), TOKEN_STORE_DEADLINE_MS)
  })
  return Promise.race([op(slot), deadline]).finally(() => {
    clearTimeout(timer)
    slot.ended = true
    closeQuietly(slot.db)
  })
}

function closeQuietly(db: IDBDatabase | null): void {
  try {
    db?.close()
  } catch {
    // already closed
  }
}

export function indexedDbTokenStore(idb?: IDBFactory): TokenStore {
  // one connection per operation, closed when it ends (an open connection would also hold a later version change)
  const open = (slot: Slot) =>
    new Promise<IDBDatabase>((resolve, reject) => {
      const req = (idb ?? indexedDB).open(DB, 1)
      req.onupgradeneeded = () => req.result.createObjectStore(STORE)
      req.onsuccess = () => {
        if (slot.ended) {
          // the operation already ended with an error: a late write or delete would undo a newer one
          closeQuietly(req.result)
          reject(new DOMException('the token store answered too late', 'TimeoutError'))
          return
        }
        slot.db = req.result
        resolve(req.result)
      }
      req.onerror = () => reject(req.error)
    })
  const write = (fn: (s: IDBObjectStore) => void) =>
    bounded(async (slot) => {
      const db = await open(slot)
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(STORE, 'readwrite')
        fn(tx.objectStore(STORE))
        tx.oncomplete = () => resolve()
        tx.onerror = () => reject(tx.error)
        tx.onabort = () => reject(tx.error ?? new DOMException('the token store write was aborted', 'AbortError'))
      })
    })
  return {
    get: () =>
      bounded(async (slot) => {
        const db = await open(slot)
        return new Promise<TokenRecord | null>((resolve, reject) => {
          const req = db.transaction(STORE).objectStore(STORE).get(KEY)
          req.onsuccess = () => {
            const v = req.result as Partial<TokenRecord> | undefined
            resolve(v && typeof v.cred === 'string' && typeof v.token === 'string' && v.token ? { cred: v.cred, token: v.token } : null)
          }
          req.onerror = () => reject(req.error)
        })
      }),
    set: (rec) => write((s) => s.put({ cred: rec.cred, token: rec.token }, KEY)),
    clear: () => write((s) => s.delete(KEY))
  }
}

/** Kept in memory only (a client over a connection that is never stored, and browsers without IndexedDB). */
export function memoryTokenStore(): TokenStore {
  let rec: TokenRecord | null = null
  return {
    get: async () => rec,
    set: async (next) => {
      rec = { ...next }
    },
    clear: async () => {
      rec = null
    }
  }
}

/**
 * The store the extension uses: IndexedDB of the extension origin. Without IndexedDB (only the unit tests' jsdom) the
 * token is kept in memory for this context's lifetime: never in chrome.storage.
 */
export function defaultTokenStore(): TokenStore {
  return typeof indexedDB === 'undefined' ? sharedMemory : indexedDbTokenStore()
}
const sharedMemory = memoryTokenStore()
