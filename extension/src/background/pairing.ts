// background/pairing — pairing the extension with Hermes (contract/ext-protocol.md).
//
// - `pair.submit {code, name?, host?, port?}`: 6-digit code (only the digits of what was typed/pasted) → the client
//   scans the 10 ports (`EXT_PORTS`), tries only where `pairing_open` and stores `{port, token, device_id}` in
//   `STORAGE_KEYS.connection`. With `port` (address from the popup's "Connect another way" field) it uses only that
//   port and stores the choice in `PAIR_PORT_KEY` (only the field's memory; without `port` = automatic and the memory
//   is erased). With `host` too (Hermes on another computer of the local network: a literal private IPv4 address) it
//   asks only that host and port, the PAKE is bound to that `host:port`, the connection keeps the host, and the
//   field memory is erased (it only remembers a port of this computer).
//   Server errors pass through as they came (`invalid_code` + `details.remaining`, `expired`, `used`, `locked`,
//   `no_active_code`, `ext_endpoint_down`): the popup picks the text from the `code`.
// - Paired: stores the device name (`PAIR_INFO_KEY`), ensures the 30 s alarm (the core also sets it; idempotent)
//   and triggers the first sync (`sync.now {trigger: 'pair'}`, from the sync module; visible tab) a moment later — the popup
//   shows "connected" before the YouTube tab opens. The 6 h alarm belongs to the sync module (it follows the token in `storage.onChanged`).
// - Pairing again replaces the previous pairing: when a token was stored before, `POST /ext/unpair` goes with that
//   old token (only to a port that proves it knows it) once the new pairing succeeded. Best effort, not awaited: it
//   never delays or undoes the new pairing and never touches the new credential (its client keeps the old connection
//   in memory only). Without it the old pairing would stay in Hermes for good, with the same name.
// - `pair.unpair`: `POST /ext/unpair` (best effort) + erases **all** of `chrome.storage.local` (the extension only keeps
//   cache and the non-secret connection fields; nothing carries over from one pairing to the next), the token in the
//   extension origin's IndexedDB (`lib/token-store`, plan B23) and the alarms.
// Never logs or returns the token.
import type { Envelope, ExtRouteKey } from '../../../shared/api-types'
import { ALARMS, STORAGE_KEYS, type ConnectionStatus, type InviteOutcome, type InviteRecord } from '../../../shared/ext-messages'
import { EXT_STATE_ALARM_S, isLoopback, isPrivateIPv4 } from '../../../shared/ids'
import type { BackgroundContext, BackgroundModule } from '../lib/background'
import { ExtClient, chromeConnectionStore, memoryConnectionStore, type StoredConnection } from '../lib/client'
import { fail, ok } from '../lib/envelope'
import { type InviteFile, inviteId, readPackagedInvite } from '../lib/invite'
import { isExtPort } from '../lib/ports'

export const MODULE = 'background/pairing'
export const ROUTES = ['POST /pair/complete', 'POST /pair/invite', 'POST /ext/unpair'] as const satisfies readonly ExtRouteKey[]
export const REAL_ROUTES: readonly ExtRouteKey[] = ROUTES
export const MESSAGES = ['pair.submit', 'pair.invite', 'pair.unpair'] as const

/** Outcomes after which the same invitation is never sent again. */
const FINAL_OUTCOMES: readonly InviteOutcome[] = ['paired', 'refused', 'expired']
/**
 * The longest one invitation attempt may take before it ends as `unreachable` (`timeout`). Each network step has its
 * own limit (`lib/client`) and so does the token store (`lib/token-store`); this one ends an attempt held by anything
 * else, well before Chrome gives up on the event that asked for it (5 minutes).
 */
export const INVITE_DEADLINE_MS = 60_000

/** `{device_name, paired_at}` of the current pairing (the popup shows the name). */
export const PAIR_INFO_KEY = STORAGE_KEYS.pairInfo
/** Port chosen in the popup's "advanced" section (absent = automatic discovery). */
export const PAIR_PORT_KEY = STORAGE_KEYS.pairPort
/** Delay of the first sync after pairing (the popup shows the success before the tab opens). */
export const FIRST_SYNC_DELAY_MS = 1500
export const CODE_LENGTH = 6
/** The server truncates the name to 80. */
const NAME_MAX = 80

export interface PairInfo {
  device_name: string
  /** epoch ms */
  paired_at: number
}

// ------------------------------------------------------------------ pure functions (the popup uses them too)

/** Only the digits 0–9 of the text (pasting "481-516", "481 516", "Code: 481516"), at most 6. */
export function normalizeCode(raw: string): string {
  return (raw ?? '').replace(/[^0-9]/g, '').slice(0, CODE_LENGTH)
}

