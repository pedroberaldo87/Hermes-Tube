// Fake network for the extension tests: plugin servers on 127.0.0.1 ports, with the
// contract's transport behavior (contract/ext-protocol.md): `/health` without auth,
// `POST /pair/complete` with a code, and on the `/ext/*` routes the sealed channel v2 like the real server
// (`plugin/ext/channel.py`): `/health` announces `channel: {v: 2, nonce}` and proves it, the gate checks device,
// session, tag over the raw target and the counter window before the body, opens the body with the c2s key and
// seals every answer with the s2c key under the request's counter (`X-HTBox-Sealed: 2`). Every channel failure is
// the same `401 channel: refused` in clear. A Bearer token still works (this is loopback), and
// `channel: false` plays a server without the channel. `FakeRequest.via` says which path a request took.
// A port with no server = connection refused (`TypeError: Failed to fetch`, like Chrome).
//
//   const net = new FakeNet()
//   const s = net.addServer(47616, { token: 'tok', pairingCode: '123456' })
//   s.route('GET /ext/state', () => ({ body: { ok: true, data: EXT_STATE } }))
//   const client = new ExtClient({ fetch: net.fetch })
// The servers also prove who they are, like the real one (plugin/ext/proof.py): `/health?device=&nonce=` answers
// `proof`, and `POST /pair/complete` accepts the PAKE rounds (`{name, pake: {x}}` → `{pake: {session, y, confirm}}`,
// then `{name, pake: {session, confirm}}` → `{device, sealed_token}`, the token sealed with the SPAKE2 key). `proves: false` / `impostor: true` play a program that
// is not Hermes.
// Only loopback: a request to any other address throws, as a test failure.
// relative import: tsconfig.ext.json does not map `@shared/` (only Vite/vitest)
import { PLUGIN_ID, extBaseUrl } from '../../shared/ids'
import {
  authTag,
  CHANNEL_REFUSED,
  CHANNEL_VERSION,
  deriveKeys,
  newSession,
  openWith,
  sealToken,
  sealWith,
  SEALED_HEADER,
  SEALED_VALUE,
  signedText,
} from '../src/lib/channel'
import { confirmOf, sameHex, serverProof, serverRound } from '../src/lib/pake'

export interface FakeRequest {
  method: string
  /** `http://127.0.0.1:<port>` the request went to */
  origin: string
  port: number
  path: string
  /** raw `pathname + search`, what the tag signs */
  target: string
  query: Record<string, string>
  headers: Record<string, string>
  /** the JSON body (opened, when it came sealed) */
  body: unknown
  /** the bytes that travelled, when they were not a JSON string (a sealed body) */
  rawBody?: Uint8Array
  /** how the server authenticated it: `channel` (sealed) or `bearer`, and with which token */
  via?: { kind: 'channel' | 'bearer'; token: string; counter?: number }
}

export interface FakeResponse {
  status?: number
  body: unknown
  /** delay before answering (ms) */
  delayMs?: number
  /** a channel request answered in clear anyway (a party on the path rewriting the reply) */
  unsealed?: boolean
  headers?: Record<string, string>
  /** raw bytes instead of `body` (a sealed reply) */
  bytes?: Uint8Array
}

export type FakeHandler = (req: FakeRequest, params: Record<string, string>) => FakeResponse | Promise<FakeResponse>

export interface FakeServerOptions {
  service?: string
  instance?: string
  pairingOpen?: boolean
  /** token accepted on Bearer routes; `null` = no token accepted */
  token?: string | null
  /** code accepted by `POST /pair/complete` (turns on `pairing_open`) */
  pairingCode?: string
  /** token issued on pairing (default: `token`) */
  issuedToken?: string
  deviceId?: string
  /** answers `/health` proofs (default true; false = an older server or a program that is not Hermes) */
  proves?: boolean
  /** a program on the port that does not know the code (PAKE answers with a random code) */
  impostor?: boolean
  /** accepts only `{code, name}` (a server from before the PAKE) */
  legacyPairing?: boolean
  /** other pairings this server still knows (another device of the same Hermes): accepted on Bearer routes and proved
   * on `/health` like the main one */
  others?: { device_id: string; token: string }[]
  /** the ticket `POST /pair/invite` accepts once (the invitation in the extension package) */
  invite?: string
  /** announces and accepts the sealed channel v2 (default true; false = a host without the cipher) */
  channel?: boolean
  /** PAKE round 2 answers the token in clear (a server from before the sealed token) */
  clearPairToken?: boolean
}

