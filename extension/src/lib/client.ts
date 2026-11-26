// Typed client for the plugin's own server (contract: contract/ext-protocol.md).
// Only the service worker uses it (web pages and content scripts get "Failed to fetch" on loopback).
//
// - Discovery: `GET /health` on the 10 ports (`EXT_PORTS`) in parallel; keeps the one with `service === PLUGIN_ID`.
//   The same scan with `?seen=pairing` is the pairing screen's hello (`helloPairing`): no credential, no device.
// - Pairing: only where `pairing_open` (trying the wrong server burns an attempt), and **the code is never sent**:
//   PAKE rounds (`lib/pake.ts`); a server that cannot confirm it knows the code (another program on one of the ports)
//   gets no second round. Stores `{port, device_id, paired_at, auth, cred}` in `chrome.storage.local`
//   (`STORAGE_KEYS.connection`) and the token itself in the extension origin's IndexedDB (`lib/token-store`, plan B23:
//   out of the youtube.com content script's reach). Never logs the token.
// - Request: before anything goes to a port, that port proves it knows the token (`GET /health?device=&nonce=` →
//   `proof`, remembered for `VERIFY_TTL_MS`, forgotten when the port stops answering). Requests that start together
//   share one proof; our service answering late or without the proof is asked once more (`PROOF_RETRY_MS`) before
//   the request is held back. The proof also covers the channel session the same answer announces (`lib/channel.ts`,
//   v2, contract/ext-protocol.md §4.1): the request then leaves sealed, without the token. The Bearer header goes
//   only to this computer, for a pairing that never had a sealed exchange (a server without the channel). Once a connection has had one
//   sealed exchange it is marked `channel: 2`, and from then on (and always off loopback) it never sends Bearer: a
//   `/health` without a channel is `server_unverified`, and a 2xx in clear on an authenticated route is `internal`.
//   A 401 of the channel (a Hermes restart kills every session) drops the channel and the proof of that address,
//   proves again and repeats the request once.
//   Connection refused, 401 or no proof → scan again; the token goes only to another port of the service that proves
//   it (another profile may have taken the old port); found → store the new port. No proof anywhere → `unauthorized`
//   (`reason: server_unverified`). Nobody answers → `ext_endpoint_down` + "open Hermes to reconnect" (`reconnect_needed`).
// - Hermes on this computer (`127.0.0.1`, the default) or on another computer of the local network (`host`: a literal
//   private IPv4 address, typed with its port in the popup and paired with the code). A pairing elsewhere is asked
//   only at its own host and port: no scan of this computer's ports. A stored connection that names any other address
//   (a public address, a name, or the `base` a withdrawn build left) is not a pairing: `load()` erases it and its
//   token, and the extension shows "not connected".
// - Decides by the body (envelope), not the HTTP status. A response outside the envelope → `internal`.
import type { ApiError, Envelope, ErrorCode, ExtRoutes, HealthResponse, PairedDevice } from '../../../shared/api-types'
import type { ConnectionState, ConnectionStatus } from '../../../shared/ext-messages'
import { STORAGE_KEYS } from '../../../shared/ext-messages'
import { EXT_HOST, EXT_PORTS, MESSAGE_KEYS, PLUGIN_ID, extBaseUrl, isLoopback, isPrivateIPv4 } from '../../../shared/ids'
import { fail, isEnvelope, ok } from './envelope'
import { t } from './i18n'
import {
  authTag,
  COUNTER_HEADER,
  DEVICE_HEADER,
  CHANNEL_VERSION,
  deriveKeys,
  type Keys,
  MAX_COUNTER,
  openSealedToken,
  openWith,
  sealWith,
  SEALED_HEADER,
  SEALED_VALUE,
  SESSION_HEADER,
  SESSION_RE,
  signedText,
  TAG_HEADER,
} from './channel'
import { clientFinish, clientStart, confirmOf, newNonce, sameHex, serverProof } from './pake'
import type { AuthedRouteKey } from './routes'
import { type TokenStore, defaultTokenStore, newCredentialId, noteMoved } from './token-store'

export { credentialId } from './token-store'

/** Status persisted alongside the connection (the service worker dies and respawns; the popup reads it from here). */
export interface PersistedStatus {
  state: ConnectionState
  last_ok_at: number | null
  error: ApiError | null
}

/**
 * The connection as the client uses it. In `STORAGE_KEYS.connection` (chrome.storage.local) it is kept **without**
 * `token` (`StoredRecord`): the token is in `lib/token-store`, joined back by `chromeConnectionStore().load()`.
 */
export interface StoredConnection {
  port: number
  /** a private IPv4 address of another computer of the local network; absent = this computer (`127.0.0.1`) */
  host?: string
  token: string
  device_id: string
  paired_at: number
  /** `pake1`: paired without sending the code; `invite1`: paired with the invitation in the extension package (absent on
   * pairings made before; they keep working) */
  auth?: 'pake1' | 'invite1'
  /** `2`: this pairing has had a sealed exchange (channel v2); from then on it never falls back to Bearer */
  channel?: 2
  status?: PersistedStatus
}

/** What `chrome.storage.local` holds: the connection without its token, plus the non-secret id of that token. */
export type StoredRecord = Omit<StoredConnection, 'token'> & { cred: string }

/** How long a port's proof is trusted before it is asked again. */
export const VERIFY_TTL_MS = 60_000
/**
 * Our own server that did not prove itself right now (its answer came too late, or without the proof while its
 * database was busy) is asked once more after this long before the token is held back. A wrong proof is never asked
 * again.
 */
