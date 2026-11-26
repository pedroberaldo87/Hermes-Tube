// Service worker core. background/index.ts only calls `startBackground()`.
//
// - `ExtRequests` router (popup/content → background). The core answers `conn.status`, `state.get`, `feed.get`,
//   `videos.state`, `read.mark` (thin proxies to the routes); everything else belongs to the feature modules (`BackgroundModule.register`).
//   `videos.state` is also a write of the bar ("Watch later"): it takes the same sender check as the library actions
//   (lib/sender.ts) and is rebuilt from its known fields before it goes out.
// - Every `GET /ext/state` carries `v`, the version in this extension's manifest (left out when it cannot be read), and
//   `b`, the build stamp compiled into this service worker (`opts.build`, lib/build-stamp.ts; left out without one).
//   Only the worker's own stamp is sent: a page asks the worker for the state and never adds one of its own.
// - `ALARMS.state` alarm every `EXT_STATE_ALARM_S` (30 s) **while paired** (token saved): `GET /ext/state`,
//   cache in `STORAGE_KEYS.stateCache` (`{state, fetched_at}`) and notify the modules (`ctx.onState`). Pairing starts it and fetches
//   right away; unpairing stops it. Without a server the alarm keeps running (`reconnect_needed` state → "open Hermes").
// - A reload or update of the extension (`onInstalled` `update`) while paired reads the state at once: Hermes learns the
//   new version without waiting for the next alarm (its update strip waits for that report).
// - Event listeners are registered synchronously in `start()` (MV3 requires it for the alarm to wake the SW).
// - `conn.status {probe}` while not paired (the popup or the first-load tab just opened) also sends the pairing hello
//   (`ExtClient.helloPairing`), so Hermes's welcome dialog can move to the code step by itself.
import type { Envelope, ExtRouteKey, ExtState, Reaction, ReadScope, ReadScopeKind, VideoState, VideoStateChange } from '../../../shared/api-types'
import type { ExtRequestType, ExtRequests, ExtTabCommandType, ExtTabCommands, ExtTabReply } from '../../../shared/ext-messages'
import { ALARMS, STORAGE_KEYS } from '../../../shared/ext-messages'
import { EXT_STATE_ALARM_S } from '../../../shared/ids'
import { onInstalledReinject } from '../background/reinject'
import { onInstalledWelcome } from '../background/welcome'
import { ExtClient, credentialId } from './client'
import { errorMessage, fail, ok } from './envelope'
import { applyCachedLanguage, followLanguage } from './language'
import { sendTabCommand } from './messaging'
import { createRouter, type Router } from './router'
import { messageSenderAllowed, senderAllowed } from './sender'

export interface CachedState {
  state: ExtState
  /** epoch ms */
  fetched_at: number
}

export type StateListener = (state: ExtState) => void | Promise<void>
export type AlarmListener = (alarm: chrome.alarms.Alarm) => void | Promise<void>

/** What each feature module receives in `register(ctx)`. */
export interface BackgroundContext {
  client: ExtClient
  router: Router<ExtRequests>
  /** called on every new `ExtState` (30 s alarm, `state.get {refresh}`, pairing) */
  onState(cb: StateListener): () => void
  /** the module's own alarm (e.g. `ALARMS.sync`); the module creates/clears it with chrome.alarms */
  onAlarm(name: string, cb: AlarmListener): void
  /** last cached ExtState (no network) */
  getState(): Promise<CachedState | null>
  /** forces `GET /ext/state` (updates the cache and notifies listeners) */
  refreshState(): Promise<Envelope<ExtState>>
  sendTabCommand<K extends ExtTabCommandType>(tabId: number, type: K, payload: ExtTabCommands[K]['req']): Promise<ExtTabReply<K>>
  now(): number
}

/** Contract of a background feature module. */
export interface BackgroundModule {
  /** module path, e.g. `background/sync` */
  MODULE: string
  /** server routes the module uses (contract) */
  ROUTES: readonly ExtRouteKey[]
  /** routes that are really implemented (skeleton: empty → answers with a stub) */
  REAL_ROUTES: readonly ExtRouteKey[]
  /** `ExtRequests` messages the module handles */
  MESSAGES: readonly ExtRequestType[]
  register(ctx: BackgroundContext): void
}

