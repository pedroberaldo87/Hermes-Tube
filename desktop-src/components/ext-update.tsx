// The update strip at the top of every HermesTube tab (Subscriptions, Manage, Cleanup, Extras, Watch): a recent browser
// (paired, not revoked, seen in the last 7 days) runs an older extension than the one the plugin ships, or other files
// under the same version (its build stamp is not the shipped one: lib/ext-update.ts `needsUpdate`). One place
// decides it: `ExtUpdateStrip`, rendered once by the single page under its header (components/SectionNav.tsx), never by
// the tabs themselves. Show first, then take the person to the browser:
//   1. the strip's "Update the extension" only opens a dialog: the drawing of the Reload button on the HermesTube card,
//      the steps and the browsers it is for; nothing is written or opened, and closing it there changes nothing;
//   2. the dialog's "Update and open {browser}" sends `POST /extension/setup` with the browser Hermes found (the one the
//      device names, else the first) and `open_folder: false`: the backend rewrites the folder and opens only that
//      browser's Extensions page. The drawing stays on screen, with a link that opens the page again;
//   3. `GET /devices` is read again every `RELOAD_POLL_MS` while the window is visible, the dialog is open or a living
//      browser is expected to report (lib/ext-update.ts `livingBrowserWaits`). Each browser of the dialog shows
//      where it stands, by what it said (lib/ext-update.ts `browserUpdateState`), never by a timer of its own:
//        - it reports the new version and stamp → "updated";
//        - it talked after the click with the old copy → still the Reload step, with its drawing, for as long as it
//          takes (not reloaded yet and reloaded from another folder look the same). After
//          `OTHER_FOLDER_HELP_AFTER_MS` the step also shows what to do if Reload was pressed and the browser is still
//          listed (another folder: the path, its copy button and "Open the Extensions page"), as a condition, never as
//          a fact;
//        - it has not talked since the click and is not alive → "didn't respond", with Disconnect (the person's click;
//          Hermes never disconnects by itself).
//      Once every living browser runs the new version the dialog says "Extension updated" and stays open until OK; the
//      browsers that did not respond stay listed there, with their button, and never hold it. Each name comes with
//      when it was last seen (two "Chrome — macOS" are told apart).
// The strip follows the same rule: the full amber notice while a living browser has a step left; a browser that only
// did not respond is a calm line with Disconnect (no deadline, never hidden). Never a second write by itself. A window
// connected to a Hermes on another computer shows no strip: nothing is written or opened there, and the extension
// offers its own Update. No close button on the strip: the dialog solves it. While the dialog is open the strip only
// sums up what is wrong (no step, no drawing, no button), so the person never reads two instructions at once.
// This file puts the parts together and names the browser the steps speak of:
//   - ./ext-update-model.ts: what is read and derived (the browsers and their pace, the folder, the click, the dialog);
//   - ./ext-update-write.ts: the write and Disconnect;
//   - ./ext-update-strip.tsx: the strip's words by step, the full notice and the calm line;
//   - ./ext-update-dialog.tsx: the dialog's steps, its end and its other notices;
//   - ./ext-update-browsers.tsx: the list of browsers.
import { CopyButton } from '@hermes/plugin-sdk'
import type { ReactNode } from 'react'
import { $extUpdateDialog, browserRows, extUpdatePhase, installedBrowserOf, otherFolderHelp } from '../lib/ext-update'
import { useT } from '../lib/i18n'
import { cx } from '../lib/style'
import { dialogFrame, doneBody, noticeBody, stepsBody } from './ext-update-dialog'
import { BrowserList } from './ext-update-browsers'
import { useExtUpdateModel } from './ext-update-model'
import { calmStrip, stripNotice, stripStack, strongStrip, summaryStrip } from './ext-update-strip'
import { disconnectBrowser, sendSetup } from './ext-update-write'

export interface ExtUpdate {
  /** The strip shows (a browser has a step left, or one did not respond). */
  active: boolean
  banner: ReactNode
  /** The update dialog while it is open; rendered whether the strip shows or not. */
  dialog: ReactNode
}

const OFF: ExtUpdate = { active: false, banner: null, dialog: null }