export const PROOF_RETRY_MS = 250

export interface ConnectionStore {
  load(): Promise<StoredConnection | null>
  save(conn: StoredConnection): Promise<void>
  /** erases the credential and the state cache */
  clear(): Promise<void>
}

/** The connection store's reads and writes, one at a time in this context (an old record is moved only once). */
let storeChain: Promise<unknown> = Promise.resolve()
function serial<T>(fn: () => Promise<T>): Promise<T> {
  const run = storeChain.then(fn, fn)
  storeChain = run.catch(() => undefined)
  return run
}

/**
 * The connection in `chrome.storage.local` (non-secret fields and `cred`) joined with its token from `tokens` (plan
 * B23). A record an older version left with its token inside is moved on load: the token goes to `tokens` first, then
 * the record is rewritten without it.
 */
export function chromeConnectionStore(tokens: TokenStore = defaultTokenStore()): ConnectionStore {
  /** `base`: the address field a withdrawn build kept for a Hermes elsewhere; read only to drop it. */
  async function readRecord(): Promise<(Partial<StoredRecord> & { token?: unknown; base?: unknown }) | null> {
    const got = await chrome.storage.local.get(STORAGE_KEYS.connection)
    const c = got[STORAGE_KEYS.connection] as (Partial<StoredRecord> & { token?: unknown; base?: unknown }) | undefined
    return c && typeof c === 'object' && typeof c.port === 'number' ? c : null
  }
  /** the token in `tokens` (same token: same id; a new one: a new id, stored first), then the record without it */
  async function write(conn: StoredConnection): Promise<void> {
    const held = await tokens.get().catch(() => null)
    let cred = held && held.token === conn.token ? held.cred : null
    if (!cred) {
      cred = newCredentialId()
      await tokens.set({ cred, token: conn.token })
    }
    const { token: _token, cred: _old, ...rest } = conn as StoredConnection & { cred?: unknown }
    const rec: StoredRecord = { ...rest, cred }
    await chrome.storage.local.set({ [STORAGE_KEYS.connection]: rec })
  }
  return {
    load: () =>
      serial(async () => {
        const rec = await readRecord()
        if (!rec) return null
        if (!storableHost(rec.host) || (rec.base !== undefined && rec.base !== extBaseUrl(Number(rec.port), hostOf(rec)))) {
          // neither this computer nor a private address of the local network (or a withdrawn build's `base`): not a
          // pairing; it goes, with its token and the cache
          await chrome.storage.local.clear()
          await tokens.clear().catch(() => undefined)
          return null
        }
        if (typeof rec.token === 'string' && rec.token) {
          // an older version's record: the token leaves chrome.storage.local (the listeners of storage.local see the
          // same pairing before and after the move)
          const { cred: _cred, base: _base, ...old } = rec
          const conn = { ...old, token: rec.token } as StoredConnection
          const cred = newCredentialId()
          noteMoved(rec.token, cred)
          await tokens.set({ cred, token: rec.token })
          // unpaired meanwhile (storage.local cleared): the move does not bring the pairing back
          if ((await readRecord())?.token !== rec.token) {
            await tokens.clear().catch(() => undefined)
            return null
          }
          await write(conn)
          return conn
        }
        if (typeof rec.cred !== 'string' || !rec.cred) return null
        const held = await tokens.get().catch(() => null)
        if (!held || held.cred !== rec.cred) return null
        const { cred: _cred, base: _base, ...rest } = rec
        return { ...(rest as Omit<StoredConnection, 'token'>), token: held.token }
      }),
    save: (conn) => serial(() => write(conn)),
    clear: () =>
      serial(async () => {
        await chrome.storage.local.remove([STORAGE_KEYS.connection, STORAGE_KEYS.stateCache])
        await tokens.clear().catch(() => undefined)
      })
  }
}

/**
 * A connection kept only in memory: a client over it never reads or writes `chrome.storage` (the request that revokes
 * the previous pairing after a new one, `background/pairing`).
 */
export function memoryConnectionStore(initial: StoredConnection | null): ConnectionStore {
  let conn = initial
  return {
    async load() {
      return conn
    },
    async save(next) {
      conn = next
    },
    async clear() {
      conn = null
    }
  }
}

export interface DiscoveredServer {
  port: number
  /** where it answered: `127.0.0.1`, or the host of a pairing on another computer */
  host: string
  health: HealthResponse
}

export interface ClientOptions {
  fetch?: typeof fetch
  store?: ConnectionStore
  ports?: readonly number[]
  /** where `pair()` looks: a private IPv4 address of another computer (with `ports` = the typed port); default this
   * computer */
  host?: string
  /** per port, during the scan (measured: 10 ports in ~20 ms) */
  healthTimeoutMs?: number
  requestTimeoutMs?: number
  /** wait before the second proof ask (`PROOF_RETRY_MS`; tests make it short) */
  proofRetryMs?: number
  now?: () => number
}

type Route<K extends keyof ExtRoutes> = ExtRoutes[K]
type PathArg<K extends AuthedRouteKey> = Route<K>['path'] extends Record<string, never> ? { path?: undefined } : { path: Route<K>['path'] }
type BodyArg<K extends AuthedRouteKey> = [Route<K>['body']] extends [never] ? { body?: undefined } : { body: Route<K>['body'] }
type QueryArg<K extends AuthedRouteKey> = Route<K>['query'] extends Record<string, never>
  ? { query?: undefined }
  : { query?: { [P in keyof Route<K>['query']]?: Route<K>['query'][P] | null } }
