// Why a request to Hermes failed, in the three ways a person can act on (the popup's and the bar's save errors):
// - `unreachable`: nothing answered (Hermes closed, the computer asleep, the port wrong);
// - `plugin_absent`: a Hermes answered, but HermesTube is not installed or is turned off there (the dashboard's
//   `404 {"detail": "Plugin not found"}`, `plugin_disabled`);
// - `unpaired`: Hermes answered and does not know this browser (never paired, or disconnected in Hermes).
// Anything else (a refusal of the value, a busy database) is `other`. Read only from the error the client already has.
import type { ApiError } from '../../../shared/api-types'

export type FailureKind = 'unreachable' | 'plugin_absent' | 'unpaired' | 'other'

const UNREACHABLE = new Set(['ext_endpoint_down', 'timeout'])
const UNPAIRED = new Set(['unauthorized', 'not_paired'])

export function failureKind(err: Pick<ApiError, 'code' | 'reason'> | null | undefined): FailureKind {
  if (!err) return 'other'
  const code = String(err.code)
  if (err.reason === 'plugin_absent' || code === 'plugin_disabled') return 'plugin_absent'
  if (UNPAIRED.has(code) || err.reason === 'not_paired' || err.reason === 'revoked') return 'unpaired'
  if (UNREACHABLE.has(code) || err.reason === 'reconnect_needed') return 'unreachable'
  return 'other'
}

/** The locale key for a failed save: `<base>_unreachable` and so on; `other` keeps `<base>`. */
export function failureKey(base: string, err: Pick<ApiError, 'code' | 'reason'> | null | undefined): string {
  const kind = failureKind(err)
  return kind === 'other' ? base : `${base}_${kind}`
}
