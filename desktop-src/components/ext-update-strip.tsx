// The strip of the extension update (components/ext-update.tsx): its look and words by step, the full amber notice
// while a living browser has a step left, and the calm line for a browser that only did not respond.
// The strip says "open the extension and click Update" only when every browser with a step left has that Update (it
// reports a version, older: lib/ext-update.ts `updatesItself`); the dialog is then the other way. An extension that
// reports no version, or the shipped number with other files (`otherFiles`), has no Update of its own: the strip's
// button then opens the dialog as the way to update, and for the same number the strip says it does not run the files
// Hermes ships.
import type { ReactNode } from 'react'
import type { Device } from '../../shared/api-types'
import { type ExtUpdatePhase, type ShippedExtension, otherFiles, updatesItself } from '../lib/ext-update'
import type { Translate } from '../lib/i18n'
import { cx } from '../lib/style'
import { ExtPageArt } from './ext-page-art'
import { failedNote } from './ext-update-browsers'
import { Banner, type BannerProps } from './Page'

export interface StripNotice {
  props: BannerProps
  text: ReactNode
  /** The folder's path (and its copy button) follows the text. */
  withPath: boolean
  /** The drawing of the Reload button, and the other-folder help under it. */
  art: ReactNode
  /** What is wrong, without a step: the strip's only words while the dialog is open (D-13). */
  summary: string | null
}

export interface StripNoticeInput {
  t: Translate
  tc: Translate
  phase: ExtUpdatePhase
  /** The browsers the strip names, first the one named. */
  named: readonly Device[]
  shipped: ShippedExtension | null
  bundled: string
  /** The write found the shipped files already in the folder. */
  inPlace: boolean
  /** The browser named by the Reload step. */
  browser: string
  /** The Extensions page's address, when it did not open by itself. */
  address: ReactNode
  /** The other-folder help, when shown. */
  otherFolder: ReactNode
  version: string
  /** "Open the Extensions page" again. */
  reopen: { label: string; onClick: () => void }
  /** Opens the dialog. */
  show: () => void
}

/** The strip's words and button for the step the click is at. */
export function stripNotice({ t, tc, phase, named, shipped, bundled, inPlace, browser, address, otherFolder, version, reopen, show }: StripNoticeInput): StripNotice {
  let props: BannerProps
  let text: ReactNode = null
  let withPath = false
  let art: ReactNode = null
  // the browser the strip names: older, or the same number with other files
  const first = named[0] ?? null
  const name = first?.name?.trim() || t('pair.unnamed')
  const files = first ? otherFiles(first, shipped) : false
  const said = first ? (files ? t('update_banner.offer_files', { name }) : t('update_banner.offer', { name, bundled })) : null
  if (phase === 'offer' || phase === 'busy') {
    // the popup's Update is offered only when every browser with a step left has it (a reported version, older);
    // otherwise the button is the way
    const self = named.every((d) => updatesItself(d, shipped))
    const label = phase === 'busy' ? 'update_banner.busy' : self ? 'update_banner.other_way' : 'pair.setup.update_action'
    props = { tone: 'warning', strong: true, icon: 'extensions', title: t('update_banner.title'), action: { label: t(label), onClick: show } }
    text = self ? `${said} ${t('update_banner.self')}` : said
  } else if (phase === 'reload') {
    props = { tone: 'warning', strong: true, icon: 'sync', title: t(inPlace ? 'update_banner.in_place' : 'update_banner.updated'), action: reopen }
    text = t('pair.setup.step_reload', { browser })
    if (address) text = <>{text}. {address}</>
    art = (
      <>
        <ExtPageArt kind="reload" size="small" version={version} />
        {otherFolder}
      </>
    )
  } else if (phase === 'other_folder') {
    props = { tone: 'warning', strong: true, icon: 'folder', title: t('update_banner.title'), action: reopen }
    // the click created the folder, so the browser cannot be loading it: a fact, for an older number and the same one
    text = t('update_banner.loads_other_folder', { browser })
    withPath = true
  } else if (phase === 'not_ours') {
    props = { tone: 'warning', strong: true, icon: 'folder', title: t('pair.setup.not_ours_title'), action: { label: t('pair.setup.check_again'), onClick: show } }
    text = t('pair.setup.not_ours_body')
    withPath = true
  } else {
    props = { tone: 'error', title: t('pair.setup.error_title'), action: { label: tc('retry'), onClick: show } }
  }
  return { props, text, withPath, art, summary: said }
}

/** The full notice, while a living browser has a step left. */
export function strongStrip(phase: ExtUpdatePhase, { props, text, withPath, art }: StripNotice, path: string, pathRow: ReactNode): ReactNode {
  return (
    <div data-part="ext-update" data-phase={phase}>
      <Banner {...props}>
        {text}
        {withPath && path ? pathRow : null}
        {art}
      </Banner>
    </div>
  )
}

/**
 * The strip while the dialog is open: the title and what is wrong, no step, no drawing, no button. The dialog holds
 * the one instruction (D-13); closing it brings the full notice back.
 */
export function summaryStrip(phase: ExtUpdatePhase, t: Translate, { props, summary }: StripNotice): ReactNode {
  const tone = props.tone === 'error' ? 'error' : 'warning'
  return (
    <div data-part="ext-update" data-phase={phase} data-summary="true">
      <Banner tone={tone} icon={tone === 'error' ? undefined : 'extensions'} title={t('update_banner.title')}>
        {summary}
      </Banner>
    </div>
  )
}

/** A browser that only did not respond: a calm line with Disconnect, no deadline. */
export function calmStrip(t: Translate, silentList: ReactNode, failed: string | null): ReactNode {
  return (
    <div data-part="ext-update" data-phase="silent">
      <Banner tone="info" icon="debug-disconnect">
        {silentList}
        {failedNote(t, failed)}
      </Banner>
    </div>
  )
}

/** Both, stacked, when there are both. */
export function stripStack(strong: ReactNode, calm: ReactNode): ReactNode {
  return strong && calm ? (
    <div className={cx('banner-stack')} data-part="ext-update-stack">
      {strong}
      {calm}
    </div>
  ) : (strong ?? calm)
}
