// Local types of two routes whose generated types (shared/api-types.ts) are refreshed after the merge:
//   GET /network            where the extension server listens and the addresses another computer of this computer's
//                           network dials (`bind` is the stored choice, `listening` what the server does now, `pending`
//                           while the server owner restarts on the new choice, `suggested` the address the routing
//                           table uses toward the rest of the network, listed first; every address stays listed);
//   GET /extension/download the extension as a zip in the envelope (`zip_b64`), saved by the page (Blob + <a download>,
//                           like the backup export).
// Both are read through `restCallLoose`/`useRest` with a cast to these shapes, never to the older generated one.
import type { RestRouteKey } from '../../shared/api-types'
import { restCallLoose } from './rest'

export type NetworkBind = 'loopback' | 'local_network'
export type NetworkReason = '' | 'wsl' | 'unavailable' | 'needs_crypto'

export interface ExtNetwork {
  bind: NetworkBind
  listening: NetworkBind | null
  pending: boolean
  port: number | null
  addresses: Array<{ address: string }>
  /** One of `addresses`, always first in that list; `null` when the server suggested none (or an older server). */
  suggested: string | null
  reason: NetworkReason
}

/** Reads any answer of `GET /network` (also an older one without `listening`/`pending`) as an `ExtNetwork`. */
export function networkOf(raw: unknown): ExtNetwork | undefined {
  if (!raw || typeof raw !== 'object') return undefined
  const r = raw as Partial<ExtNetwork> & { addresses?: unknown }
  const bind: NetworkBind = r.bind === 'local_network' ? 'local_network' : 'loopback'
  const listening = r.listening === 'local_network' || r.listening === 'loopback' ? r.listening : r.listening === null ? null : bind
  const reasons: NetworkReason[] = ['wsl', 'unavailable', 'needs_crypto']
  const reason = reasons.includes(r.reason as NetworkReason) ? (r.reason as NetworkReason) : ''
  const addresses = Array.isArray(r.addresses)
    ? r.addresses.filter((a): a is { address: string } => !!a && typeof (a as { address?: unknown }).address === 'string').map((a) => ({ address: a.address }))
    : []
  const suggested = typeof r.suggested === 'string' && addresses.some((a) => a.address === r.suggested) ? r.suggested : null
  const ordered = suggested === null ? addresses : [...addresses.filter((a) => a.address === suggested), ...addresses.filter((a) => a.address !== suggested)]
  return { bind, listening, pending: r.pending === true, port: typeof r.port === 'number' ? r.port : null, addresses: ordered, suggested, reason }
}

export interface ExtensionDownload {
  file_name: string
  size: number
  sha256: string
  zip_b64: string
}

/** The route of the download (not in the generated route table until the merge). */
export const DOWNLOAD_ROUTE = 'GET /extension/download' as RestRouteKey

/** How long the saved file's object URL lives (the download has started long before). */
const REVOKE_AFTER_MS = 60_000

const ZIP_NAME = /^HermesTube-extension-[0-9]+(?:\.[0-9]+){0,3}\.zip$/

function bytesOf(b64: string): Uint8Array {
  const text = atob(b64)
  const out = new Uint8Array(text.length)
  for (let i = 0; i < text.length; i++) out[i] = text.charCodeAt(i)
  return out
}

/**
 * Reads `GET /extension/download` and hands the zip to the Desktop's own download flow (a detached link of our own;
 * nothing is added to or read from the app's document). Returns the file name. Throws `TubeApiError` when the read
 * fails, and `internal` when the answer is not a zip of the size it says.
 */
export async function downloadExtension(): Promise<string> {
  const data = (await restCallLoose(DOWNLOAD_ROUTE)) as Partial<ExtensionDownload> | null
  const name = typeof data?.file_name === 'string' && ZIP_NAME.test(data.file_name) ? data.file_name : null
  const bytes = typeof data?.zip_b64 === 'string' ? bytesOf(data.zip_b64) : null
  if (!name || !bytes || bytes.length !== data?.size) throw new Error('invalid extension download')
  const blob = new Blob([bytes as BlobPart], { type: 'application/zip' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = name
  link.rel = 'noopener'
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), REVOKE_AFTER_MS)
  return name
}