export function useExtUpdate(): ExtUpdate {
  const t = useT('onboarding')
  const tc = useT()
  const m = useExtUpdateModel()
  const { scope, run, open, leader, place, items, nowMs, setupData, bundled, shipped, outdated, input, live, silent, browsers, named, failed } = m

  const disconnect = (d: Parameters<typeof disconnectBrowser>[0]) => disconnectBrowser(d, { setRemoved: m.setRemoved, setFailed: m.setFailed, unnamed: t('pair.unnamed') })
  const rows = browserRows(open?.ids, items, outdated, input)
  const list = <BrowserList rows={rows} nowMs={nowMs} onDisconnect={disconnect} />
  const silentList = <BrowserList rows={silent.map((device) => ({ device, state: 'silent' as const }))} nowMs={nowMs} onDisconnect={disconnect} />

  const close = () => $extUpdateDialog.set(null)
  const frame = (phase: string, body: ReactNode) => dialogFrame(t, leader, close, phase, body)

  // a browser that only did not respond: a calm line with Disconnect, no deadline
  const calm = silent.length && !place.remote ? calmStrip(t, silentList, failed) : null

  if (open?.done && bundled !== null) {
    const done = frame('done', doneBody(t, open, bundled, close, list, failed))
    if (!live.length) return { active: calm !== null, banner: calm, dialog: done }
  }
  if (!place.known || place.remote || bundled === null || !outdated.length) return OFF
  if (!live.length) {
    // only browsers that did not respond: the calm line; an open dialog keeps its steps and its list
    if (!open) return { active: calm !== null, banner: calm, dialog: null }
  }

  const res = run?.result
  // the browser named by the steps and opened by "Open the Extensions page": the named device's, found by Hermes. Before
  // the write, without it, the first browser found (where the write opens the page). After the write, without it, the
  // device's own name and no browser sent: never one that may already run the shipped files
  const found = named.length ? installedBrowserOf(named[0], browsers) : null
  const target = found ?? (res ? null : (browsers[0] ?? null))
  const key = target?.key ?? null
  const browser = target?.name ?? (res ? named[0]?.name?.trim() : undefined) ?? t('pair.setup.browser_generic')

  const send = (first: boolean) => sendSetup(first, { scope, key, outdated, shipped })
  const show = () => $extUpdateDialog.set({ scope, done: false, ids: outdated.map((d) => d.id) })

  const phase = extUpdatePhase({ run })
  // the write found the shipped files already in the folder: nothing was written, only Reload is left
  const inPlace = res?.action === 'unchanged'
  const helpShown = otherFolderHelp({ run, outdated: live, nowMs })
  const path = res?.path ?? setupData?.path ?? ''
  const version = res?.version || bundled
  const reopen = { label: t('pair.setup.reopen'), onClick: () => send(false) }
  const retry = () => send(!res)
  // the page did not open by itself: its address, to type
  const address =
    res?.opened.extensions_page === false ? (
      <>
        {t('pair.setup.open_yourself')} <code className={cx('num')}>{target?.extensions_url ?? res.browser?.extensions_url ?? 'chrome://extensions/'}</code>
      </>
    ) : null
  const pathRow = (
    <span className={cx('t-label')}>
      {' '}
      <code className={cx('num')} data-part="ext-update-path">
        {path}
      </code>{' '}
      <CopyButton text={path} label={t('pair.setup.copy_path')} />
    </span>
  )
  // under the Reload step, after the delay: what to do if Reload was pressed and the browser is still listed; "Open the
  // Extensions page" is the step's own button, next to it
  const otherFolder = helpShown ? (
    <span className={cx('t-label')} data-part="ext-update-other-folder">
      {t('update_banner.other_folder_if', { browser })}
      {path ? pathRow : null}
    </span>
  ) : null

  const notice = stripNotice({ t, tc, phase, named, shipped, bundled, inPlace, browser, address, otherFolder, version, reopen, show })
  const body =
    phase === 'offer' || phase === 'busy' || phase === 'reload'
      ? stepsBody({ t, phase, open, inPlace, version, browser, text: notice.text, address, otherFolder, list, failed, reopen, go: () => send(true) })
      : noticeBody(t, phase, notice, retry, path, pathRow, list, failed)

  // with the dialog open the strip only sums up: the steps and their buttons are the dialog's alone (D-13)
  const strong = !live.length ? null : open ? summaryStrip(phase, t, notice) : strongStrip(phase, notice, path, pathRow)
  const banner = stripStack(strong, calm)

  return {
    active: banner !== null,
    banner,
    dialog: open ? frame(phase, body) : null
  }
}

/**
 * The strip and its dialog, in the one place that decides them: under the header of the single page (and above a tab
 * mounted on its own: previews, tests). Nothing while no browser has a step left.
 */
export function ExtUpdateStrip() {
  const u = useExtUpdate()
  return (
    <>
      {u.banner ? (
        <div className={cx('shell-strip')} data-part="shell-strip">
          {u.banner}
        </div>
      ) : null}
      {u.dialog}
    </>
  )
}