export type RequestParams<K extends AuthedRouteKey> = PathArg<K> & BodyArg<K> & QueryArg<K>
type RequestArgs<K extends AuthedRouteKey> = object extends RequestParams<K> ? [params?: RequestParams<K>] : [params: RequestParams<K>]

type Attempt =
  | { kind: 'refused' }
  | { kind: 'timeout' }
  /** a channel answer that does not open, or a 2xx in clear to a sealed request: never trusted */
  | { kind: 'broken' }
  | {
      kind: 'response'
      status: number
      envelope: Envelope<unknown> | null
      raw?: unknown
      /** the answer came sealed (channel v2) */
      sealed?: boolean
      /** the gate refused the sealed request (`401` in clear): a dead session, or a device it no longer knows */
      channelRefused?: boolean
    }

/** The sealed channel of one address: the session its last proven `/health` announced, counters from zero. */
interface Channel {
  token: string
  device: string
  session: string
  keys: Keys
  out: number
}

/** `http://127.0.0.1:…`, `http://localhost:…`, `http://[::1]:…` */
export function isLoopbackBase(base: string): boolean {
  try {
    const host = new URL(base).hostname
    return host === 'localhost' || host === '[::1]' || /^127\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(host)
  } catch {
    return false
  }
}

/** `{"detail": "Plugin not found"}`: what a Hermes answers for a plugin it does not have. */
export function pluginNotFound(raw: unknown): boolean {
  const detail = raw && typeof raw === 'object' ? (raw as { detail?: unknown }).detail : undefined
  return typeof detail === 'string' && /plugin not found/i.test(detail)
}

/** `absent`: the Hermes at that address answered that it has no HermesTube (`404 Plugin not found`). */
type Proven = 'ok' | 'refused' | 'timeout' | 'unverified' | 'absent'
/** One proof ask: `missing` = our service answered, without a proof (busy database, or a device revoked in Hermes). */
type ProofAnswer = Proven | 'missing'

/** Errors answered by the transport before the handler: the token was not checked. */
const TRANSPORT_ERRORS = new Set<ErrorCode>(['origin_forbidden', 'origin_required', 'origin_mismatch', 'host_forbidden', 'plugin_disabled', 'internal'])
/** Writes `last_ok_at` to storage at most once a minute (the rest of the status only when it changes). */
const PERSIST_OK_EVERY_MS = 60_000

const is401 = (a: Attempt): boolean =>
  a.kind === 'response' &&
  (a.envelope ? !a.envelope.ok && a.envelope.error.code === 'unauthorized' : a.status === 401)

export class ExtClient {
  private readonly fetchImpl: typeof fetch
  private readonly store: ConnectionStore
  private readonly ports: readonly number[]
  private readonly host: string
  private readonly healthTimeoutMs: number
  private readonly requestTimeoutMs: number
  private readonly proofRetryMs: number
  private readonly now: () => number
  private lastEmitted: ConnectionState | null = null
  /** port address → until when its proof is trusted (memory of this service-worker lifetime only) */
  private readonly verified = new Map<string, number>()
  /** port address → the proof being asked now, shared by the requests that start meanwhile (for one token) */
  private readonly proving = new Map<string, { token: string; result: Promise<Proven> }>()
  /** address → its sealed channel, or `none` when its proven `/health` announced no channel */
  private readonly channels = new Map<string, Channel | 'none'>()
  private readonly listeners = new Set<(s: ConnectionStatus) => void>()

  constructor(opts: ClientOptions = {}) {
    this.fetchImpl = opts.fetch ?? ((input, init) => globalThis.fetch(input, init))
    this.store = opts.store ?? chromeConnectionStore()
    this.ports = opts.ports ?? EXT_PORTS
    this.host = opts.host ?? EXT_HOST
    this.healthTimeoutMs = opts.healthTimeoutMs ?? 800
    this.requestTimeoutMs = opts.requestTimeoutMs ?? 10_000
    this.proofRetryMs = opts.proofRetryMs ?? PROOF_RETRY_MS
    this.now = opts.now ?? (() => Date.now())
  }

  // ---------------------------------------------------------------- discovery

  /** `GET /health` on one port (no auth); `null` if it does not answer or is not a valid envelope. */
  async health(port: number, host: string = EXT_HOST): Promise<HealthResponse | null> {
    const a = await this.send(extBaseUrl(port, host), 'GET', '/health', {}, this.healthTimeoutMs)
    if (a.kind !== 'response' || !a.envelope?.ok) return null
    const d = a.envelope.data as Partial<HealthResponse> | null
    if (!d || typeof d.service !== 'string') return null
    return { service: d.service, instance: String(d.instance ?? ''), pairing_open: d.pairing_open === true }
  }

  /**
   * Scans the ports in parallel and returns those of our service, in port order. `at` = where to look; without it,
   * this computer's ports, unless the stored pairing is with Hermes on another computer: then only its host and port
   * (this computer's ports are never asked for a pairing that lives elsewhere).
   */
  async discover(at?: { host: string; ports: readonly number[] }): Promise<DiscoveredServer[]> {
    const where = at ?? (await this.scanTarget())
    const all = await Promise.all(
      where.ports.map(async (port) => ({ port, host: where.host, health: await this.health(port, where.host) }))
    )
    return all.filter((s): s is DiscoveredServer => s.health?.service === PLUGIN_ID)
  }

