// Extension popup — the face of the extension: small, calm, no jargon. Three fully designed states:
//   1. not paired — what it is, the 6-digit code (submits itself on the 6th), "where do I find the code?",
//      "Connect another way" (a port on this computer, or the address and port of Hermes on another computer of the
//      local network);
//   2. paired — device, connection, last sync (`SyncStatus`), "Sync now", open in Hermes,
//      disconnect with confirmation;
//   3. problem — Hermes closed, token refused (pair again), not logged in to YouTube, other error.
// In any paired state, the unsubscribe queue card appears when there is something to show: queue items waiting
// for **Run now** / **Not now**, progress with **Stop**, stopped with **Resume**, held with the reason and **Try again**,
// finished with the result. The popup only releases (the items it lists), stops and resumes — it neither chooses nor
// creates any item. "Run now" is the one human click that releases the queue it lists (up to 100 items, for 2 hours):
// it is written to `chrome.storage.session` (`lib/queue-release`), which content scripts cannot reach.
// The "On YouTube" section (bar-settings.tsx) reads the bar preferences from the state cache, refreshes them from Hermes
// (`prefs.get`) and saves through the background (`prefs.set`).
// Talks only to the background (`conn.status`, `pair.submit`, `pair.unpair`, `sync.now`, `queue.stop`, `queue.resume`,
// `prefs.get`, `prefs.set`) and
// only **reads** from `chrome.storage.local` what the service worker leaves for it (`sync_status`, `pair_info`, `pair_port`,
// `queue_run`, `queue_ctl`, `queue_ledger`, state cache). Never writes there. Never receives the token: changes to
// `STORAGE_KEYS.connection` only trigger a new `conn.status`, the value is not read. Opening probes the connection
// (`conn.status {probe}`); shown again or focused, it probes again, at most once every `REPROBE_MS`.
import { useCallback, useEffect, useRef, useState } from 'preact/hooks'
import type { ApiError, BrowserPrefs, BrowserPrefsPatch } from '../../../shared/api-types'
import { STORAGE_KEYS, type ConnectionStatus, type QueueProgress, type SyncStatus } from '../../../shared/ext-messages'
import { DESKTOP_ROUTES } from '../../../shared/ids'
import { PAIR_INFO_KEY, PAIR_PORT_KEY, deviceName, type PairInfo, type ParsedAddress } from '../background/pairing'
import { BAR_COMMAND, SHORTCUTS_URL, normalizePrefs } from '../lib/bar'
import { failureKey } from '../lib/failure'
import { isExtPort } from '../lib/ports'
import { isNewer, indexedDbHandleStore, ensureWrite } from '../lib/self-update'
import { t } from '../lib/i18n'
import { sendRequest } from '../lib/messaging'
import {
  QUEUE_RELEASE_KEY,
  QUEUE_SNOOZE_KEY,
  QUEUE_WAITING_KEY,
  readRelease,
  readSnooze,
  readWaiting,
  releaseQueue,
  snoozeQueue,
  unreleased,
  type QueueRelease,
  type ReleaseItem,
  type QueueWaiting
} from '../lib/queue-release'
import { BarSettings } from './bar-settings'
import { queueView, type LedgerView, type QueueCtlView } from './queue-view'
import { isLoggedOut, isRunning, p, syncErrorText } from './text'
import { useLanguage } from './use-language'
import { Device, Footer, Header, PairAgain, Problem, QueueCard, SyncButton, SyncCard, Unpaired, type PillState } from './views'

/** Plugin page in Hermes Desktop (`hermes://open/<route>` → app route). */
export const HERMES_URL = `hermes://open${DESKTOP_ROUTES.home}`
export const YOUTUBE_URL = 'https://www.youtube.com/'
/** Resume requested and no round started (nothing pending on the server): goes back to the summary after this. */
export const RESUMING_MS = 20_000
/** Shown or focused again: a new `conn.status {probe}` at most this often (the opening probe counts). */
export const REPROBE_MS = 5_000

export interface AppProps {
  now?: () => number
  /** closes the popup once the update page is open (tests: a counter) */
  closeWindow?: () => void
}

const UNPAIRED: ConnectionStatus = { state: 'unpaired', port: null, device_id: null, last_ok_at: null, error: null }
/** States in which the popup asks the background to use the invitation in the package. */
const INVITE_STATES: readonly ConnectionStatus['state'][] = ['unpaired', 'unauthorized']