const NO_AUTH = new Set(['GET /health', 'POST /pair/complete', 'POST /pair/invite'])

export const errorBody = (code: string, message = code, extra: Record<string, unknown> = {}) => ({
  ok: false,
  error: { code, message, ...extra }
})

export class FakeServer {
  readonly routes = new Map<string, FakeHandler>()
  constructor(
    readonly port: number,
    public opts: FakeServerOptions
  ) {}

  route(key: string, handler: FakeHandler): this {
    this.routes.set(key, handler)
    return this
  }

  get pairingOpen(): boolean {
    return this.opts.pairingOpen ?? Boolean(this.opts.pairingCode)
  }

  /** PAKE round-1 sessions: id → key */
  private readonly sessions = new Map<string, Uint8Array>()
  /** attempts spent on the current code (like the real server: round 1 counts one) */
  attempts = 0
  /** sessions this instance issued (session → counters already accepted); a restart forgets them all */
  readonly channelSessions = new Map<string, Set<number>>()
  /** sealed requests the gate refused */
  channelRefusals = 0

  get channelOn(): boolean {
    return this.opts.channel !== false
  }

  /** a restart of the server: every session issued so far is refused from now on */
  restart(): void {
    this.channelSessions.clear()
  }

  /** the token of `device`, if this server knows that device */
  private tokenOf(device: string | undefined): string | null {
    const other = this.opts.others?.find((o) => o.device_id === device)
    if (other) return other.token
    const known = this.opts.deviceId === undefined || device === this.opts.deviceId
    return known && this.opts.token ? this.opts.token : null
  }

  async handle(req: FakeRequest): Promise<FakeResponse> {
    const key = `${req.method} ${req.path}`
    if (key === 'GET /health') {
      const data: Record<string, unknown> = {
        service: this.opts.service ?? PLUGIN_ID,
        instance: this.opts.instance ?? `inst-${this.port}`,
        pairing_open: this.pairingOpen
      }
      let session = ''
      if (this.channelOn) {
        session = newSession()
        this.channelSessions.set(session, new Set())
        data.channel = { v: CHANNEL_VERSION, nonce: session }
      }
      const { device, nonce } = req.query
      const token = this.tokenOf(device)
      if (this.opts.proves !== false && token && device && nonce && /^[0-9a-f]{32,128}$/.test(nonce)) {
        data.proof = await serverProof(this.opts.impostor ? `not-${token}` : token, nonce, this.port, session)
      }
      return { body: { ok: true, data } }
    }
    const authed = !NO_AUTH.has(this.matchKey(req)?.key ?? key)
    if (authed && req.headers['x-htbox-device'] !== undefined) return this.sealed(req, key)
    if (req.rawBody) return { status: 400, body: errorBody('invalid', 'body is not JSON') }
    if (authed) {
      const want = this.opts.token
      const other = this.opts.others?.find((o) => req.headers.authorization === `Bearer ${o.token}`)
      if (!other && (!want || req.headers.authorization !== `Bearer ${want}`)) {
        return { status: 401, body: errorBody('unauthorized', 'invalid token') }
      }
      req.via = { kind: 'bearer', token: other ? other.token : (want as string) }
    }
    return this.dispatch(req, key)
  }

  private async dispatch(req: FakeRequest, key: string): Promise<FakeResponse> {
    const m = this.matchKey(req)
    if (m) return m.handler(req, m.params)
    if (key === 'POST /pair/complete') return this.pairComplete(req)
    if (key === 'POST /pair/invite') return this.pairInvite(req)
    return { status: 404, body: errorBody('not_found', `no route ${key}`) }
  }