  private async scanTarget(): Promise<{ host: string; ports: readonly number[] }> {
    if (!isLoopback(this.host)) return { host: this.host, ports: this.ports }
    const conn = await this.store.load().catch(() => null)
    const host = conn ? hostOf(conn) : EXT_HOST
    return isLoopback(host) ? { host: EXT_HOST, ports: this.ports } : { host, ports: [conn!.port] }
  }

  /**
   * The pairing screen is open (first-load tab, or the popup while not paired): one parallel `GET /health?seen=pairing`
   * on the ports, like the discovery scan — no credential, no device, nothing about the person. Hermes records only the
   * instant, and only while a code is active, so its welcome dialog can move to the code step by itself.
   * `sent` = a server of ours had a code open; `closed` = ours answered without one; `none` = no server of ours yet.
   */
  async helloPairing(): Promise<'sent' | 'closed' | 'none'> {
    const answers = await Promise.all(
      this.ports.map(async (port) => {
        const a = await this.send(extBaseUrl(port), 'GET', '/health?seen=pairing', {}, this.healthTimeoutMs)
        const d = (a.kind === 'response' && a.envelope?.ok ? a.envelope.data : null) as Partial<HealthResponse> | null
        return d?.service === PLUGIN_ID ? (d.pairing_open === true ? 'sent' : 'closed') : 'none'
      })
    )
    return answers.includes('sent') ? 'sent' : answers.includes('closed') ? 'closed' : 'none'
  }

  // ---------------------------------------------------------------- pairing

  /** 6-digit code → token. Tries only the servers with `pairing_open`. */
  async pair(code: string, name = 'Chrome'): Promise<Envelope<ConnectionStatus>> {
    const clean = code.trim()
    if (!/^\d{6}$/.test(clean)) return fail('invalid', 'pairing code must have 6 digits', { details: { field: 'code' } })
    const servers = await this.discover({ host: this.host, ports: this.ports })
    if (servers.length === 0) return this.reconnectError()
    const open = servers.filter((s) => s.health.pairing_open)
    if (open.length === 0) return fail('no_active_code', 'no active pairing code in Hermes')
    let last: Envelope<ConnectionStatus> = fail('no_active_code', 'no active pairing code in Hermes')
    for (const s of open) {
      const res = await this.pakePair(extBaseUrl(s.port, s.host), s.port, clean, name)
      if (res.ok) return this.paired(res.data, s.port, 'pake1', s.host)
      last = res as Envelope<ConnectionStatus>
    }
    return last
  }

  /**
   * The invitation in the extension package (`POST /pair/invite`): sent once per server, never to anything that is not
   * our service. `address` = a loopback `http://127.0.0.1:<port>` (tried first) or `null`; the other ports of ours are tried in turn
   * while they answer `invite_refused` `unknown` (another profile).
   */
  async pairInvite(address: string | null, invite: string, name = 'Chrome'): Promise<Envelope<ConnectionStatus>> {
    const json = { 'Content-Type': 'application/json' }
    const exchange = async (base: string): Promise<Envelope<PairedDevice>> => {
      // the invitation answers the token in clear, so it only ever goes to this computer
      if (!isLoopbackBase(base)) return fail('invalid', t('common', 'invalid_response'))
      const a = await this.send(base, 'POST', '/pair/invite', json, this.requestTimeoutMs, { invite, name })
      if (a.kind === 'response' && a.envelope?.ok) {
        const paired = a.envelope.data as PairedDevice
        if (paired && typeof paired.token === 'string' && typeof paired.device?.id === 'string') return ok(paired)
        return fail('internal', t('common', 'invalid_response'))
      }
      return this.attemptError(a)
    }
    let hinted: number | null = null
    try {
      const port = address ? Number(new URL(address).port) : NaN
      if (Number.isInteger(port) && port > 0 && (await this.health(port))?.service === PLUGIN_ID) hinted = port
    } catch {
      hinted = null
    }
    let last: Envelope<ConnectionStatus> | null = null
    const tryPort = async (port: number): Promise<Envelope<ConnectionStatus> | null> => {
      const res = await exchange(extBaseUrl(port))
      if (res.ok) return this.paired(res.data, port, 'invite1')
      last = res as Envelope<ConnectionStatus>
      // another profile on this computer does not know it: the next server of ours may
      return res.error.code === 'invite_refused' && res.error.reason === 'unknown' ? null : last
    }
    if (hinted !== null) {
      const done = await tryPort(hinted)
      if (done) return done
    }
    for (const s of await this.discover()) {
      if (s.port === hinted) continue
      const done = await tryPort(s.port)
      if (done) return done
    }
    return last ?? this.reconnectError()
  }

  private async paired(
    paired: PairedDevice & { sealed?: boolean },
    port: number,
    auth: StoredConnection['auth'] = 'pake1',
    host: string = EXT_HOST
  ): Promise<Envelope<ConnectionStatus>> {
    const conn: StoredConnection = {
      port,
      ...(isLoopback(host) ? {} : { host }),
      token: paired.token,
      device_id: paired.device.id,
      paired_at: this.now(),
      auth,
      // the token came sealed: this server speaks the channel v2, so this pairing never falls back to Bearer
      ...(paired.sealed ? { channel: 2 as const } : {}),
      status: { state: 'connected', last_ok_at: this.now(), error: null }
    }
    await this.store.save(conn)
    this.verified.set(extBaseUrl(port, hostOf(conn)), this.now() + VERIFY_TTL_MS)
    const st = this.toStatus(conn)
    this.emit(st)
    return ok(st)
  }