/** Messages handled by the core. */
export const CORE_MESSAGES = ['conn.status', 'state.get', 'feed.get', 'videos.state', 'read.mark'] as const satisfies readonly ExtRequestType[]
/** Routes used by the core (client + proxies), all real. */
export const CORE_ROUTES = ['GET /health', 'GET /ext/state', 'GET /ext/feed', 'POST /ext/videos/state', 'POST /ext/read'] as const satisfies readonly ExtRouteKey[]
export const REAL_ROUTES: readonly ExtRouteKey[] = CORE_ROUTES

const VIDEO_ID = /^[A-Za-z0-9_-]{11}$/
const VIDEO_STATES: readonly string[] = ['new', 'seen', 'later', 'archived', 'watched']
const REACTIONS: readonly string[] = ['up', 'down']
/** At most this many videos in one `videos.state` (the server's limit). */
export const VIDEO_STATE_MAX = 200

/**
 * `videos.state` rebuilt from the known fields only: 1 to 200 video ids, a known `state` and/or a known `reaction`
 * (`null` clears it), nothing else. `null` = invalid (no request is made).
 */
export function videoStateChange(p: unknown): VideoStateChange | null {
  if (!p || typeof p !== 'object' || Array.isArray(p)) return null
  const o = p as Record<string, unknown>
  if (Object.keys(o).some((k) => k !== 'video_ids' && k !== 'state' && k !== 'reaction')) return null
  const ids = o.video_ids
  if (!Array.isArray(ids) || ids.length === 0 || ids.length > VIDEO_STATE_MAX) return null
  if (!ids.every((v) => typeof v === 'string' && VIDEO_ID.test(v))) return null
  const out: VideoStateChange = { video_ids: [...(ids as string[])] }
  if (o.state !== undefined) {
    if (typeof o.state !== 'string' || !VIDEO_STATES.includes(o.state)) return null
    out.state = o.state as VideoState
  }
  if (o.reaction !== undefined) {
    if (o.reaction !== null && (typeof o.reaction !== 'string' || !REACTIONS.includes(o.reaction))) return null
    out.reaction = o.reaction as Reaction | null
  }
  if (!('state' in out) && !('reaction' in out)) return null
  return out
}

const READ_KINDS: readonly ReadScopeKind[] = ['channel', 'folder', 'all', 'tab']

/**
 * `read.mark` payload rebuilt from its known fields (`{kind, id}`), or `null` (→ invalid, nothing goes out). `all`
 * carries no id; the other kinds need a non-empty id of at most 200 characters.
 */
export function readScope(p: unknown): ReadScope | null {
  if (!p || typeof p !== 'object' || Array.isArray(p)) return null
  const o = p as Record<string, unknown>
  if (Object.keys(o).some((k) => k !== 'kind' && k !== 'id')) return null
  if (typeof o.kind !== 'string' || !READ_KINDS.includes(o.kind as ReadScopeKind)) return null
  const kind = o.kind as ReadScopeKind
  if (kind === 'all') return o.id === undefined || o.id === null ? { kind } : null
  if (typeof o.id !== 'string' || o.id.length === 0 || o.id.length > 200) return null
  return { kind, id: o.id }
}

/** `version` of this extension's manifest, or `undefined` when it cannot be read (the state is read without it). */
export function manifestVersion(): string | undefined {
  try {
    const v = chrome.runtime.getManifest?.()?.version
    return typeof v === 'string' && v.trim() ? v.trim() : undefined
  } catch {
    return undefined
  }
}

/** The pairing hello when no server of ours answered yet (Hermes may still be starting it): this many rounds, this far apart. */
export const HELLO_TRIES = 3
export const HELLO_RETRY_MS = 2_000

export interface BackgroundOptions {
  client?: ExtClient
  modules: readonly BackgroundModule[]
  now?: () => number
  /** wait between pairing hello rounds (`HELLO_RETRY_MS`; tests make it short) */
  helloRetryMs?: number
  /** rounds of the pairing hello at most (`HELLO_TRIES`) */
  helloTries?: number
  /** the build stamp compiled into this service worker (lib/build-stamp.ts `compiledBuild`); `undefined` = none */
  build?: string
}