  /** The gate of the sealed channel v2, then the route, then the sealed answer. */
  private async sealed(req: FakeRequest, key: string): Promise<FakeResponse> {
    const refuse = (): FakeResponse => {
      this.channelRefusals++
      return { status: 401, body: errorBody('unauthorized', CHANNEL_REFUSED) }
    }
    if (!this.channelOn) return refuse()
    const device = req.headers['x-htbox-device']
    const session = req.headers['x-htbox-session'] ?? ''
    const counterText = req.headers['x-htbox-counter'] ?? ''
    const token = this.tokenOf(device)
    const used = this.channelSessions.get(session)
    if (!token || !used || !/^\d{1,16}$/.test(counterText)) return refuse()
    const counter = Number(counterText)
    const keys = await deriveKeys(token, session)
    const signed = signedText('v2', req.method, req.target, device, session, counter)
    const length = req.rawBody?.length ?? 0
    if (req.headers['x-htbox-auth'] !== (await authTag(keys.auth, signed, length))) return refuse()
    if (used.has(counter)) return refuse()
    used.add(counter)
    if (req.rawBody) {
      try {
        req.body = JSON.parse(new TextDecoder().decode(await openWith(keys.c2s, counter, signed, req.rawBody)))
      } catch {
        return refuse()
      }
    }
    req.via = { kind: 'channel', token, counter }
    const res = await this.dispatch(req, key)
    if (res.unsealed) return res
    const reply = typeof res.body === 'string' ? res.body : JSON.stringify(res.body)
    const aad = signedText('v2-resp', req.method, req.target, device, session, counter)
    return {
      status: res.status,
      delayMs: res.delayMs,
      body: null,
      bytes: await sealWith(keys.s2c, counter, aad, new TextEncoder().encode(reply)),
      headers: { [SEALED_HEADER]: SEALED_VALUE, 'content-type': 'application/octet-stream' }
    }
  }

  private async pake(req: FakeRequest): Promise<FakeResponse> {
    const body = req.body as { name?: string; pake?: { x?: string; session?: string; confirm?: string } }
    if (this.opts.legacyPairing) return { status: 422, body: errorBody('invalid', 'code must have 6 digits') }
    if (!this.opts.pairingCode) return { status: 400, body: errorBody('no_active_code') }
    const pake = body.pake ?? {}
    if (typeof pake.x === 'string') {
      this.attempts++
      if (this.attempts >= 5) {
        this.opts.pairingCode = undefined
        return { status: 400, body: errorBody('locked') }
      }
      const code = this.opts.impostor ? '000000' : this.opts.pairingCode
      const r = await serverRound(code, pake.x, `127.0.0.1:${this.port}`)
      if (!r) return { status: 422, body: errorBody('invalid', 'pake.x must be a group element') }
      const session = `s${this.sessions.size + 1}-${this.port}`
      this.sessions.set(session, r.key)
      return { body: { ok: true, data: { pake: { session, y: r.yHex, confirm: r.confirm, remaining: 5 - this.attempts } } } }
    }
    const k = typeof pake.session === 'string' ? this.sessions.get(pake.session) : undefined
    if (!k) return { status: 400, body: errorBody('expired') }
    this.sessions.delete(pake.session!)
    if (!sameHex(pake.confirm, await confirmOf(k, 'client'))) return { status: 400, body: errorBody('invalid_code', 'wrong code', { details: { remaining: 4 - this.attempts } }) }
    const issued = this.issue(body.name)
    if (this.opts.clearPairToken) return issued
    // round 2 of the PAKE never carries the token in clear: it goes sealed with the SPAKE2 key, bound to the device
    const data = (issued.body as { data: { device: { id: string }; token: string } }).data
    const sealed = await sealToken(k, data.device.id, data.token)
    return { body: { ok: true, data: { device: data.device, sealed_token: sealed } } }
  }

  private async pairComplete(req: FakeRequest): Promise<FakeResponse> {
    if ((req.body as { pake?: unknown } | null)?.pake !== undefined) return this.pake(req)
    const code = (req.body as { code?: string } | null)?.code
    if (!this.opts.pairingCode) return { status: 400, body: errorBody('no_active_code') }
    if (code !== this.opts.pairingCode) return { status: 400, body: errorBody('invalid_code', 'wrong code', { details: { remaining: 4 } }) }
    return this.issue((req.body as { name?: string }).name)
  }

  /** tickets this server already exchanged */
  readonly usedInvites = new Set<string>()

  private pairInvite(req: FakeRequest): FakeResponse {
    const body = req.body as { invite?: unknown; name?: unknown } | null
    const ticket = typeof body?.invite === 'string' ? body.invite : ''
    if (this.usedInvites.has(ticket)) return { status: 400, body: errorBody('invite_refused', 'used', { reason: 'used' }) }
    if (!this.opts.invite || ticket !== this.opts.invite) return { status: 400, body: errorBody('invite_refused', 'unknown', { reason: 'unknown' }) }
    this.usedInvites.add(ticket)
    this.opts.invite = undefined
    return this.issue(typeof body?.name === 'string' ? body.name : undefined)
  }