  /**
   * Both PAKE rounds at one address. The code itself never leaves; round 2 only after the server confirmed, and its
   * answer carries the token sealed with the SPAKE2 key (`sealed_token`), opened here. A token in clear is taken only
   * from this computer (a server without the cipher); off loopback it is refused.
   */
  private async pakePair(
    base: string,
    port: number,
    code: string,
    name: string,
  ): Promise<Envelope<PairedDevice & { sealed?: boolean }>> {
    const json = { 'Content-Type': 'application/json' }
    const start = await clientStart(code)
    const a1 = await this.send(base, 'POST', '/pair/complete', json, this.requestTimeoutMs, { name, pake: { x: start.xHex } })
    if (a1.kind !== 'response' || !a1.envelope?.ok) {
      // a server from before the PAKE answers `invalid` (it wants `code`): never fall back to sending the code
      if (a1.kind === 'response' && a1.envelope && !a1.envelope.ok && a1.envelope.error.code === 'invalid') {
        return fail('invalid', t('common', 'server_outdated'), { reason: 'server_outdated' })
      }
      return this.attemptError(a1)
    }
    const pake = (a1.envelope.data as { pake?: { session?: unknown; y?: unknown; confirm?: unknown; remaining?: unknown } } | null)?.pake
    const authority = new URL(base).host
    const key = pake && typeof pake.session === 'string' ? await clientFinish(code, start, pake.y, pake.confirm, authority) : null
    if (!key || !pake) {
      // a typo in the code and a program that is not Hermes look the same from here: nothing more is sent
      const remaining = pake?.remaining
      if (typeof remaining === 'number' && Number.isInteger(remaining) && remaining >= 0 && remaining < 5) {
        return fail('invalid_code', t('common', 'code_mismatch'), { reason: 'server_unverified', details: { remaining } })
      }
      return fail('unauthorized', t('common', 'server_unverified'), { reason: 'server_unverified' })
    }
    const a2 = await this.send(base, 'POST', '/pair/complete', json, this.requestTimeoutMs, {
      name,
      pake: { session: pake.session, confirm: await confirmOf(key, 'client') }
    })
    if (a2.kind === 'response' && a2.envelope?.ok) {
      const got = a2.envelope.data as { device?: PairedDevice['device']; sealed_token?: unknown; token?: unknown } | null
      const device = got?.device
      if (!got || !device || typeof device.id !== 'string') return fail('internal', t('common', 'invalid_response'))
      if (typeof got.sealed_token === 'string') {
        try {
          return ok({ device, token: await openSealedToken(key, device.id, got.sealed_token), sealed: true })
        } catch {
          return fail('internal', t('common', 'invalid_response'))
        }
      }
      if (typeof got.token === 'string' && isLoopbackBase(base)) return ok({ device, token: got.token })
      return fail('invalid', t('common', 'server_outdated'), { reason: 'server_outdated' })
    }
    return this.attemptError(a2)
  }

  /**
   * Does `port` prove it knows this pairing's token? (`GET /health?device=&nonce=`; no token is sent.) Requests that
   * start while a proof of the same port and token is being asked wait for that one (a service worker that just
   * started gets several at once). Our service answering too late or without the proof is asked once more; a wrong
   * proof, or something that is not our service, is not.
   */
  private proves(conn: StoredConnection, port: number, base: string = extBaseUrl(port)): Promise<Proven> {
    const until = this.verified.get(base)
    // proven, and the channel of that answer is known (a pairing proves the server, but brings no session)
    if (until !== undefined && until > this.now() && this.channelOf(conn, base) !== undefined) return Promise.resolve('ok')
    const going = this.proving.get(base)
    if (going && going.token === conn.token) return going.result
    const entry = {
      token: conn.token,
      result: (async (): Promise<Proven> => {
        let answer = await this.proveOnce(conn, port, base)
        if (answer === 'timeout' || answer === 'missing') {
          await new Promise((r) => setTimeout(r, this.proofRetryMs))
          answer = await this.proveOnce(conn, port, base)
        }
        return answer === 'missing' ? 'unverified' : answer
      })().finally(() => {
        if (this.proving.get(base) === entry) this.proving.delete(base)
      })
    }
    this.proving.set(base, entry)
    return entry.result
  }

  /** The channel state of `base` for this pairing: a channel, `none` (proven without one) or unknown. */
  private channelOf(conn: StoredConnection, base: string): Channel | 'none' | undefined {
    const ch = this.channels.get(base)
    if (ch === undefined || ch === 'none') return ch
    return ch.token === conn.token && ch.device === conn.device_id ? ch : undefined
  }

  /** The session a `/health` answer announces, if it is a v2 one; `''` otherwise. */
  private static sessionOf(health: { channel?: unknown } | null): string {
    const ch = health?.channel as { v?: unknown; nonce?: unknown } | undefined
    return ch && ch.v === CHANNEL_VERSION && typeof ch.nonce === 'string' && SESSION_RE.test(ch.nonce) ? ch.nonce : ''
  }

  /** Arms the channel of `base` from a proven health answer (a new session: new keys, counters from zero). */
  private async armChannel(conn: StoredConnection, base: string, session: string): Promise<void> {
    if (!session) {
      this.channels.set(base, 'none')
      return
    }
    const current = this.channelOf(conn, base)
    if (current && current !== 'none' && current.session === session) return
    this.channels.set(base, {
      token: conn.token,
      device: conn.device_id ?? '',
      session,
      keys: await deriveKeys(conn.token, session),
      out: 0,
    })
  }

