// The ports the extension may reach: only those of `EXT_PORTS` (shared/ids.ts), the range the plugin's own server
// listens on. Discovery, the address typed in the popup's "Connect another way", `pair.submit {port}` and the
// invitation all use this one predicate, so the range has a single source.
import { EXT_PORTS } from '../../../shared/ids'

/** `true` only for an integer that is one of `EXT_PORTS`. */
export function isExtPort(v: unknown): v is number {
  return typeof v === 'number' && Number.isInteger(v) && EXT_PORTS.includes(v)
}