  private issue(name: string | undefined): FakeResponse {
    this.opts.pairingCode = undefined
    this.attempts = 0
    const token = this.opts.issuedToken ?? this.opts.token ?? `tok-${this.port}`
    this.opts.token = token
    return {
      body: {
        ok: true,
        data: {
          device: {
            id: this.opts.deviceId ?? `dev-${this.port}`,
            name: name ?? 'x',
            created_at: 1762700000,
            last_seen: null,
            revoked_at: null,
            origin: null
          },
          token
        }
      }
    }
  }

  private matchKey(req: FakeRequest): { key: string; handler: FakeHandler; params: Record<string, string> } | null {
    for (const [key, handler] of this.routes) {
      const [method, tpl] = key.split(' ')
      if (method !== req.method) continue
      const names: string[] = []
      const re = new RegExp(
        `^${tpl.replace(/[.*+?^$()|[\]\\]/g, '\\$&').replace(/\{(\w+)\}/g, (_m, n: string) => {
          names.push(n)
          return '([^/]+)'
        })}$`
      )
      const hit = re.exec(req.path)
      if (!hit) continue
      const params: Record<string, string> = {}
      names.forEach((n, i) => (params[n] = decodeURIComponent(hit[i + 1])))
      return { key, handler, params }
    }
    return null
  }
}

export class FakeNet {
  readonly servers = new Map<number, FakeServer>()
  readonly log: FakeRequest[] = []
  /** requests in flight now / peak (proof of parallel scanning) */
  inflight = 0
  maxInflight = 0

  addServer(port: number, opts: FakeServerOptions = {}): FakeServer {
    const s = new FakeServer(port, opts)
    this.servers.set(port, s)
    return s
  }

  down(port: number): void {
    this.servers.delete(port)
  }

  requests(filter?: { port?: number; path?: string; method?: string }): FakeRequest[] {
    return this.log.filter(
      (r) =>
        (filter?.port === undefined || r.port === filter.port) &&
        (filter?.path === undefined || r.path === filter.path) &&
        (filter?.method === undefined || r.method === filter.method)
    )
  }

  readonly fetch = (async (input: RequestInfo | URL, init: RequestInit = {}): Promise<Response> => {
    const url = new URL(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url)
    const port = Number(url.port || 80)
    if (`${extBaseUrl(port)}` !== url.origin) throw new TypeError(`FakeNet: not loopback: ${url.href}`)
    const headers: Record<string, string> = {}
    new Headers(init.headers ?? {}).forEach((v, k) => (headers[k.toLowerCase()] = v))
    const raw = init.body
    const req: FakeRequest = {
      method: (init.method ?? 'GET').toUpperCase(),
      origin: url.origin,
      port,
      path: url.pathname,
      target: url.pathname + url.search,
      query: Object.fromEntries(url.searchParams.entries()),
      headers,
      body: typeof raw === 'string' ? JSON.parse(raw) : null,
      rawBody:
        raw instanceof ArrayBuffer ? new Uint8Array(raw) : raw instanceof Uint8Array ? new Uint8Array(raw) : undefined
    }
    this.log.push(req)
    this.inflight++
    this.maxInflight = Math.max(this.maxInflight, this.inflight)
    try {
      await new Promise((r) => setTimeout(r, 1))
      if (init.signal?.aborted) throw new DOMException('aborted', 'AbortError')
      const server = this.servers.get(port)
      if (!server) throw new TypeError('Failed to fetch')
      const res = await server.handle(req)
      if (res.delayMs) {
        await new Promise<void>((resolve, reject) => {
          const t = setTimeout(resolve, res.delayMs)
          init.signal?.addEventListener('abort', () => {
            clearTimeout(t)
            reject(init.signal?.reason ?? new DOMException('aborted', 'AbortError'))
          })
        })
      }
      if (res.bytes) {
        const bytes = res.bytes.buffer.slice(res.bytes.byteOffset, res.bytes.byteOffset + res.bytes.byteLength) as ArrayBuffer
        return new Response(bytes, { status: res.status ?? 200, headers: res.headers })
      }
      const text = typeof res.body === 'string' ? res.body : JSON.stringify(res.body)
      return new Response(text, { status: res.status ?? 200, headers: { 'content-type': 'application/json', ...(res.headers ?? {}) } })
    } finally {
      this.inflight--
    }
  }) as typeof fetch
}