  /** Forgets the proof and the channel of `base` (only `failed`'s, when given: a newer one stays). */
  private forget(base: string, failed?: Channel | 'none'): void {
    if (failed !== undefined && this.channels.get(base) !== failed) return
    this.verified.delete(base)
    this.channels.delete(base)
  }

  /** This pairing must never send Bearer to `base`: it has had a sealed exchange, or `base` is not this computer. */
  private mustSeal(conn: StoredConnection, base: string): boolean {
    return conn.channel === 2 || !isLoopbackBase(base)
  }

  private async proveOnce(conn: StoredConnection, port: number, base: string): Promise<ProofAnswer> {
    const nonce = newNonce()
    const path = `/health?device=${encodeURIComponent(conn.device_id ?? '')}&nonce=${nonce}`
    const a = await this.send(base, 'GET', path, {}, this.healthTimeoutMs)
    if (a.kind === 'refused' || a.kind === 'timeout') {
      this.forget(base)
      return a.kind
    }
    if (a.kind === 'broken') {
      this.forget(base)
      return 'unverified'
    }
    if (!a.envelope && a.status === 404 && pluginNotFound(a.raw)) {
      this.forget(base)
      return 'absent'
    }
    const data = (a.envelope?.ok ? a.envelope.data : null) as
      | (Omit<Partial<HealthResponse>, 'channel'> & { service?: unknown; proof?: unknown; channel?: unknown })
      | null
    // the proof covers the session of this same answer: a channel stripped or swapped on the way does not prove
    const session = ExtClient.sessionOf(data)
    if (data?.service === PLUGIN_ID && sameHex(data.proof, await serverProof(conn.token, nonce, port, session))) {
      if (!session && this.mustSeal(conn, base)) {
        // proven, but without the channel this pairing requires: the token never goes as Bearer
        this.forget(base)
        return 'unverified'
      }
      try {
        await this.armChannel(conn, base, session)
      } catch {
        this.forget(base)
        return 'unverified'
      }
      this.verified.set(base, this.now() + VERIFY_TTL_MS)
      return 'ok'
    }
    this.forget(base)
    return data?.service === PLUGIN_ID && data.proof === undefined ? 'missing' : 'unverified'
  }

  /** `POST /ext/unpair` (best effort) and erases the local data. */
  async unpair(): Promise<ConnectionStatus> {
    if (await this.store.load()) {
      try {
        await this.request('POST /ext/unpair')
      } catch {
        // best effort: erasing the local data is what matters
      }
    }
    await this.store.clear()
    const st = this.toStatus(null)
    this.emit(st)
    return st
  }

  // ---------------------------------------------------------------- authenticated requests

  async request<K extends AuthedRouteKey>(key: K, ...args: RequestArgs<K>): Promise<Envelope<Route<K>['data']>> {
    const params = (args[0] ?? {}) as { path?: Record<string, string>; query?: Record<string, unknown>; body?: unknown }
    const [method, tpl] = key.split(' ') as [string, string]
    const path = buildPath(tpl, params.path, params.query)
    const conn = await this.store.load()
    if (!conn) {
      this.emit(this.toStatus(null))
      return fail('unauthorized', t('common', 'unpaired'), { reason: 'unpaired' })
    }
    const json: Record<string, string> = params.body !== undefined ? { 'Content-Type': 'application/json' } : {}
    const home = extBaseUrl(conn.port, hostOf(conn))
    /** One try at `base`: sealed when its channel is armed; Bearer only where this pairing may still use it. */
    const go = (base: string): Promise<Attempt | { kind: 'unverified' }> => {
      const ch = this.channelOf(conn, base)
      if (ch && ch !== 'none') return this.send(base, method, path, json, this.requestTimeoutMs, params.body, ch)
      if (this.mustSeal(conn, base)) return Promise.resolve({ kind: 'unverified' })
      const bearer = { ...json, Authorization: `Bearer ${conn.token}` }
      return this.send(base, method, path, bearer, this.requestTimeoutMs, params.body)
    }
    type Tried = Attempt | { kind: 'unverified' } | { kind: 'absent' }
    /**
     * The proof, the try, and the same try once more when the gate refused the channel: a restart of Hermes kills
     * every session, and that refusal comes before any handler ran, so repeating the request once is safe. Only a
     * proof that fails ends in `unauthorized`.
     */
    const at = async (base: string, port: number): Promise<Tried> => {
      const proven = await this.proves(conn, port, base)
      if (proven !== 'ok') return { kind: proven } as Tried
      const used = this.channels.get(base)
      const a = await go(base)
      if (a.kind !== 'response' || !a.channelRefused) return a
      this.forget(base, used)
      const again = await this.proves(conn, port, base)
      if (again !== 'ok') return { kind: again } as Tried
      return go(base)
    }
    const broken = () => fail<Route<K>['data']>('internal', t('common', 'invalid_response'))

    // the token goes only to a port that proved it knows it
    const first = await at(home, conn.port)
    if (first.kind === 'timeout') return this.finishError(conn, conn.port, fail('timeout', t('common', 'timeout')))
    if (first.kind === 'absent') {
      return this.finishError(conn, conn.port, fail('not_found', t('common', 'plugin_absent'), { reason: 'plugin_absent' }))
    }
    if (first.kind === 'broken') return this.finishError(conn, conn.port, broken())
    if (first.kind === 'response' && !is401(first)) return this.finish(conn, conn.port, first)
    if (first.kind !== 'unverified') this.forget(home)

    // refused, 401 or no proof: the server may have moved to another port (or another profile took ours)
    const others = (await this.discover()).filter((s) => s.port !== conn.port)
    for (const s of others) {
      const again = await at(extBaseUrl(s.port), s.port)
      if (again.kind === 'broken') return this.finishError(conn, conn.port, broken())
      if (again.kind === 'response' && !is401(again)) return this.finish(conn, s.port, again)
    }
    if (first.kind === 'refused') {
      const err = this.reconnectError<Route<K>['data']>()
      await this.saveStatus(conn, conn.port, 'reconnect_needed', null, err.ok ? null : err.error)
      return err
    }
    if (first.kind === 'unverified') {
      const err = fail<Route<K>['data']>('unauthorized', t('common', 'server_unverified'), { reason: 'server_unverified' })
      await this.saveStatus(conn, conn.port, 'unauthorized', null, err.ok ? null : err.error)
      return err
    }
    const env = (first.envelope && !first.envelope.ok ? first.envelope : fail('unauthorized', t('common', 'unauthorized'))) as Envelope<never>
    await this.saveStatus(conn, conn.port, 'unauthorized', null, env.ok ? null : env.error)
    return env
  }

