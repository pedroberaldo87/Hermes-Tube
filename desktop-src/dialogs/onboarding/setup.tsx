// "Set up the extension" — the first part of the pairing path. No Chromium browser lets a program install an extension
// from outside its store without the person's gestures; Hermes does everything up to that point:
//   - GET /extension/setup tells what the button offers (set up · update, or update the files when the folder holds
//     the same version but differs from the bundled extension · already there · a folder that is not
//     ours · no bundled extension → the manual instructions, as before) and which Chromium browsers are installed
//     on the computer where Hermes runs (Chrome, Edge, Brave, Chromium, Vivaldi, Opera, Arc). One → it is used; several
//     → the person picks one here;
//   - show first, then take the person to the browser (whose windows cover Hermes): the first click ("Set up the
//     extension" / "Update the extension") only lists the gestures the browser will need, numbered, with that browser's
//     own button names — Developer mode, drag the folder (or "Load unpacked" + the path), type the code; or Reload
//     after an update. The gesture in progress shows a drawing of where to click on the Extensions page
//     (components/ext-page-art.tsx), with "Done, next step" / "Previous step". Nothing is written or opened yet;
//   - the second click sends POST /extension/setup (with at most the chosen browser's key): the plugin backend copies
//     the extension shipped inside the plugin to a fixed folder in the home folder and opens that browser's own
//     Extensions page and the file manager — on the computer where Hermes runs ("Open {browser} and the folder"); an
//     update rewrites the files and opens only the page ("Update and open {browser}", `open_folder: false`);
//   - the steps stay where they were, the gesture in progress keeps its drawing, and "Open the Extensions page" opens
//     only the page again. Once the extension is loaded, its pairing screen says so (GET /status
//     `ext_pairing_seen_at`, read every 2 s while waiting) and the steps move by themselves to "Type the code in the
//     browser extension" (the pairing panel highlights the code). After an update, the Reload step shows
//     the Reload button on the HermesTube card until a browser reports the new version; then "Extension updated" and
//     an OK button (`onDone`).
// The manual way (the written steps, the Extensions page address and the folder path, each with a copy button) is
// always there, not only when something fails: a disclosure, closed by default (open when the button failed), that
// does not repeat the folder path when it is already shown above it. A Flatpak or snap browser that cannot see the folder is told how to
// fix it. When the browser could not be opened, it says so.
// Hermes inside WSL on Windows: the backend reports `platform: windows` with the Windows path and a `wsl` field; the
// screen then says how the browser reaches Hermes, and what to do with interop off or the folder on the WSL disk.
// After "Update the files" (or "Update the extension"), the Reload step is done only once a browser reports the version
// and the build stamp Hermes put in the folder (`GET /devices` `ext_version` and `ext_build`, read every few seconds
// while the step waits; the write answers the stamp in `build`): "Done" on the folder alone said nothing about the copy
// the browser actually runs, and the same number alone does not tell other files apart. Only a browser that did not run
// those files when they were written counts; when every one of them is disconnected meanwhile, the step ends without
// saying "Extension updated" (the update strip's rule, lib/ext-update.ts `reloadEnd`).
// An older plugin answers no stamp: then the version alone decides, and when no browser ran an older number (the folder
// held other files of the same version) nothing can be observed: the Reload step stays on screen as the thing to do,
// and the part never says "Extension updated".
// A window connected to a Hermes that runs on another computer (a registered connection, `useGatewayPlace().remote`):
// nothing is written or opened there; one short notice (`ThisComputerNotice`) says the extension works with the Hermes
// of this computer. No button, no download, no link.
// Last resort: "Ask Hermes to help" opens a new chat with a fixed request (in English) as a draft that the person reads
// and sends; on a Desktop without that API, the same request can be copied. The parent hides this part once the browser
// pairs (`connected`). Nothing here reads the app's markup or embeds a page.
//
// The button never depends on the GET: when the read fails (anything but an older backend without the route), the
// button is still offered (the POST picks the browser by itself) and the read is retried on its own with a growing
// wait. Once the folder exists, two plain buttons: "Open the Extensions page" (the same POST, which is idempotent, with
// `open_folder: false`) and "Show the folder" (the app's file manager on this computer; without it, the POST again).
import { Button, Codicon, CopyButton, host } from '@hermes/plugin-sdk'
import { type ReactNode, useEffect, useRef, useState } from 'react'
import type { ExtensionBrowser, ExtensionSetupRequest, ExtensionSetupResult, ExtensionSetupStatus } from '../../../shared/api-types'
import { Banner, EmptyView, ExtPageArt, type Step, type StepStatus, Stack, StepProgress, formatNumber, useLocale } from '../../components'
import { maybePluginContext } from '../../lib/ctx'
import { reloadEnd, runsWritten, writtenOf } from '../../lib/ext-update'
import { useT } from '../../lib/i18n'
import { invalidateRest, restCall, toApiError, useLastError, useRest, useRetryOnError } from '../../lib/rest'
import { useExtensionSetupStatus, useGatewayPlace } from '../../lib/status'
import { cx } from '../../lib/style'
import { LIVE_POLL_MS, isSafeExternalUrl } from './model'
import { useWindowVisible } from './parts'
import { DEFAULT_EXTENSIONS_URL, askHermes, buildHermesRequest, canAskHermes, flatpakAccessCommand } from './setup-request'