/** `host` only for Hermes on another computer (a private IPv4 address); absent = this computer. */
export type ParsedAddress = { ok: true; port: number | null; host?: string } | { ok: false }

/**
 * The address typed in "Connect another way": empty = automatic; this computer as `47616`, `127.0.0.1:47616`,
 * `http://127.0.0.1:47616` or `localhost:47616`; or Hermes on another computer of the local network as a literal
 * private IPv4 address with its port (`192.168.4.3:47616`, optionally after `http://`). The port is always one of
 * `EXT_PORTS` (`lib/ports`). Never a name, a public address, `https`, a path, or a form the browser would rewrite into
 * another address (the host is checked as typed, before any URL parsing).
 */
export function parseAddress(raw: string): ParsedAddress {
  const s = (raw ?? '').trim()
  if (!s) return { ok: true, port: null }
  if (/^\d+$/.test(s)) return isExtPort(Number(s)) ? { ok: true, port: Number(s) } : { ok: false }
  const m = /^(?:http:\/\/)?([A-Za-z0-9.-]+):(\d{1,5})\/?$/i.exec(s)
  if (!m || !isExtPort(Number(m[2]))) return { ok: false }
  const host = m[1].toLowerCase()
  const port = Number(m[2])
  if (isLoopback(host)) return { ok: true, port }
  return isPrivateIPv4(host) ? { ok: true, port, host } : { ok: false }
}

/** "Chrome — macOS": the name Hermes shows in the device list. Nothing that identifies the person. */
export function deviceName(nav: { userAgent?: string; brave?: unknown } = globalThis.navigator ?? {}): string {
  const ua = nav.userAgent ?? ''
  const browser = nav.brave ? 'Brave' : / Edg\//.test(ua) ? 'Edge' : / OPR\//.test(ua) ? 'Opera' : / Vivaldi\//.test(ua) ? 'Vivaldi' : 'Chrome'
  const os = /CrOS/.test(ua)
    ? 'ChromeOS'
    : /Mac OS X|Macintosh/.test(ua)
      ? 'macOS'
      : /Windows/.test(ua)
        ? 'Windows'
        : /Android/.test(ua)
          ? 'Android'
          : /Linux/.test(ua)
            ? 'Linux'
            : null
  return os ? `${browser} — ${os}` : browser
}

// ------------------------------------------------------------------ module

export interface PairingOptions {
  firstSyncDelayMs?: number
  deviceName?: () => string
  /** client for a manual port, and the host of Hermes on another computer (tests inject the fake network) */
  clientFor?: (ports: readonly number[], host?: string) => ExtClient
  /** client over the previous pairing, kept in memory only (tests inject the fake network) */
  previousClient?: (conn: StoredConnection) => ExtClient
  /** the invitation in this extension's package (tests inject one) */
  readInvite?: () => Promise<InviteFile | null>
  /** exchange the invitation by itself on install and start-up (tests: off) */
  autoInvite?: boolean
}

export interface InviteResult {
  outcome: InviteOutcome
  reason?: string
}

/** One run of the invitation: its id once the file was read; `over` once it ended (a late step records nothing). */
interface InviteAttempt {
  id: string | null
  over: boolean
}

/**
 * The reason code of an error inside the extension: `internal` and the error's name (`internal:TimeoutError`), never
 * its message.
 */
export function internalReason(e: unknown): string {
  const name = e !== null && typeof e === 'object' ? (e as { name?: unknown }).name : undefined
  return typeof name === 'string' && /^[A-Za-z]{1,40}$/.test(name) ? `internal:${name}` : 'internal'
}

/** The stored pairing, token included (the token is joined from the extension's own store, never from storage.local). */
async function storedConnection(): Promise<StoredConnection | null> {
  return chromeConnectionStore().load()
}

/** Acceptable port in "advanced" (the same predicate as `parseAddress`: a port of `EXT_PORTS`). */
export function isValidPort(v: unknown): v is number {
  return isExtPort(v)
}

async function ensureStateAlarm(): Promise<void> {
  const period = EXT_STATE_ALARM_S / 60
  const existing = await chrome.alarms.get(ALARMS.state)
  if (!existing || existing.periodInMinutes !== period) {
    await chrome.alarms.create(ALARMS.state, { periodInMinutes: period, delayInMinutes: period })
  }
}

