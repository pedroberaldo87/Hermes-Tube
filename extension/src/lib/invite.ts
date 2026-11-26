// The invitation in the extension package (contract/ext-protocol.md §3 "The invitation").
//
// Hermes puts `<id>-invite.json` at the root of the folder it writes: a single-use ticket and the loopback address of
// that Hermes. The folder only serves the browser on the computer where Hermes runs, so an invitation only ever names
// this computer; a browser on another computer of the local network pairs with the address Hermes shows and the code
// (`background/pairing` `parseAddress`). The service worker reads it from its own package
// (`chrome.runtime.getURL`, no permission needed) and exchanges it once for a normal pairing. Only the shape is
// checked here; the server decides whether the ticket is good.
import { INVITE_FILE } from './package-files'
import { isExtPort } from './ports'

export interface InviteFile {
  invite: string
  /** `http://127.0.0.1:<port>` (the computer of the Hermes that wrote the folder) or `null` (look on this computer) */
  address: string | null
  /** UTC seconds */
  expires_at: number
}

const TICKET = /^inv_[A-Za-z0-9_-]{43}$/
const LOOPBACK = /^http:\/\/127\.0\.0\.1:(\d{2,5})$/

/**
 * The only Hermes address an invitation may carry: loopback with a port of `EXT_PORTS` (`null` = look on this
 * computer). Never another computer's address: the invitation travels inside the folder, which only this computer uses.
 */
export function inviteAddress(raw: unknown): string | null | undefined {
  if (raw === null || raw === undefined) return null
  if (typeof raw !== 'string') return undefined
  const local = LOOPBACK.exec(raw)
  if (!local) return undefined
  const port = Number(local[1])
  return isExtPort(port) ? raw : undefined
}

/** The invitation file's content when it has the expected shape; `null` otherwise. */
export function parseInvite(raw: unknown): InviteFile | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null
  const o = raw as Record<string, unknown>
  if (o.kind !== 'extension-invite' || o.v !== 1) return null
  if (typeof o.invite !== 'string' || !TICKET.test(o.invite)) return null
  if (typeof o.expires_at !== 'number' || !Number.isFinite(o.expires_at)) return null
  const address = inviteAddress(o.address)
  if (address === undefined) return null
  return { invite: o.invite, address, expires_at: o.expires_at }
}

/** Reads the invitation from this extension's own package; `null` when there is none (a build without one). */
export async function readPackagedInvite(fetchImpl: typeof fetch = (i, init) => globalThis.fetch(i, init)): Promise<InviteFile | null> {
  try {
    const res = await fetchImpl(chrome.runtime.getURL(INVITE_FILE), { cache: 'no-store' })
    if (!res.ok) return null
    return parseInvite(await res.json())
  } catch {
    return null
  }
}

/** First 16 hex digits of sha256(ticket): enough to recognize it again, useless to use it. */
export async function inviteId(ticket: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(ticket))
  return [...new Uint8Array(digest)]
    .slice(0, 8)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')
}