  // ---------------------------------------------------------------- status

  async status(): Promise<ConnectionStatus> {
    return this.toStatus(await this.store.load())
  }

  /** Notifies when the connection state changes (connected → reconnect_needed etc.). */
  onStatus(cb: (s: ConnectionStatus) => void): () => void {
    this.listeners.add(cb)
    return () => this.listeners.delete(cb)
  }

  // ---------------------------------------------------------------- internal

  private toStatus(conn: StoredConnection | null): ConnectionStatus {
    if (!conn) return { state: 'unpaired', port: null, device_id: null, last_ok_at: null, error: null }
    const s = conn.status
    const host = hostOf(conn)
    return {
      state: s?.state ?? 'connected',
      port: conn.port,
      ...(isLoopback(host) ? {} : { host }),
      device_id: conn.device_id,
      last_ok_at: s?.last_ok_at ?? null,
      error: s?.error ?? null
    }
  }

  private emit(st: ConnectionStatus): void {
    if (st.state === this.lastEmitted) return
    this.lastEmitted = st.state
    for (const cb of this.listeners) {
      try {
        cb(st)
      } catch {
        // a faulty listener does not take down the client
      }
    }
  }

  private reconnectError<T>(): Envelope<T> {
    return fail('ext_endpoint_down', t('common', MESSAGE_KEYS.reconnectOpenHermes), { reason: 'reconnect_needed' })
  }

  private attemptError<T>(a: Attempt): Envelope<T> {
    if (a.kind === 'refused') return this.reconnectError()
    if (a.kind === 'timeout') return fail('timeout', t('common', 'timeout'))
    if (a.kind === 'broken') return fail('internal', t('common', 'invalid_response'))
    if (a.envelope && !a.envelope.ok) return a.envelope as Envelope<T>
    // Hermes answered for HermesTube without it: the plugin is not installed there (the dashboard's own 404)
    if (a.status === 404 && pluginNotFound(a.raw)) {
      return fail('not_found', t('common', 'plugin_absent'), { reason: 'plugin_absent', details: { http_status: 404 } })
    }
    return fail('internal', t('common', 'invalid_response'), { details: { http_status: a.status } })
  }

  private async finish<T>(conn: StoredConnection, port: number, a: Attempt & { kind: 'response' }): Promise<Envelope<T>> {
    if (!a.envelope) return this.finishError(conn, port, this.attemptError<T>(a))
    const env = a.envelope as Envelope<T>
    if (!env.ok && TRANSPORT_ERRORS.has(env.error.code)) return this.finishError(conn, port, env)
    // ok or domain error: the server checked the token. The first sealed exchange marks the pairing `channel: 2`:
    // from then on it never goes back to Bearer
    const mark = a.sealed && conn.channel !== 2 ? { channel: 2 as const } : undefined
    await this.saveStatus(conn, port, 'connected', this.now(), null, mark)
    return env
  }

  private async finishError<T>(conn: StoredConnection, port: number, env: Envelope<T>): Promise<Envelope<T>> {
    await this.saveStatus(conn, port, 'error', null, env.ok ? null : env.error)
    return env
  }

  private async saveStatus(
    conn: StoredConnection,
    port: number,
    state: ConnectionState,
    okAt: number | null,
    error: ApiError | null,
    mark?: Pick<StoredConnection, 'channel'>,
  ): Promise<void> {
    const prev = conn.status
    const status: PersistedStatus = { state, last_ok_at: okAt ?? prev?.last_ok_at ?? null, error }
    const next: StoredConnection = { ...conn, port, status }
    this.emit(this.toStatus(next))
    const changed =
      mark !== undefined ||
      port !== conn.port ||
      prev?.state !== state ||
      JSON.stringify(prev?.error ?? null) !== JSON.stringify(error) ||
      (okAt !== null && (prev?.last_ok_at == null || okAt - prev.last_ok_at >= PERSIST_OK_EVERY_MS))
    if (!changed) return
    // do not resurrect an erased connection (unpair) nor overwrite a new pairing during the request
    const current = await this.store.load()
    if (!current || current.token !== conn.token) return
    // nor move it back: the connection moved to another address while this request was in flight, and that is newer
    if (current.port !== conn.port) return
    await this.store.save({ ...current, ...mark, port, status })
  }