export function createPairing(opts: PairingOptions = {}): BackgroundModule {
  const delay = opts.firstSyncDelayMs ?? FIRST_SYNC_DELAY_MS
  const nameOf = opts.deviceName ?? (() => deviceName())
  const clientFor = opts.clientFor ?? ((ports: readonly number[], host?: string) => new ExtClient({ ports, host }))
  const previousClient = opts.previousClient ?? ((conn: StoredConnection) => new ExtClient({ store: memoryConnectionStore(conn) }))
  const readInvite = opts.readInvite ?? (() => readPackagedInvite())

  async function afterPair(
    ctx: BackgroundContext,
    before: StoredConnection | null,
    res: Envelope<ConnectionStatus>,
    name: string
  ): Promise<Envelope<ConnectionStatus>> {
    if (!res.ok) return res
    const info: PairInfo = { device_name: name, paired_at: ctx.now() }
    await chrome.storage.local.set({ [PAIR_INFO_KEY]: info })
    await ensureStateAlarm()
    firstSync(ctx)
    // the new pairing is stored: the old one (same browser, same name) goes away in Hermes
    const after = await storedConnection()
    if (before && before.token !== after?.token) revokePrevious(before)
    return res
  }

  /** The pairing this browser had before the new one: revoked in Hermes (best effort, never awaited by the pairing). */
  function revokePrevious(old: StoredConnection): void {
    void (async () => {
      const res = await previousClient(old).request('POST /ext/unpair')
      if (!res.ok) console.warn('[tube] the previous pairing was not revoked:', res.error.code)
    })().catch(() => undefined)
  }

  /**
   * The invitation in this extension's package, exchanged once for a pairing (no code). Not sent again once it paired,
   * was refused or expired (`STORAGE_KEYS.invite`); one that found nobody is tried again later (the popup opening,
   * the service worker starting) until it expires. Runs one at a time.
   * A pairing this browser kept (Chrome keeps an unpacked extension's storage for the same folder until the extension
   * is removed, so an earlier install's pairing may still be there) does not block it: kept while Hermes accepts it,
   * replaced by the invitation when Hermes refuses it.
   * Every attempt ends with an outcome, recorded when the invitation is known: an error inside the extension, or a step
   * that never answers (`INVITE_DEADLINE_MS`), ends as `unreachable` with a reason code, and the next try runs a new
   * attempt instead of waiting on that one.
   */
  let inviting: Promise<InviteResult> | null = null
  function runInvite(ctx: BackgroundContext): Promise<InviteResult> {
    if (inviting) return inviting
    const attempt: InviteAttempt = { id: null, over: false }
    let timer: ReturnType<typeof setTimeout> | undefined
    const deadline = new Promise<InviteResult>((resolve) => {
      timer = setTimeout(() => resolve(giveUp(ctx, attempt, 'timeout', false)), INVITE_DEADLINE_MS)
    })
    const run = exchangeInvite(ctx, attempt).catch((e: unknown) => giveUp(ctx, attempt, internalReason(e), true))
    const current: Promise<InviteResult> = Promise.race([run, deadline]).finally(() => {
      clearTimeout(timer)
      attempt.over = true
      if (inviting === current) inviting = null
    })
    inviting = current
    return current
  }

  /** The outcome of this attempt, recorded under the invitation's id (never once the attempt is over). */
  async function recordOutcome(ctx: BackgroundContext, attempt: InviteAttempt, outcome: InviteOutcome, reason?: string): Promise<InviteResult> {
    if (attempt.id !== null && !attempt.over) {
      const rec: InviteRecord = { id: attempt.id, outcome, ...(reason ? { reason } : {}), at: ctx.now() }
      await chrome.storage.local.set({ [STORAGE_KEYS.invite]: rec })
    }
    return { outcome, reason }
  }

  /** The attempt failed inside the extension or ran out of time: `unreachable`, logged with its code and recorded. */
  async function giveUp(ctx: BackgroundContext, attempt: InviteAttempt, reason: string, wait: boolean): Promise<InviteResult> {
    console.warn('[tube] the invitation did not reach Hermes:', reason)
    // out of time, the write is not waited for: chrome.storage itself may be what does not answer
    const write = recordOutcome(ctx, attempt, 'unreachable', reason).catch(() => undefined)
    if (wait) await write
    return { outcome: 'unreachable', reason }
  }

  async function exchangeInvite(ctx: BackgroundContext, attempt: InviteAttempt): Promise<InviteResult> {
    const file = await readInvite()
    if (!file) return { outcome: 'none' }
    const id = await inviteId(file.invite)
    attempt.id = id
    const got = await chrome.storage.local.get(STORAGE_KEYS.invite)
    const before = got[STORAGE_KEYS.invite] as InviteRecord | undefined
    if (before?.id === id && FINAL_OUTCOMES.includes(before.outcome)) {
      return { outcome: before.outcome, reason: before.reason }
    }
    const record = (outcome: InviteOutcome, reason?: string) => recordOutcome(ctx, attempt, outcome, reason)
    if (file.expires_at * 1000 <= ctx.now()) return record('expired', 'expired')
    let kept = await storedConnection()
    if (kept) {
      const verdict = await keptPairing(ctx)
      if (verdict === 'keep') return { outcome: 'none' }
      if (verdict === 'gone') kept = null
      // refused: what that pairing left goes now (its state cache, with the language of the Hermes it belonged to,
      // its sync status, its port choice); the connection itself stays until the invitation replaces it
      else await dropLeftovers()
    }
    const name = nameOf().slice(0, NAME_MAX)
    const res = await ctx.client.pairInvite(file.address, file.invite, name)
    if (res.ok) {
      // a refused pairing is not revoked: the Hermes that refused it does not know it anymore
      await afterPair(ctx, null, res, name)
      return record('paired')
    }
    if (res.error.code === 'invite_refused') return record('refused', res.error.reason ?? 'unknown')
    console.warn('[tube] the invitation did not reach Hermes:', res.error.code)
    return record('unreachable', res.error.reason ?? res.error.code)
  }

  /**
   * Does Hermes still accept the pairing this browser kept? One state read (the token goes only to a port that proves
   * it knows it). `refused`: unknown or revoked token, or no port proves it; `gone`: erased meanwhile; anything else
   * (Hermes closed, slow) keeps it.
   */
  async function keptPairing(ctx: BackgroundContext): Promise<'keep' | 'refused' | 'gone'> {
    const res = await ctx.refreshState()
    if (res.ok || res.error.code !== 'unauthorized') return 'keep'
    return res.error.reason === 'unpaired' ? 'gone' : 'refused'
  }

  /** Everything in chrome.storage.local but the connection and the invitation's record (the rest is per pairing). */
  async function dropLeftovers(): Promise<void> {
    const all = await chrome.storage.local.get(null)
    const stale = Object.keys(all).filter((k) => k !== STORAGE_KEYS.connection && k !== STORAGE_KEYS.invite)
    if (stale.length) await chrome.storage.local.remove(stale)
  }

  function firstSync(ctx: BackgroundContext): void {
    setTimeout(() => {
      void ctx.router.dispatch({ type: 'sync.now', payload: { trigger: 'pair' } }).then((res) => {
        if (!res.ok) console.warn('[tube] first sync did not start:', res.error.code)
      })
    }, delay)
  }

  return {
    MODULE,
    ROUTES,
    REAL_ROUTES,
    MESSAGES,
    register(ctx) {
      ctx.router.onEnvelope('pair.submit', async (p) => {
        const code = normalizeCode(String(p?.code ?? ''))
        if (code.length !== CODE_LENGTH) return fail('invalid', 'pairing code must have 6 digits', { details: { field: 'code' } })
        const port = p?.port ?? null
        if (port !== null && !isValidPort(port)) return fail('invalid', 'port must be one of EXT_PORTS', { details: { field: 'port' } })
        const host = p?.host ?? null
        if (host !== null && (port === null || typeof host !== 'string' || !isPrivateIPv4(host))) {
          return fail('invalid', 'host must be a private IPv4 address, with a port', { details: { field: 'host' } })
        }
        const name = (String(p?.name ?? '').trim() || nameOf()).slice(0, NAME_MAX)
        // the choice of a port on this computer is remembered for the field (the parameter is the source of truth)
        if (port === null || host !== null) await chrome.storage.local.remove(PAIR_PORT_KEY)
        else await chrome.storage.local.set({ [PAIR_PORT_KEY]: port })
        const client = port === null ? ctx.client : host !== null ? clientFor([port], host) : clientFor([port])
        const before = await storedConnection()
        return afterPair(ctx, before, await client.pair(code, name), name)
      })

      ctx.router.onEnvelope('pair.invite', async () => ok(await runInvite(ctx)))
      if (opts.autoInvite !== false) {
        // installed (the folder dragged in) or started without a pairing: the invitation, by itself
        const auto = () => void runInvite(ctx).catch(() => undefined)
        chrome.runtime.onInstalled?.addListener((details) => {
          if (details?.reason === 'install' || details?.reason === 'update') auto()
        })
        chrome.runtime.onStartup?.addListener(auto)
      }

      ctx.router.on('pair.unpair', async () => {
        const st = await ctx.client.unpair()
        await Promise.all([chrome.alarms.clear(ALARMS.state), chrome.alarms.clear(ALARMS.sync)])
        await chrome.storage.local.clear()
        return st
      })
    }
  }
}

// `@__PURE__`: the popup imports only the pure functions from here; without the mark the bundler would drag the HTTP client along.
export const pairing: BackgroundModule = /* @__PURE__ */ createPairing()
