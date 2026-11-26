// The dialog of the extension update (components/ext-update.tsx): the same steps as the strip, with the drawing of the
// Reload button on the HermesTube card, the browsers it is for and its buttons; the end ("Extension updated") that
// waits for OK; and, for the other steps, the strip's notice with its own button doing the work here (never another
// dialog). It shows what the strip decided; it reads and writes nothing itself.
import { Button, Codicon } from '@hermes/plugin-sdk'
import type { ReactNode } from 'react'
import type { ExtUpdateDialogState, ExtUpdatePhase } from '../lib/ext-update'
import type { Translate } from '../lib/i18n'
import { cx } from '../lib/style'
import { DialogFrame } from './DialogFrame'
import { ExtPageArt } from './ext-page-art'
import { failedNote } from './ext-update-browsers'
import type { StripNotice } from './ext-update-strip'
import { type Step, StepProgress } from './flows'
import { Banner, Stack } from './Page'
import { EmptyView } from './states'

/** The dialog's frame, rendered by one instance only (`leader`). */
export function dialogFrame(t: Translate, leader: boolean, onClose: () => void, phase: string, body: ReactNode): ReactNode {
  return leader ? (
    <DialogFrame title={t('pair.setup.update_action')} onClose={onClose}>
      <div data-part="ext-update-dialog" data-phase={phase}>
        {body}
      </div>
    </DialogFrame>
  ) : null
}

/** The end: every living browser runs the shipped files; waits for OK. What it says was decided at the click. */
export function doneBody(t: Translate, open: ExtUpdateDialogState, bundled: string, onOk: () => void, list: ReactNode, failed: string | null): ReactNode {
  const ok = (
    <Button data-part="ext-update-ok" onClick={onOk}>
      {t('pair.setup.ok')}
    </Button>
  )
  return (
    <Stack gap={3}>
      <EmptyView compact icon="pass-filled" title={t('pair.setup.updated_title')} description={t(open.unchanged ? 'pair.setup.step_now_runs' : open.files ? 'pair.setup.step_restored' : 'pair.setup.step_updated', { version: bundled })} action={ok} />
      {list}
      {failedNote(t, failed)}
    </Stack>
  )
}

export interface StepsBodyInput {
  t: Translate
  phase: ExtUpdatePhase
  open: ExtUpdateDialogState | null
  /** The write found the shipped files already in the folder. */
  inPlace: boolean
  version: string
  /** The browser named by the Reload step. */
  browser: string
  /** The strip's sentence, shown on top before the write. */
  text: ReactNode
  address: ReactNode
  otherFolder: ReactNode
  list: ReactNode
  failed: string | null
  reopen: { label: string; onClick: () => void }
  /** The write itself ("Update and open {browser}"). */
  go: () => void
}

/** Before and after the write: the two steps, the drawing, the browsers, and the button of the step. */
export function stepsBody({ t, phase, open, inPlace, version, browser, text, address, otherFolder, list, failed, reopen, go }: StepsBodyInput): ReactNode {
  const updated = phase === 'reload'
  const steps: Step[] = [
    {
      id: 'files',
      label: `1. ${t(updated ? (inPlace ? 'pair.setup.step_in_place' : open?.files ? 'pair.setup.step_restored' : 'pair.setup.step_updated') : 'pair.setup.step_update', { version })}`,
      status: updated ? 'done' : phase === 'busy' ? 'running' : 'waiting'
    },
    {
      id: 'reload',
      label: `2. ${t('pair.setup.step_reload', { browser })}`,
      status: updated ? 'running' : 'waiting',
      detail: (
        <>
          {t('pair.setup.step_reload_detail')}
          <ExtPageArt kind="reload" version={version} />
          {updated ? otherFolder : null}
        </>
      )
    }
  ]
  const busy = phase === 'busy'
  return (
    <Stack gap={3}>
      <p className={cx('t-body')}>{updated ? t(inPlace ? 'update_banner.in_place' : 'update_banner.updated') : text}</p>
      {address ? <p className={cx('t-label')}>{address}</p> : null}
      <StepProgress steps={steps} label={t('pair.setup.steps_label')} />
      {list}
      {failedNote(t, failed)}
      <Stack direction="row" gap={2} wrap>
        {updated ? (
          <Button variant="outline" size="sm" data-part="ext-update-reopen" onClick={reopen.onClick}>
            <Codicon name="extensions" size={14} />
            {reopen.label}
          </Button>
        ) : (
          <Button data-part="ext-update-go" loading={busy} disabled={busy} onClick={go}>
            <Codicon name="sync" size={14} />
            {busy ? t('update_banner.busy') : t('pair.setup.update_open', { browser })}
          </Button>
        )}
      </Stack>
    </Stack>
  )
}

/** The other steps (another folder, a folder not ours, an error): the strip's notice, its button doing the work here. */
export function noticeBody(t: Translate, phase: ExtUpdatePhase, notice: StripNotice, retry: () => void, path: string, pathRow: ReactNode, list: ReactNode, failed: string | null): ReactNode {
  const { props, text, withPath } = notice
  const action = phase === 'not_ours' || phase === 'error' ? { ...props.action!, onClick: retry } : props.action
  return (
    <Stack gap={3}>
      <Banner {...props} strong={false} action={action}>
        {text}
        {withPath && path ? pathRow : null}
      </Banner>
      {list}
      {failedNote(t, failed)}
    </Stack>
  )
}