  /**
   * One HTTP exchange. With `channel` (an authenticated route over the sealed channel v2) the request leaves without
   * the token: signed over the raw target with its query, the body sealed with the c2s key, and the answer opened
   * with the s2c key under this request's own counter, so answers may come back in any order. Without `channel`
   * (`/health`, pairing, a pairing still on Bearer) it goes in clear.
   */
  private async send(
    base: string,
    method: string,
    path: string,
    headers: Record<string, string>,
    timeoutMs: number,
    body?: unknown,
    channel?: Channel,
  ): Promise<Attempt> {
    const ctrl = new AbortController()
    const timer = setTimeout(() => ctrl.abort(new DOMException('timeout', 'TimeoutError')), timeoutMs)
    const outHeaders = { ...headers }
    let payload: BodyInit | undefined
    let respAad = ''
    let counter = 0
    try {
      if (channel) {
        if (channel.out > MAX_COUNTER) return { kind: 'broken' }
        counter = channel.out
        channel.out += 1
        const url = new URL(`${base}${path}`)
        const target = url.pathname + url.search
        const signed = signedText('v2', method, target, channel.device, channel.session, counter)
        respAad = signedText('v2-resp', method, target, channel.device, channel.session, counter)
        delete outHeaders.Authorization
        delete outHeaders['Content-Type']
        let sealedLength = 0
        if (body !== undefined) {
          const sealed = await sealWith(channel.keys.c2s, counter, signed, new TextEncoder().encode(JSON.stringify(body)))
          sealedLength = sealed.length
          payload = sealed.buffer.slice(sealed.byteOffset, sealed.byteOffset + sealed.byteLength) as ArrayBuffer
          outHeaders['Content-Type'] = 'application/octet-stream'
        }
        outHeaders[DEVICE_HEADER] = channel.device
        outHeaders[SESSION_HEADER] = channel.session
        outHeaders[COUNTER_HEADER] = String(counter)
        outHeaders[TAG_HEADER] = await authTag(channel.keys.auth, signed, sealedLength)
      } else {
        payload = body === undefined ? undefined : JSON.stringify(body)
      }
      const res = await this.fetchImpl(`${base}${path}`, {
        method,
        headers: outHeaders,
        body: payload,
        signal: ctrl.signal,
        cache: 'no-store'
      })
      if (channel && res.headers.get(SEALED_HEADER) === SEALED_VALUE) {
        let opened: unknown
        try {
          const raw = new Uint8Array(await res.arrayBuffer())
          const text = new TextDecoder().decode(await openWith(channel.keys.s2c, counter, respAad, raw))
          try {
            opened = JSON.parse(text) as unknown
          } catch {
            opened = text // the server's own answer, outside the envelope: `internal` with its status
          }
        } catch {
          if (ctrl.signal.aborted) return { kind: 'timeout' }
          // an answer that does not open under this request's counter is not trusted, and it is not "Hermes closed"
          return { kind: 'broken' }
        }
        const envelope = isEnvelope(opened) ? opened : null
        return { kind: 'response', status: res.status, envelope, raw: opened, sealed: true }
      }
      let parsed: unknown = null
      try {
        parsed = await res.json()
      } catch {
        // the time limit fired while the body was read: a late answer, not an answer without a body (that one would
        // read as "not our server" and cost the pairing)
        if (ctrl.signal.aborted) return { kind: 'timeout' }
        parsed = null
      }
      const envelope = isEnvelope(parsed) ? parsed : null
      if (channel) {
        // in clear to a sealed request: the gate's refusal (401), or a transport error from before the gate; a 2xx
        // in clear is never the server's answer to an authenticated route
        if (res.status === 401) return { kind: 'response', status: 401, envelope, raw: parsed, channelRefused: true }
        if (res.status >= 200 && res.status < 300) return { kind: 'broken' }
      }
      return { kind: 'response', status: res.status, envelope, raw: parsed }
    } catch {
      // TypeError "Failed to fetch" = connection refused (no server on the port, or loopback blocked)
      if (ctrl.signal.aborted) return { kind: 'timeout' }
      return { kind: 'refused' }
    } finally {
      clearTimeout(timer)
    }
  }
}

/** The host a stored connection names: its `host`, or this computer. */
function hostOf(conn: { host?: unknown }): string {
  return typeof conn.host === 'string' ? conn.host : EXT_HOST
}

/** A stored `host` the extension may dial: none (this computer), loopback, or a private IPv4 address. */
function storableHost(host: unknown): boolean {
  return host === undefined || (typeof host === 'string' && (isLoopback(host) || isPrivateIPv4(host)))
}

function buildPath(tpl: string, path?: Record<string, string>, query?: Record<string, unknown>): string {
  let out = tpl.replace(/\{(\w+)\}/g, (_m, name: string) => {
    const v = path?.[name]
    if (v === undefined || v === null || v === '') throw new Error(`missing path parameter "${name}" for ${tpl}`)
    return encodeURIComponent(String(v))
  })
  if (query) {
    const qs = new URLSearchParams()
    for (const [k, v] of Object.entries(query)) if (v !== undefined && v !== null && v !== '') qs.set(k, String(v))
    const s = qs.toString()
    if (s) out += `?${s}`
  }
  return out
}