/** Chrome's Extensions page (the default when no browser was found). */
export const EXTENSIONS_URL = DEFAULT_EXTENSIONS_URL

/** `guide` / `update_guide`: after the first click, the steps shown before anything is written or opened. */
export type SetupPhase = 'loading' | 'manual' | 'offer' | 'update' | 'guide' | 'update_guide' | 'ready' | 'not_ours' | 'busy' | 'done' | 'error'

type SetupError = 'not_ours' | 'generic'
type AskState = 'idle' | 'busy' | 'sent' | 'failed'

export interface ExtensionSetupProps {
  /** The browser already paired: this part has nothing left to ask. */
  connected: boolean
  /** Preview/tests only: starts as if the POST had already answered with this. */
  seedResult?: ExtensionSetupResult
  /** Preview only: the browser gesture in progress after a first setup (default: Developer mode). */
  seedGesture?: Gesture
  /** Preview only: starts after the first click (the steps shown, nothing written yet). */
  seedShown?: boolean
  /** OK after "Extension updated" (the dialog closes). */
  onDone?: () => void
  /** The code step is the one in progress after the browser opened (the pairing panel highlights the code). */
  onCodeStep?: (on: boolean) => void
}

/** The browser gestures after a first setup, in order; the one in progress shows where to click. */
export const GESTURES = ['dev', 'drag', 'code'] as const
export type Gesture = (typeof GESTURES)[number]

const BROWSER_TEXT_KEYS = new Set(['chrome', 'chromium', 'edge', 'brave', 'vivaldi', 'opera', 'arc'])

/**
 * `ext_pairing_seen_at` (UTC s) is a new hello from the extension's pairing screen: newer than the value known at the
 * second click; known "never" then → any hello; not known then → not older than the click (`atMs`, this clock).
 */
export function helloAfter(seen: number | null | undefined, base: number | null | undefined, atMs: number): boolean {
  if (typeof seen !== 'number') return false
  if (typeof base === 'number') return seen > base
  return base === null || seen >= Math.floor(atMs / 1000)
}

/** The read failed because this backend predates the route (contract `not_found`): the manual instructions. */
function isOlderBackend(error: unknown): boolean {
  const api = toApiError(error)
  return api.code === 'not_found' && !(error as { transport?: boolean } | null)?.transport
}

/** The window talks to a Hermes on another computer: the extension works with the Hermes of this computer. */
export function ThisComputerNotice() {
  const t = useT('onboarding')
  return (
    <div data-part="ext-setup" data-phase="this-computer">
      <Banner tone="info" icon="info" title={t('pair.setup.this_computer.title')}>
        {t('pair.setup.this_computer.body')}
      </Banner>
    </div>
  )
}