export interface Background {
  ctx: BackgroundContext
  router: Router<ExtRequests>
  client: ExtClient
  /** registers listeners (synchronous) and syncs the alarm with the pairing */
  start(): void
  refreshState(): Promise<Envelope<ExtState>>
}

export function createBackground(opts: BackgroundOptions): Background {
  const client = opts.client ?? new ExtClient()
  const now = opts.now ?? (() => Date.now())
  // one sender rule for every message (plan B24): `EXT_REQUEST_SENDERS`
  const router = createRouter<ExtRequests>({ senderPolicy: messageSenderAllowed })
  const stateListeners = new Set<StateListener>()
  const alarmListeners = new Map<string, AlarmListener[]>()
  let inflight: Promise<Envelope<ExtState>> | null = null
  let hello: Promise<void> | null = null
  const helloRetryMs = opts.helloRetryMs ?? HELLO_RETRY_MS
  const helloTries = Math.max(1, opts.helloTries ?? HELLO_TRIES)
  // read once, from what the worker entry passed in: the files this worker was loaded from
  const build = opts.build

  /**
   * The pairing screen opened (the first-load tab or the popup, not paired): tell Hermes, so its welcome dialog moves to
   * the code step. One round per opening (screens opening together share it); again a little later only while no server
   * of ours answered. Best effort: nothing waits for it and a failure changes nothing.
   */
  function sayPairingHello(): void {
    if (hello) return
    hello = (async () => {
      for (let i = 0; i < helloTries; i++) {
        if (i > 0) await new Promise((r) => setTimeout(r, helloRetryMs))
        if (credentialId(await pairedRecord())) return // paired meanwhile: nothing left to say
        if ((await client.helloPairing()) !== 'none') return
      }
    })()
      .catch(() => undefined)
      .finally(() => (hello = null))
  }

  async function getState(): Promise<CachedState | null> {
    const got = await chrome.storage.local.get(STORAGE_KEYS.stateCache)
    return (got[STORAGE_KEYS.stateCache] as CachedState | undefined) ?? null
  }

  /** the stored connection record (non-secret fields); compare two with `credentialId`, read after both are in hand */
  async function pairedRecord(): Promise<unknown> {
    const got = await chrome.storage.local.get(STORAGE_KEYS.connection)
    return got[STORAGE_KEYS.connection]
  }

  async function doRefresh(): Promise<Envelope<ExtState>> {
    const before = await pairedRecord()
    // the version and build stamp of this copy of the extension: Hermes shows them and warns when the browser runs an
    // older copy, or other files under the same version
    const res = await client.request('GET /ext/state', { query: { v: manifestVersion(), b: build } })
    // unpaired (or paired again) while the read was in flight: the answer belongs to a pairing that is gone. Writing
    // it would bring the cache back, and with it the Hermes language and the YouTube section, after unpairing.
    // (ids compared after the request: an older record moved out of storage.local meanwhile is the same pairing)
    const after = await pairedRecord()
    if (res.ok && (credentialId(before) === null || credentialId(after) !== credentialId(before))) return res
    if (res.ok) {
      const cached: CachedState = { state: res.data, fetched_at: now() }
      applyCachedLanguage(cached)
      await chrome.storage.local.set({ [STORAGE_KEYS.stateCache]: cached })
      for (const cb of [...stateListeners]) {
        try {
          await cb(res.data)
        } catch (e) {
          console.warn('[tube] state listener failed', e)
        }
      }
    }
    return res
  }

  /**
   * one `GET /ext/state` at a time (alarm + popup at the same time); a failure inside the extension (the stored pairing
   * could not be read) is an `internal` envelope, never a rejection nobody waits for
   */
  function refreshState(): Promise<Envelope<ExtState>> {
    if (!inflight) {
      inflight = doRefresh()
        .catch((e: unknown) => fail<ExtState>('internal', errorMessage(e)))
        .finally(() => (inflight = null))
    }
    return inflight
  }

  async function readIfPaired(): Promise<void> {
    const got = await chrome.storage.local.get(STORAGE_KEYS.connection)
    if (credentialId(got[STORAGE_KEYS.connection])) await refreshState()
  }

  async function syncAlarm(): Promise<void> {
    const got = await chrome.storage.local.get(STORAGE_KEYS.connection)
    const paired = credentialId(got[STORAGE_KEYS.connection]) !== null
    if (!paired) {
      await chrome.alarms.clear(ALARMS.state)
      return
    }
    const period = EXT_STATE_ALARM_S / 60
    const existing = await chrome.alarms.get(ALARMS.state)
    // recreating would push back the next firing: only create if missing or the period changed
    if (!existing || existing.periodInMinutes !== period) {
      await chrome.alarms.create(ALARMS.state, { periodInMinutes: period, delayInMinutes: period })
    }
  }

  const ctx: BackgroundContext = {
    client,
    router,
    onState(cb) {
      stateListeners.add(cb)
      return () => stateListeners.delete(cb)
    },
    onAlarm(name, cb) {
      const list = alarmListeners.get(name) ?? []
      list.push(cb)
      alarmListeners.set(name, list)
    },
    getState,
    refreshState,
    sendTabCommand,
    now
  }

  // ------------------------------------------------------------ core messages
  router.on('conn.status', async (p) => {
    if (p?.probe) await refreshState()
    const st = await client.status()
    // the probe is sent once when the popup (or the first-load tab) opens
    if (p?.probe && st.state === 'unpaired') sayPairingHello()
    return st
  })
  router.onEnvelope('state.get', async (p) => {
    if (p?.refresh) return refreshState()
    return ok((await getState())?.state ?? null)
  })
  router.onEnvelope('feed.get', async (p) => {
    const picked = (['tab', 'folder', 'channel'] as const).filter((k) => p?.[k])
    if (picked.length !== 1) return fail('invalid', 'exactly one of tab, folder, channel', { details: { field: 'tab|folder|channel' } })
    return client.request('GET /ext/feed', {
      query: { tab: p.tab, folder: p.folder, channel: p.channel, limit: p.limit, cursor: p.cursor ?? undefined }
    })
  })
  router.onEnvelope('videos.state', async (p, sender) => {
    if (!senderAllowed(sender)) return fail('origin_forbidden', "videos.state: not from this extension's popup or a YouTube page", { reason: 'sender' })
    const body = videoStateChange(p)
    if (!body) return fail('invalid', 'videos.state: invalid payload', { details: { field: 'video_ids|state|reaction' } })
    return client.request('POST /ext/videos/state', { body })
  })
  router.onEnvelope('read.mark', async (p) => {
    const body = readScope(p)
    if (!body) return fail('invalid', 'read.mark: invalid payload', { details: { field: 'kind|id' } })
    return client.request('POST /ext/read', { body })
  })

  // ------------------------------------------------------------ feature modules
  for (const m of opts.modules) m.register(ctx)

  return {
    ctx,
    router,
    client,
    refreshState,
    start() {
      router.listen()
      chrome.alarms.onAlarm.addListener((alarm) => {
        if (alarm.name === ALARMS.state) return void refreshState()
        for (const cb of alarmListeners.get(alarm.name) ?? []) {
          Promise.resolve()
            .then(() => cb(alarm))
            .catch((e) => console.warn(`[tube] alarm ${alarm.name} failed`, e))
        }
      })
      chrome.storage.onChanged.addListener((changes, area) => {
        if (area !== 'local' || !(STORAGE_KEYS.connection in changes)) return
        const { oldValue, newValue } = changes[STORAGE_KEYS.connection] as { oldValue?: unknown; newValue?: unknown }
        if (credentialId(oldValue) === credentialId(newValue)) return // only status/port changed
        void syncAlarm()
        if (credentialId(newValue)) void refreshState() // just paired: fetch state right away
      })
      chrome.runtime.onInstalled?.addListener((details) => {
        void syncAlarm()
        // a reload or update: Hermes learns the new version now, so its update strip ends at once (not at the next alarm)
        if (details?.reason === 'update') void readIfPaired()
        onInstalledWelcome(details) // first load: the pairing screen opens in a tab
        onInstalledReinject(details) // open YouTube tabs get the content script again (install, reload, update)
      })
      chrome.runtime.onStartup?.addListener(() => void syncAlarm())
      void syncAlarm()
      // the texts the service worker writes (sync, queue) follow the same language rule from the moment it wakes up
      void followLanguage()
    }
  }
}