type CachedState = { state?: { language?: string; queue_pending?: number; prefs?: unknown; extension_version?: string | null }; fetched_at?: number } | undefined

/** The version Hermes ships when it is newer than this extension (the update notice), else `null`. */
export function newerShipped(cache: CachedState, running: string = chrome.runtime.getManifest().version): string | null {
  const shipped = cache?.state?.extension_version
  return typeof shipped === 'string' && isNewer(shipped, running) ? shipped : null
}

/** Bar preferences from the state cache (no state = not paired = nothing to show). */
function prefsOf(cache: CachedState): BrowserPrefs | null {
  return cache?.state ? normalizePrefs(cache.state.prefs) : null
}

function pendingOf(cache: CachedState): { count: number; at: number } | null {
  const count = cache?.state?.queue_pending
  return typeof count === 'number' && typeof cache?.fetched_at === 'number' ? { count, at: cache.fetched_at } : null
}

export function App({ now = Date.now, closeWindow = () => window.close() }: AppProps) {
  const [conn, setConn] = useState<ConnectionStatus | null>(null)
  const [checking, setChecking] = useState(false)
  const [sync, setSync] = useState<SyncStatus | null>(null)
  const [info, setInfo] = useState<PairInfo | null>(null)
  const [portOverride, setPortOverride] = useState<number | null>(null)
  const [syncRequested, setSyncRequested] = useState<number | null>(null)
  const [syncError, setSyncError] = useState<string | null>(null)
  // queue: read-only view of what the SW writes
  const [queueRun, setQueueRun] = useState<QueueProgress | null>(null)
  const [queueCtl, setQueueCtl] = useState<QueueCtlView | null>(null)
  const [ledger, setLedger] = useState<LedgerView | null>(null)
  const [pending, setPending] = useState<{ count: number; at: number } | null>(null)
  const [stopRequested, setStopRequested] = useState(false)
  const [resuming, setResuming] = useState(false)
  const [queueBusy, setQueueBusy] = useState(false)
  const [queueError, setQueueError] = useState<string | null>(null)
  // "Run now": what the SW listed, what was released and what was put off (chrome.storage.session)
  const [waiting, setWaiting] = useState<QueueWaiting | null>(null)
  const [release, setRelease] = useState<QueueRelease | null>(null)
  const [snoozed, setSnoozed] = useState<string[]>([])
  // "On YouTube": the bar preferences (synced through Hermes) and the shortcut Chrome has for the bar
  const [barPrefs, setBarPrefs] = useState<BrowserPrefs | null>(null)
  const [barBusy, setBarBusy] = useState(false)
  const [barError, setBarError] = useState<string | null>(null)
  const [shortcut, setShortcut] = useState<string | null>(null)
  // a newer extension in Hermes: "Update" (never by itself)
  const [newer, setNewer] = useState<string | null>(null)
  // the invitation in the package: exchanged by the background; shown while it runs and when it did not work. The code
  // field shows only once it is known not to work (`null` = no invitation to use, or it already did its job)
  const [invite, setInvite] = useState<'pending' | 'running' | 'refused' | 'unreachable' | null>('pending')
  const [, setTick] = useState(0)

  // language: the shared rule (browser before pairing, Hermes after), the same hook as the update page
  useLanguage()

  // the clock behind the probe pace (a ref: the callbacks below stay stable whatever `now` is)
  const clock = useRef(now)
  clock.current = now
  const lastProbe = useRef(now())

  const refreshConn = useCallback(async (probe = false) => {
    if (probe) {
      lastProbe.current = clock.current()
      setChecking(true)
    }
    const res = await sendRequest('conn.status', probe ? { probe: true } : {})
    if (probe) setChecking(false)
    if (res.ok) setConn(res.data)
    else setConn((c) => c ?? UNPAIRED)
  }, [])

  // shown again (the first-load tab back in front) or focused: a change made in Hermes meanwhile (this browser
  // disconnected, another database) shows now rather than at the next state read; at most once every REPROBE_MS
  useEffect(() => {
    const again = () => {
      if (document.visibilityState !== 'visible' || clock.current() - lastProbe.current < REPROBE_MS) return
      void refreshConn(true)
    }
    document.addEventListener('visibilitychange', again)
    window.addEventListener('focus', again)
    return () => {
      document.removeEventListener('visibilitychange', again)
      window.removeEventListener('focus', again)
    }
  }, [refreshConn])

  // opening: what the SW left stored, quick state (no network) and then the probe
  useEffect(() => {
    let alive = true
    void (async () => {
      const got = await chrome.storage.local.get([
        STORAGE_KEYS.syncStatus,
        STORAGE_KEYS.stateCache,
        PAIR_INFO_KEY,
        PAIR_PORT_KEY,
        STORAGE_KEYS.queueRun,
        STORAGE_KEYS.queueCtl,
        STORAGE_KEYS.queueLedger
      ])
      if (!alive) return
      const cache = got[STORAGE_KEYS.stateCache] as CachedState
      setSync((got[STORAGE_KEYS.syncStatus] as SyncStatus | undefined) ?? null)
      setInfo((got[PAIR_INFO_KEY] as PairInfo | undefined) ?? null)
      const port = got[PAIR_PORT_KEY]
      // a port kept by an earlier build may be one the extension no longer reaches: the field starts empty then
      setPortOverride(isExtPort(port) ? port : null)
      setQueueRun((got[STORAGE_KEYS.queueRun] as QueueProgress | undefined) ?? null)
      setQueueCtl((got[STORAGE_KEYS.queueCtl] as QueueCtlView | undefined) ?? null)
      setLedger((got[STORAGE_KEYS.queueLedger] as LedgerView | undefined) ?? null)
      setPending(pendingOf(cache))
      setBarPrefs(prefsOf(cache))
      setNewer(newerShipped(cache))
      await readSessionQueue()
      await refreshConn(false)
      if (alive) await tryInvite()
      if (alive) await refreshConn(true)
      // a change made in Hermes since the last state read (the background also updates the cache for the tabs)
      if (!alive || !prefsOf(cache)) return
      const fresh = await sendRequest('prefs.get', { refresh: true })
      if (alive && fresh.ok) setBarPrefs((cur) => (cur ? normalizePrefs(fresh.data) : cur))
    })()
    chrome.commands
      ?.getAll?.()
      .then((list) => alive && setShortcut(list.find((c) => c.name === BAR_COMMAND)?.shortcut ?? ''))
      .catch(() => undefined)

    async function readSessionQueue(): Promise<void> {
      const [wt, rl, sn] = await Promise.all([readWaiting(), readRelease(), readSnooze()])
      if (!alive) return
      setWaiting(wt)
      setRelease(rl)
      setSnoozed(sn)
    }

    const onChanged = (changes: Record<string, chrome.storage.StorageChange>, area: string) => {
      if (area === 'session') {
        if (QUEUE_WAITING_KEY in changes || QUEUE_RELEASE_KEY in changes || QUEUE_SNOOZE_KEY in changes) void readSessionQueue()
        return
      }
      if (area !== 'local') return
      if (STORAGE_KEYS.syncStatus in changes) {
        const next = (changes[STORAGE_KEYS.syncStatus].newValue as SyncStatus | undefined) ?? null
        setSync(next)
        if (!next || next.state !== 'running') setSyncRequested(null)
      }
      if (PAIR_INFO_KEY in changes) setInfo((changes[PAIR_INFO_KEY].newValue as PairInfo | undefined) ?? null)
      if (STORAGE_KEYS.queueRun in changes) {
        const next = (changes[STORAGE_KEYS.queueRun].newValue as QueueProgress | undefined) ?? null
        setQueueRun(next)
        if (!next || next.state !== 'running') setStopRequested(false)
        // the round started (or stopped/held again): "resuming…" is over
        if (!next || next.state !== 'idle') setResuming(false)
      }
      if (STORAGE_KEYS.queueCtl in changes) setQueueCtl((changes[STORAGE_KEYS.queueCtl].newValue as QueueCtlView | undefined) ?? null)
      if (STORAGE_KEYS.queueLedger in changes) setLedger((changes[STORAGE_KEYS.queueLedger].newValue as LedgerView | undefined) ?? null)
      if (STORAGE_KEYS.stateCache in changes) {
        setPending(pendingOf(changes[STORAGE_KEYS.stateCache].newValue as CachedState))
        setBarPrefs(prefsOf(changes[STORAGE_KEYS.stateCache].newValue as CachedState))
        setNewer(newerShipped(changes[STORAGE_KEYS.stateCache].newValue as CachedState))
      }
      // credential changed (paired, new port, new state, erased): ask the background; the value is not read
      if (STORAGE_KEYS.connection in changes) void refreshConn(false)
    }
    chrome.storage.onChanged.addListener(onChanged)
    return () => {
      alive = false
      chrome.storage.onChanged.removeListener(onChanged)
    }
  }, [refreshConn])

  /**
   * Not paired, or paired with a pairing Hermes refuses (one this browser kept from an earlier install): the invitation
   * in the package (the background sends it once; a later open only reads the outcome).
   */
  const tryInvite = useCallback(async (): Promise<void> => {
    const st = await sendRequest('conn.status', {})
    if (!st.ok || !INVITE_STATES.includes(st.data.state)) {
      setInvite(null)
      return
    }
    setInvite('running')
    const res = await sendRequest('pair.invite', {})
    const outcome = res.ok ? res.data.outcome : 'unreachable'
    setInvite(outcome === 'refused' || outcome === 'expired' ? 'refused' : outcome === 'unreachable' ? outcome : null)
    if (outcome === 'paired') await refreshConn(false)
  }, [refreshConn])

  /**
   * Update: Chrome's "Save changes?" inside this click when the folder is already known (the update page then runs by
   * itself), then the update page in a tab (the popup closes when a picker opens).
   */
  async function startUpdate(): Promise<void> {
    let go = false
    try {
      const kept = await indexedDbHandleStore().get()
      go = Boolean(kept && (await ensureWrite(kept, true)))
    } catch {
      go = false
    }
    if (go) {
      await chrome.tabs.create({ url: chrome.runtime.getURL('popup/index.html?update=1&go=1') })
      closeWindow()
      return
    }
    await sendRequest('update.open', {})
    closeWindow()
  }

  const t0 = now()
  const running = syncRequested !== null || isRunning(sync, t0)
  const waitingItems = unreleased(waiting, release, snoozed)
  const queue = queueView({ run: queueRun, ctl: queueCtl, ledger, pending, now: t0, stopRequested, resuming, waiting: waitingItems })
  const queueMoving = queue?.state === 'running' || queue?.state === 'stopping' || queue?.state === 'resuming'

  // clock: "12 s ago" ticks while syncing or while the queue runs; the rest every 15 s
  useEffect(() => {
    const id = setInterval(() => setTick((n) => n + 1), running || queueMoving ? 1000 : 15_000)
    return () => clearInterval(id)
  }, [running, queueMoving])

  // Resume without a new round (nothing authorized on the server): "resuming…" does not last forever
  useEffect(() => {
    if (!resuming) return
    const id = setTimeout(() => setResuming(false), RESUMING_MS)
    return () => clearTimeout(id)
  }, [resuming])

  async function submitCode(code: string, target: Extract<ParsedAddress, { ok: true }>): Promise<ApiError | null> {
    // the typed address goes as parameters; the background remembers a port of this computer
    const port = target.port
    const res = await sendRequest('pair.submit', port === null ? { code } : target.host ? { code, host: target.host, port } : { code, port })
    setPortOverride(target.host ? null : port)
    if (!res.ok) return res.error
    setConn(res.data)
    return null
  }

  async function syncNow(): Promise<void> {
    setSyncError(null)
    setSyncRequested(now())
    const res = await sendRequest('sync.now', {})
    if (!res.ok) {
      setSyncRequested(null)
      setSyncError(syncErrorText(res.error.code))
      if (res.error.code === 'unauthorized') void refreshConn(false)
      return
    }
    if (!res.data.started) {
      setSyncRequested(null)
      setSyncError(syncErrorText('not_started'))
    }
  }

  /** Stop: only asks the background (which records the stop); the item in progress finishes. */
  async function onQueueStop(): Promise<void> {
    setQueueError(null)
    setQueueBusy(true)
    setStopRequested(true)
    const res = await sendRequest('queue.stop', {})
    setQueueBusy(false)
    if (!res.ok) {
      setStopRequested(false)
      setQueueError(p('queue_err'))
    }
  }

  /** Resume / Try again: the background releases the queue; what runs still comes from the server. */
  async function onQueueResume(): Promise<void> {
    setQueueError(null)
    setQueueBusy(true)
    setResuming(true)
    const res = await sendRequest('queue.resume', {})
    setQueueBusy(false)
    if (!res.ok) {
      setResuming(false)
      setQueueError(p('queue_err'))
    }
  }

  /**
   * Run now: releases exactly the items the card lists (id, channel and action, in session storage), then asks the
   * background for a fresh state — the round still takes its items from the server, one by one, and only these.
   */
  async function onQueueRunNow(items: ReleaseItem[]): Promise<void> {
    if (!items.length) return
    setQueueError(null)
    setQueueBusy(true)
    setResuming(true)
    try {
      await releaseQueue(items)
      const res = await sendRequest('queue.resume', {})
      if (!res.ok) throw new Error(res.error.code)
    } catch {
      setResuming(false)
      setQueueError(p('queue_err'))
    } finally {
      setQueueBusy(false)
    }
  }

  /** Not now: these items stay in the Hermes queue and wait; the badge goes away until something new arrives. */
  async function onQueueNotNow(ids: string[]): Promise<void> {
    setQueueError(null)
    await snoozeQueue(ids)
    setSnoozed((s) => [...new Set([...s, ...ids])])
  }

  /** Saves a bar preference through the background; shows it right away and puts it back if the save fails. */
  async function onBarChange(patch: BrowserPrefsPatch): Promise<void> {
    const before = barPrefs
    if (!before) return
    setBarError(null)
    setBarBusy(true)
    setBarPrefs({ ...before, ...patch })
    const res = await sendRequest('prefs.set', patch)
    setBarBusy(false)
    if (res.ok) {
      setBarPrefs(normalizePrefs(res.data))
    } else {
      setBarPrefs(before)
      setBarError(p(failureKey('bar_error', res.error)))
    }
  }

  async function unpair(): Promise<void> {
    const res = await sendRequest('pair.unpair', {})
    setSync(null)
    setInfo(null)
    setPortOverride(null)
    setSyncRequested(null)
    setSyncError(null)
    setQueueRun(null)
    setQueueCtl(null)
    setLedger(null)
    setStopRequested(false)
    setResuming(false)
    setConn(res.ok ? res.data : UNPAIRED)
  }

  const open = (url: string) => void chrome.tabs.create({ url })

  const barCard = (
    <BarSettings
      prefs={barPrefs}
      busy={barBusy}
      error={barError}
      shortcut={shortcut}
      onChange={(patch) => void onBarChange(patch)}
      onShortcut={() => open(SHORTCUTS_URL)}
    />
  )

  const state = conn?.state ?? null
  const pill: PillState = !conn ? 'loading' : checking && state !== 'connected' && state !== 'unpaired' ? 'checking' : conn.state

  const queueCard = queue ? (
    <QueueCard
      view={queue}
      busy={queueBusy}
      error={queueError}
      onStop={() => void onQueueStop()}
      onResume={() => void onQueueResume()}
      onOpenYouTube={() => open(YOUTUBE_URL)}
      onRunNow={() => void onQueueRunNow(waitingItems.filter((i) => (queue.ids ?? []).includes(i.id)))}
      onNotNow={() => void onQueueNotNow(queue.ids ?? [])}
    />
  ) : null

  let body
  if (!conn) {
    body = (
      <div class="pane skeleton" aria-busy="true">
        <p class="sr-only">{p('loading')}</p>
        <span class="sk sk-line" />
        <span class="sk sk-line sk-short" />
        <span class="sk sk-block" />
      </div>
    )
  } else if (INVITE_STATES.includes(conn.state) && invite === 'pending') {
    // not known yet whether the package carries an invitation: no code field (nor "Pair again") before that
    body = (
      <div class="pane skeleton" aria-busy="true">
        <p class="sr-only">{p('loading')}</p>
        <span class="sk sk-line" />
        <span class="sk sk-line sk-short" />
      </div>
    )
  } else if (INVITE_STATES.includes(conn.state) && invite === 'running') {
    body = (
      <div class="pane" aria-busy="true">
        <p class="status" role="status" data-testid="invite-running">
          {p('invite_connecting')}
        </p>
      </div>
    )
  } else if (conn.state === 'unpaired') {
    // no invitation, or it did not work: the code
    body = (
      <div class="pane-stack">
        {invite && (
          <div class="notice" role="status" data-testid="invite-problem" data-kind={invite}>
            <p>{p(invite === 'unreachable' ? 'invite_unreachable' : 'invite_failed')}</p>
            {invite === 'unreachable' && (
              <button type="button" class="btn btn-secondary" data-testid="invite-retry" onClick={() => void tryInvite()}>
                {p('invite_retry')}
              </button>
            )}
          </div>
        )}
        <Unpaired initialAddress={portOverride ? `http://127.0.0.1:${portOverride}` : ''} onSubmit={submitCode} />
      </div>
    )
  } else {
    const device = (
      <Device
        name={info?.device_name ?? deviceName()}
        pairedAt={info?.paired_at ?? null}
        lastOkAt={conn.last_ok_at}
        connected={conn.state === 'connected'}
        port={conn.port}
        host={conn.host ?? null}
        deviceId={conn.device_id}
        now={t0}
      />
    )
    const footer = <Footer onOpenHermes={() => open(HERMES_URL)} onDisconnect={unpair} />
    const retry = (
      <button type="button" class="btn btn-primary" data-testid="problem-retry" disabled={checking} onClick={() => void refreshConn(true)}>
        {checking ? p('checking') : p('retry')}
      </button>
    )
    if (conn.state === 'unauthorized') {
      body = (
        <div class="pane">
          <Problem kind="unauthorized" {...unauthorizedText(conn.error)}>
            {retry}
            <PairAgain onConfirm={unpair} />
          </Problem>
          {queueCard}
        </div>
      )
    } else if (conn.state === 'reconnect_needed') {
      body = (
        <div class="pane">
          <Problem kind="closed">
            {retry}
            <button type="button" class="btn btn-secondary" data-testid="open-hermes-problem" onClick={() => open(HERMES_URL)}>
              {p('open_hermes')}
            </button>
          </Problem>
          {queueCard}
          {device}
          {footer}
        </div>
      )
    } else if (conn.state === 'error') {
      body = (
        <div class="pane">
          <Problem kind="error" body={connErrorText(conn.error)}>
            {retry}
          </Problem>
          {queueCard}
          {device}
          {footer}
        </div>
      )
    } else if (isLoggedOut(sync) && !running) {
      body = (
        <div class="pane">
          <Problem kind="logged_out">
            <button type="button" class="btn btn-primary" data-testid="open-youtube" onClick={() => open(YOUTUBE_URL)}>
              {p('open_youtube')}
            </button>
            <SyncButton running={running} onClick={() => void syncNow()} quiet />
          </Problem>
          {queueCard}
          {device}
          {barCard}
          {footer}
        </div>
      )
    } else {
      body = (
        <div class="pane">
          {queueCard}
          {device}
          <SyncCard
            sync={sync}
            running={running}
            startedAt={isRunning(sync, t0) ? (sync?.started_at ?? null) : null}
            error={syncError}
            now={t0}
            onSyncNow={() => void syncNow()}
          />
          {barCard}
          {footer}
        </div>
      )
    }
  }

  return (
    <main class="popup" data-testid="conn-state" data-state={state ?? ''} aria-busy={conn ? undefined : 'true'}>
      <Header pill={pill} />
      {newer && conn && conn.state !== 'unpaired' && (
        <div class="notice notice-update" role="status" data-testid="update-notice">
          <p>{p('update_available', { version: newer })}</p>
          <button type="button" class="btn btn-primary" data-testid="update-open" onClick={() => void startUpdate()}>
            {p('update_button')}
          </button>
        </div>
      )}
      {body}
    </main>
  )
}

/**
 * `unauthorized` connection state, text by `error.reason`: a server that could not prove it is this Hermes is not "the
 * pairing was removed" (review-022 C-13); the token was not sent and the pairing may still be good.
 */
function unauthorizedText(err: ApiError | null): { title?: string; body?: string } {
  if (err?.reason === 'server_unverified') return { title: p('problem_unverified_title'), body: t('common', 'server_unverified') }
  return {}
}

/** `error` connection state (transport error stored by the client): text by code. */
function connErrorText(err: ApiError | null): string {
  const code = err?.code as string | undefined
  if (err?.reason === 'plugin_absent') return t('common', 'plugin_absent')
  if (code === 'plugin_disabled') return p('err_plugin_disabled')
  if (code === 'timeout') return p('err_timeout')
  if (code && ['origin_forbidden', 'origin_mismatch', 'host_forbidden'].includes(code)) return p('err_refused')
  return p('problem_error_body')
}