export function ExtensionSetup({ connected, seedResult, seedGesture, seedShown, onDone, onCodeStep }: ExtensionSetupProps) {
  const t = useT('onboarding')
  const tc = useT()
  const locale = useLocale()
  // the read goes only to a Hermes known to run on this computer (another computer's browsers are not this one's)
  const place = useGatewayPlace()
  const status = useExtensionSetupStatus()
  // kept while the read is retried (React Query drops the error of a read with no data while it runs again)
  const statusError = useLastError(status)
  const olderBackend = statusError !== null && isOlderBackend(statusError)
  const readFailed = statusError !== null && !olderBackend
  useRetryOnError(status, readFailed && !connected)
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState<ExtensionSetupResult | null>(seedResult ?? null)
  const [error, setError] = useState<SetupError | null>(null)
  const [choice, setChoice] = useState<string | null>(null)
  const [ask, setAsk] = useState<AskState>('idle')
  // "Or do it by hand": `null` until the person opens/closes it (then their choice sticks)
  const [manualToggled, setManualToggled] = useState<boolean | null>(null)
  // the last click was a repair (same version, different files): the done step says the files were updated
  const [repairRun, setRepairRun] = useState(false)
  const [gesture, setGesture] = useState<Gesture>(seedGesture ?? 'dev')
  // the first click happened: the steps are on screen, the second click writes and opens
  const [shown, setShown] = useState(seedShown ?? false)
  const busyRef = useRef(false)
  const mounted = useRef(true)
  // the Reload step after an update: which browsers still ran an older copy when the files were written (only one of
  // them reporting the new version proves the Reload; when none of them is paired any more, the step ends without
  // claiming anything, as the update strip does: `reloadEnd`)
  const visible = useWindowVisible()
  const awaitingReload = !connected && result?.action === 'updated'
  const devices = useRest('GET /devices', {}, { enabled: awaitingReload, refetchInterval: awaitingReload && visible ? LIVE_POLL_MS : false })
  const [reloadBase, setReloadBase] = useState<{ result: ExtensionSetupResult; ids: string[] } | null>(null)
  const items = devices.data?.items ?? []
  useEffect(() => {
    if (!awaitingReload || !result || !devices.data || reloadBase?.result === result) return
    const written = writtenOf(result)
    setReloadBase({ result, ids: items.filter((d) => d.revoked_at == null && !runsWritten(d, written)).map((d) => d.id) })
    // the baseline is taken once per result, from the list known when it arrives (the one read before the click while
    // the pairing panel polls it: no browser can report the new version before the files are written)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [awaitingReload, result, devices.data, reloadBase])
  const pending = reloadBase?.result === result ? reloadBase.ids : null
  // no browser ran other files than the ones written (by its number, when an older plugin answers no stamp): what it
  // reports cannot tell whether Reload was pressed, so the step stays as the thing to do and nothing here says "updated"
  const end = !pending?.length || !result ? null : reloadEnd(pending, items, writtenOf(result))
  const reloaded = end === 'updated'
  useEffect(() => {
    if (end !== 'gone') return
    setResult(null)
    setShown(false)
  }, [end])

  // after the second click of a first setup: once the extension's pairing screen says it is open (GET /status
  // `ext_pairing_seen_at` past what was known at the click), the code step by itself; read every 2 s with the window
  // visible until then. Without the field (an older backend) nothing changes.
  const [clicked, setClicked] = useState<{ at: number; base: number | null | undefined; used?: number } | null>(null)
  const watchHello = !connected && clicked !== null && result !== null && result.action !== 'updated' && gesture !== 'code'
  const hello = useRest('GET /status', {}, { enabled: watchHello, refetchInterval: watchHello && visible ? LIVE_POLL_MS : false })
  const seenAt = hello.data?.ext_pairing_seen_at
  useEffect(() => {
    if (!watchHello || !clicked || !helloAfter(seenAt, clicked.used ?? clicked.base, clicked.at)) return
    // this hello is used once: going back to a step stays there until the extension's screen opens again
    setClicked({ ...clicked, used: seenAt as number })
    setGesture('code')
  }, [watchHello, seenAt, clicked])
  const codeStep = !connected && result !== null && result.action !== 'updated' && gesture === 'code'
  useEffect(() => {
    onCodeStep?.(codeStep)
  }, [codeStep, onCodeStep])

  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
    }
  }, [])

  if (connected) return null
  // which computer the window talks to is not known yet: nothing to click that could act on the wrong one
  if (!place.known) return <div data-part="ext-setup" data-phase="loading" aria-busy={true} />
  if (place.remote) return <ThisComputerNotice />

  const data: ExtensionSetupStatus | undefined = status.data
  // an older backend does not list browsers: treat it as "none known" (Chrome's address, generic names)
  const browsers: ExtensionBrowser[] = Array.isArray(data?.browsers) ? data.browsers : []
  const selected = browsers.find((b) => b.key === choice) ?? browsers[0] ?? null
  const browser = result ? (result.browser ?? selected) : selected
  const browserName = browser?.name ?? t('pair.setup.browser_generic')
  const textKey = browser && BROWSER_TEXT_KEYS.has(browser.key) ? browser.key : 'generic'
  const dev = t(`pair.setup.browsers.${textKey}.dev`)
  const load = t(`pair.setup.browsers.${textKey}.load`)
  const where = t(`pair.setup.browsers.${textKey}.where`)
  const url = browser?.extensions_url ?? EXTENSIONS_URL
  // `update_available` covers a newer bundle and a folder whose files differ from the bundle (edited, missing, or another
  // build of the same version); with the same version on both sides there is no new version, only the folder's files
  // to update (the button does the same thing)
  const repair = data?.state === 'update_available' && Boolean(data.installed_version) && data.installed_version === data.bundled_version

  const update = data?.state === 'update_available'

  /**
   * The POST. `pageOnly`: opens only the Extensions page (`open_folder: false`): an update (the browser already loads
   * this folder) and "Open the Extensions page" again. Again after the setup, the steps on screen stay as they are
   * (only what opened changes).
   */
  const run = (pageOnly = false) => {
    if (busyRef.current) return
    busyRef.current = true
    const again = result !== null
    if (!again) setBusy(true)
    setError(null)
    if (!again) setRepairRun(repair)
    const key = result?.browser?.key ?? selected?.key
    const body: ExtensionSetupRequest = pageOnly ? { open_folder: false } : {}
    if (key) body.browser = key as ExtensionSetupRequest['browser']
    const call = pageOnly || key ? restCall('POST /extension/setup', { body }) : restCall('POST /extension/setup')
    call.then(
      (out) => {
        busyRef.current = false
        if (!mounted.current) return
        setBusy(false)
        setResult((prev) => (again && prev ? { ...prev, opened: out.opened, open_problem: out.open_problem } : out))
        void invalidateRest('GET /extension/setup')
      },
      (err: unknown) => {
        busyRef.current = false
        if (!mounted.current) return
        const api = toApiError(err)
        setBusy(false)
        setResult(null)
        setError(api.code === 'conflict' && api.reason === 'not_ours' ? 'not_ours' : 'generic')
        void invalidateRest('GET /extension/setup')
      }
    )
  }

  const recheck = () => {
    setError(null)
    void status.refetch()
  }

  /** "Show the folder": the app's file manager on this computer; without it, the POST. */
  const showFolder = (folder: string) => {
    const os = maybePluginContext()?.os
    if (!folder || !os || typeof os.revealPath !== 'function') {
      run()
      return
    }
    os.revealPath(folder).then(
      (ok) => {
        if (!ok && mounted.current) run()
      },
      () => {
        if (mounted.current) run()
      }
    )
  }

  const phase: SetupPhase = busy
    ? 'busy'
    : result
      ? 'done'
      : error === 'generic'
        ? 'error'
        : error === 'not_ours' || data?.state === 'not_ours'
          ? 'not_ours'
          : olderBackend
            ? 'manual'
            : readFailed && !data
              ? shown
                ? 'guide'
                : 'offer'
              : !data
              ? 'loading'
              : data.state === 'unavailable'
                ? 'manual'
                : data.state === 'update_available'
                  ? shown
                    ? 'update_guide'
                    : 'update'
                  : data.state === 'installed'
                    ? 'ready'
                    : shown
                      ? 'guide'
                      : 'offer'

  const n = (i: number) => `${formatNumber(i, locale)}.`
  const path = result?.path ?? data?.path ?? ''
  const platform = result?.platform ?? data?.platform ?? null
  const folderReady = Boolean(result) || data?.state === 'installed' || data?.state === 'update_available'
  const wsl = (result ? result.wsl : data?.wsl) ?? null

  const pathRow = (part = 'ext-setup-path') =>
    path ? (
      <span className={cx('t-label')} data-part={`${part}-row`}>
        <Stack direction="row" gap={2} align="center" wrap>
          <code className={cx('num')} data-part={part}>
            {path}
          </code>
          <span data-part={`${part}-copy`}>
            <CopyButton text={path} label={t('pair.setup.copy_path')} />
          </span>
        </Stack>
      </span>
    ) : null

  const urlRow = (
    <span className={cx('t-label')} data-part="ext-setup-url-row">
      <Stack direction="row" gap={2} align="center" wrap>
        <span>{t('pair.setup.open_yourself')}</span>
        <code className={cx('num')}>{url}</code>
        <CopyButton text={url} label={t('pair.setup.copy_url')} />
      </Stack>
    </span>
  )

  // ------------------------------------------------------------------ the browser
  const showPicker =
    browsers.length > 1 &&
    (phase === 'offer' || phase === 'update' || phase === 'guide' || phase === 'update_guide' || phase === 'ready' || phase === 'not_ours' || phase === 'error')
  const picker = showPicker ? (
    <Stack direction="row" gap={2} align="center" wrap>
      <span className={cx('t-label')} id="ext-setup-browser-label">
        {t('pair.setup.choose_browser')}
      </span>
      <div role="radiogroup" aria-labelledby="ext-setup-browser-label" data-part="ext-setup-browsers">
        <Stack direction="row" gap={1} wrap>
          {browsers.map((b) => {
            const on = b.key === selected?.key
            return (
              <Button
                key={b.key}
                role="radio"
                aria-checked={on ? 'true' : 'false'}
                data-part="ext-setup-browser"
                data-key={b.key}
                variant={on ? 'default' : 'outline'}
                size="sm"
                onClick={() => setChoice(b.key)}
              >
                {b.name}
              </Button>
            )
          })}
        </Stack>
      </div>
    </Stack>
  ) : null

  const noBrowser =
    Array.isArray(data?.browsers) && browsers.length === 0 && (phase === 'offer' || phase === 'update' || phase === 'guide' || phase === 'update_guide' || phase === 'ready') ? (
      <p className={cx('t-label')} data-part="ext-setup-no-browser">
        {t('pair.setup.no_browser_found')}
      </p>
    ) : null

  const flatpakCommand = browser && !browser.folder_visible ? flatpakAccessCommand(browser, path) : null
  const sandboxNotice =
    browser && browser.sandbox && !browser.folder_visible ? (
      <div data-part="ext-setup-sandbox">
        <Banner
          tone="warning"
          icon="lock"
          title={t(browser.sandbox === 'flatpak' ? 'pair.setup.sandbox.flatpak_title' : 'pair.setup.sandbox.snap_title', { browser: browser.name })}
        >
          <Stack gap={2}>
            <span>{t(browser.sandbox === 'flatpak' ? 'pair.setup.sandbox.flatpak_body' : 'pair.setup.sandbox.snap_body')}</span>
            {flatpakCommand ? (
              <span className={cx('t-label')}>
                <Stack direction="row" gap={2} align="center" wrap>
                  <code className={cx('num')}>{flatpakCommand}</code>
                  <CopyButton text={flatpakCommand} label={t('pair.setup.sandbox.copy_command')} />
                </Stack>
              </span>
            ) : null}
          </Stack>
        </Banner>
      </div>
    ) : null

  const wslNotice = wsl ? (
    <div data-part="ext-setup-wsl">
      <Banner tone="info" icon="remote" title={t('pair.setup.wsl.title')}>
        <Stack gap={2}>
          {wsl.interop ? null : <span data-part="ext-setup-wsl-interop">{t('pair.setup.wsl.no_interop')}</span>}
          {wsl.windows_folder ? null : <span data-part="ext-setup-wsl-disk">{t('pair.setup.wsl.wsl_disk')}</span>}
          <span>{t('pair.setup.wsl.localhost', { ask: t('pair.setup.ask.action') })}</span>
        </Stack>
      </Banner>
    </div>
  ) : null

  // ------------------------------------------------------------------ the manual way (always there, folded)
  // A disclosure, closed by default (open when the button failed: then it is the way forward). The folder path is
  // not repeated when it is already on screen above it.
  const pathAbove = Boolean(path) && (phase === 'ready' || phase === 'not_ours')
  const manualOpen = manualToggled ?? phase === 'error'
  const manual = (
    <details
      data-part="ext-setup-manual"
      className={cx('t-body obmanual')}
      open={manualOpen}
      onToggle={(e) => {
        const open = (e.currentTarget as HTMLDetailsElement).open
        if (open !== manualOpen) setManualToggled(open)
      }}
    >
      <summary data-part="ext-setup-manual-toggle" className={cx('t-label')}>
        <Codicon name="chevron-right" size={12} className={cx('obmanual-caret')} />
        <span>{t('pair.setup.manual_title')}</span>
      </summary>
      <ol>
        <li>
          <Stack direction="row" gap={2} align="center" wrap>
            <span>{t('pair.setup.manual_open', { browser: browserName })}</span>
            <code className={cx('num')}>{url}</code>
            <CopyButton text={url} label={t('pair.setup.copy_url')} />
          </Stack>
        </li>
        <li>
          {t('pair.setup.manual_dev', { dev })} <span className={cx('t-label')}>{where}</span>
        </li>
        <li>
          {pathAbove ? (
            <span data-part="ext-setup-manual-load">{t('pair.setup.manual_load_above', { load })}</span>
          ) : (
            <Stack gap={1}>
              <span data-part="ext-setup-manual-load">{t('pair.setup.manual_load', { load })}</span>
              {pathRow('ext-setup-manual-path')}
              {folderReady ? null : <span className={cx('t-label')}>{t('pair.setup.manual_folder_later')}</span>}
            </Stack>
          )}
        </li>
        <li>{t('pair.setup.manual_code')}</li>
      </ol>
    </details>
  )

  // ------------------------------------------------------------------ last resort: Hermes helps
  const requestText = buildHermesRequest({ platform, path, browser, folderReady, ...(wsl ? { wsl } : {}) })
  const canAsk = canAskHermes(host)
  const startAsk = () => {
    if (ask === 'busy') return
    setAsk('busy')
    void askHermes(host, requestText).then((ok) => {
      if (mounted.current) setAsk(ok ? 'sent' : 'failed')
    })
  }
  // one line: a short title and the button on the same row; what the request promises (nothing sent before Send,
  // the browser profile untouched…) is the button's tooltip and the row's accessible description
  const askDesc = canAsk ? t('pair.setup.ask.desc') : t('pair.setup.ask.copy_desc')
  const askBox = (
    <div data-part="ext-setup-ask" className={cx('t-body obask')} title={askDesc}>
      <span className={cx('t-label')}>
        <Codicon name="comment-discussion" size={12} /> {t('pair.setup.ask.title')}
      </span>
      {!canAsk ? (
        <CopyButton text={requestText} label={t('pair.setup.ask.copy_label')} title={askDesc} />
      ) : ask === 'sent' ? (
        <span className={cx('t-label')} role="status">
          <Codicon name="pass" size={12} /> {t('pair.setup.ask.sent')}
        </span>
      ) : ask === 'failed' ? (
        <>
          <span className={cx('t-label')}>{t('pair.setup.ask.failed')}</span>
          <CopyButton text={requestText} label={t('pair.setup.ask.copy_label')} />
        </>
      ) : (
        <Button
          variant="outline"
          size="xs"
          data-part="ext-setup-ask-action"
          title={askDesc}
          aria-describedby="ext-setup-ask-desc"
          loading={ask === 'busy'}
          disabled={ask === 'busy'}
          onClick={startAsk}
        >
          {ask === 'busy' ? t('pair.setup.ask.busy') : t('pair.setup.ask.action')}
        </Button>
      )}
      <span id="ext-setup-ask-desc" className={cx('obsr')} data-part="ext-setup-ask-desc">
        {askDesc}
      </span>
    </div>
  )

  // ------------------------------------------------------------------ the steps (the same before and after the second click)
  /** The second click: writes the folder and opens the Extensions page and the folder; an update opens only the page. */
  const go = () => {
    if (!update && !busyRef.current) setClicked({ at: Date.now(), base: hello.data?.ext_pairing_seen_at })
    run(update)
  }
  /** "Open the Extensions page" (again): only the page. */
  const reopen = () => run(true)
  const posted = result !== null
  // the gesture in progress: its drawing of where to click, and the buttons to move between the gestures (the browser
  // tells nothing until the code is typed, so the person says when a gesture is done); it keeps its place across the
  // second click
  const at = GESTURES.indexOf(gesture)
  const statusOf = (id: Gesture): StepStatus => {
    const i = GESTURES.indexOf(id)
    return i < at ? 'done' : i > at ? 'waiting' : posted ? 'running' : 'waiting'
  }
  const current = (id: Gesture, text: string, art: ReactNode) =>
    id !== gesture ? (
      text
    ) : (
      <span className={cx('obstep')} data-part="ext-setup-step-current">
        <span>{text}</span>
        <span className={cx('obstep-row')}>
          {art}
          <span className={cx('obstep-nav')}>
            {at > 0 ? (
              <Button variant="ghost" size="xs" data-part="ext-setup-step-back" onClick={() => setGesture(GESTURES[at - 1])}>
                <Codicon name="arrow-left" size={12} />
                {t('pair.setup.art.back')}
              </Button>
            ) : null}
            {at < GESTURES.length - 1 ? (
              <Button variant="outline" size="xs" data-part="ext-setup-step-next" onClick={() => setGesture(GESTURES[at + 1])}>
                <Codicon name="check" size={12} />
                {t('pair.setup.art.next')}
              </Button>
            ) : null}
          </span>
        </span>
      </span>
    )
  /** Step 1: what the second click does (then: done, with the folder path). */
  const first = (label: string, doneLabel: string): Step => ({
    id: 'folder',
    label: `${n(1)} ${posted ? doneLabel : label}`,
    status: posted ? 'done' : busy ? 'running' : 'waiting',
    detail: posted ? pathRow() : undefined
  })
  const version = result?.version ?? data?.bundled_version ?? ''
  const updateSteps = (): Step[] => [
    first(t('pair.setup.step_update', { version }), t(repairRun ? 'pair.setup.step_restored' : 'pair.setup.step_updated', { version })),
    {
      id: 'reload',
      label: `${n(2)} ${t('pair.setup.step_reload', { browser: browserName })}`,
      status: posted ? 'running' : 'waiting',
      detail: (
        <span className={cx('obstep')}>
          <span>{t('pair.setup.step_reload_detail')}</span>
          <span className={cx('obstep-row')}>
            <ExtPageArt kind="reload" version={version} />
          </span>
        </span>
      )
    }
  ]
  // Edge keeps Developer mode in a side panel: the top-right drawing would point at the wrong place
  const devArt = browser?.key === 'edge' ? null : <ExtPageArt kind="dev" dev={dev} load={load} />
  const gestureSteps = (): Step[] => [
    first(t('pair.setup.step_open', { browser: browserName }), t('pair.setup.step_folder')),
    { id: 'dev', label: `${n(2)} ${t('pair.setup.step_dev', { dev })}`, status: statusOf('dev'), detail: current('dev', where, devArt) },
    {
      id: 'drag',
      label: `${n(3)} ${t('pair.setup.step_drag')}`,
      status: statusOf('drag'),
      detail: current('drag', t('pair.setup.step_drag_detail', { load }), <ExtPageArt kind="load" dev={dev} load={load} />)
    },
    { id: 'code', label: `${n(4)} ${t('pair.setup.step_code')}`, status: statusOf('code'), detail: current('code', t('pair.setup.step_code_detail'), null) }
  ]
  let body: ReactNode = null
  if (phase === 'loading') {
    body = null
  } else if (phase === 'manual') {
    const storeUrl = t('pair.install.store_url')
    body = (
      <Banner
        tone="info"
        icon="extensions"
        title={t('pair.install.title')}
        action={
          isSafeExternalUrl(storeUrl)
            ? { label: t('pair.install.store_link'), onClick: () => void maybePluginContext()?.os.openExternal(storeUrl) }
            : undefined
        }
      >
        {t('pair.install.body')}
      </Banner>
    )
  } else if (phase === 'not_ours') {
    body = (
      <Banner tone="warning" icon="folder" title={t('pair.setup.not_ours_title')} action={{ label: t('pair.setup.check_again'), onClick: recheck }}>
        <Stack gap={2}>
          <span>{t('pair.setup.not_ours_body')}</span>
          {pathRow()}
        </Stack>
      </Banner>
    )
  } else if (phase === 'error') {
    body = (
      <Banner tone="error" title={t('pair.setup.error_title')} action={{ label: tc('retry'), onClick: go }}>
        {t('pair.setup.error_body')}
      </Banner>
    )
  } else if (phase === 'offer' || phase === 'update' || phase === 'guide' || phase === 'update_guide' || phase === 'busy') {
    // before the second click (and while it runs): what the button offers; after the first one, the steps too
    const guide = phase === 'guide' || phase === 'update_guide' || (phase === 'busy' && shown)
    body = (
      <Stack gap={3}>
        <div className={cx('t-body')}>
          <strong className={cx('t-head')}>{update ? t(repair ? 'pair.setup.repair_title' : 'pair.setup.update_title') : t('pair.setup.title')}</strong>
          {/* with the steps on screen, they say it (and the step must fit a laptop window without scrolling) */}
          {guide ? null : (
            <p className={cx('t-label')}>
              {update
                ? t(repair ? 'pair.setup.repair_desc' : 'pair.setup.update_desc', { version: data?.bundled_version ?? '' })
                : t('pair.setup.desc', { browser: browserName })}
            </p>
          )}
        </div>
        {picker}
        {noBrowser}
        <Stack direction="row" gap={2} align="center" wrap>
          {guide ? (
            <Button data-part="ext-setup-go" loading={busy} disabled={busy} onClick={go}>
              <Codicon name={update ? 'sync' : 'extensions'} size={14} />
              {busy ? t('pair.setup.busy') : t(update ? 'pair.setup.update_open' : 'pair.setup.open_action', { browser: browserName })}
            </Button>
          ) : (
            <Button data-part="ext-setup-action" loading={busy} disabled={busy} onClick={() => setShown(true)}>
              <Codicon name={update ? 'sync' : 'extensions'} size={14} />
              {busy ? t('pair.setup.busy') : update ? t(repair ? 'pair.setup.repair_action' : 'pair.setup.update_action') : t('pair.setup.action')}
            </Button>
          )}
        </Stack>
        {readFailed && !data ? (
          <p className={cx('t-label')} role="status" data-part="ext-setup-read-failed">
            {t('pair.setup.read_failed')}
          </p>
        ) : null}
        {guide ? <StepProgress steps={update ? updateSteps() : gestureSteps()} label={t('pair.setup.steps_label')} /> : null}
      </Stack>
    )
  } else if (phase === 'ready') {
    body = (
      <Stack gap={2}>
        <Stack direction="row" gap={3} justify="between" align="center" wrap>
          <Stack gap={1}>
            <span className={cx('t-body')}>
              <Codicon name="pass" size={14} /> {t('pair.setup.ready_title')}
            </span>
            {pathRow()}
          </Stack>
          <Stack direction="row" gap={2} align="center" wrap>
            <Button variant="outline" size="sm" data-part="ext-setup-action" onClick={reopen}>
              <Codicon name="extensions" size={14} />
              {t('pair.setup.reopen')}
            </Button>
            <Button variant="outline" size="sm" data-part="ext-setup-show-folder" onClick={() => showFolder(path)}>
              <Codicon name="folder-opened" size={14} />
              {t('pair.setup.show_folder')}
            </Button>
          </Stack>
        </Stack>
        {picker}
        {noBrowser}
      </Stack>
    )
  } else if (phase === 'done' && result && result.action === 'updated' && reloaded) {
    // the browser runs the new version: said once, and the dialog waits for OK (it never closes by itself)
    body = (
      <div data-part="ext-setup-updated">
        <EmptyView
          compact
          icon="pass-filled"
          title={t('pair.setup.updated_title')}
          description={t(repairRun ? 'pair.setup.step_restored' : 'pair.setup.step_updated', { version: result.version })}
          action={
            <Button data-part="ext-setup-ok" onClick={() => onDone?.()}>
              {t('pair.setup.ok')}
            </Button>
          }
        />
      </div>
    )
  } else if (phase === 'done' && result) {
    const problem = result.open_problem && result.open_problem !== 'disabled' ? result.open_problem : 'failed'
    body = (
      <Stack gap={3}>
        {result.opened.extensions_page ? (
          <Stack gap={1}>
            <p className={cx('t-label')} role="status" data-part="ext-setup-opened">
              {result.opened.folder ? t('pair.setup.opened', { browser: browserName }) : t('pair.setup.opened_page_only', { browser: browserName })}
            </p>
            {urlRow}
          </Stack>
        ) : (
          <div data-part="ext-setup-not-opened">
            <Banner tone="warning" icon="browser" title={t('pair.setup.not_opened_title', { browser: browserName })}>
              <Stack gap={2}>
                <span>
                  {wsl && !wsl.interop && problem === 'unsupported' ? t('pair.setup.wsl.no_interop') : t(`pair.setup.problem.${problem}`, { browser: browserName })}
                </span>
                {urlRow}
              </Stack>
            </Banner>
          </div>
        )}
        <Stack direction="row" gap={2} align="center" wrap>
          <Button variant="outline" size="sm" data-part="ext-setup-open-page" onClick={reopen}>
            <Codicon name="extensions" size={14} />
            {t('pair.setup.reopen')}
          </Button>
          <Button variant="outline" size="sm" data-part="ext-setup-show-folder" onClick={() => showFolder(result.path)}>
            <Codicon name="folder-opened" size={14} />
            {t('pair.setup.show_folder')}
          </Button>
        </Stack>
        <StepProgress steps={result.action === 'updated' ? updateSteps() : gestureSteps()} label={t('pair.setup.steps_label')} />
      </Stack>
    )
  }

  const withExtras = phase !== 'loading' && phase !== 'manual'
  // the steps on screen (before and after the second click) already are the way, step by step
  const showManual = withExtras && phase !== 'done' && !(shown && (phase === 'guide' || phase === 'update_guide' || phase === 'busy'))

  return (
    <div data-part="ext-setup" data-phase={phase} aria-busy={phase === 'loading' || phase === 'busy' ? true : undefined}>
      {withExtras ? (
        <Stack gap={3}>
          {body}
          {wslNotice}
          {sandboxNotice}
          {showManual ? manual : null}
          {/* the request is about a first install: not along an update */}
          {(shown && update && !result) || result?.action === 'updated' ? null : askBox}
        </Stack>
      ) : (
        body
      )}
    </div>
  )
}
