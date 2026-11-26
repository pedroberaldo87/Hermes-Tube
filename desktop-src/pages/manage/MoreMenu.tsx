// Manage's "More" menu (one button in the header, so the header does not grow): History, Export backup, Import backup…
// Export says it started (the page cannot know whether the save dialog was cancelled) and, while it runs, that it is
// running. Import asks first in a small dialog that says what happens (it adds what is missing, keeps what is here as
// it is, brings the video states, deletes nothing, never queues an unsubscription), then shows what came in; a refusal
// by the backend shows its reason too. A file from a newer HermesTube, or one that is not a backup, stops before that. The file input is our own hidden element (nothing of the app's markup is
// read); the reading and the requests live in ./backup.ts.
import { Button, Codicon, DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger, host } from '@hermes/plugin-sdk'
import { type ChangeEvent, useRef, useState } from 'react'
import type { DataReport } from '../../../shared/api-types'
import { ApprovalCard, Banner, DialogFrame, Stack, Stat, useLocale } from '../../components'
import { openDialog } from '../../lib/dialogs'
import { type Translate, errorText, useT } from '../../lib/i18n'
import { invalidateRest, toApiError } from '../../lib/rest'
import { cx } from '../../lib/style'
import { type BackupFile, MAX_IMPORT_BYTES, exportBackup, formatBytes, importBackup, readBackup } from './backup'
import { useManageStyles } from './style'

/** The header's "More" menu and, when a file was chosen, the import dialog. */
export function ManageMore() {
  const t = useT('manage')
  const tc = useT()
  const locale = useLocale()
  const fileRef = useRef<HTMLInputElement>(null)
  const [pending, setPending] = useState<BackupFile | null>(null)
  const [exporting, setExporting] = useState(false)

  const runExport = () => {
    if (exporting) return
    setExporting(true)
    host.notify({ kind: 'info', message: t('backup.exporting') })
    exportBackup().then(
      (name) => {
        setExporting(false)
        host.notify({ kind: 'success', message: t('backup.exported', { file: name }) })
      },
      (error: unknown) => {
        setExporting(false)
        host.notify({ kind: 'error', message: t('backup.export_failed', { error: errorText(tc, toApiError(error)) }) })
      }
    )
  }

  const onFile = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    // the same file can be picked again later
    e.target.value = ''
    if (!file) return
    void readBackup(file).then((read) => {
      if (read.ok) {
        setPending(read.backup)
        return
      }
      const message =
        read.error === 'too_big'
          ? t('backup.error_too_big', { max: formatBytes(MAX_IMPORT_BYTES, locale) })
          : t(read.error === 'unreadable' ? 'backup.error_unreadable' : read.error === 'newer' ? 'backup.error_newer' : 'backup.error_not_backup')
      host.notify({ kind: 'error', message })
    })
  }

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="sm" data-part="manage-more" aria-label={t('more.label')} title={t('more.label')}>
            <Codicon name="ellipsis" size={14} />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem data-part="manage-history" onSelect={() => openDialog('history')}>
            <Codicon name="history" size={14} />
            {t('more.history')}
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem data-part="manage-export" disabled={exporting} onSelect={runExport}>
            <Codicon name="cloud-download" size={14} />
            {t('more.export')}
          </DropdownMenuItem>
          <DropdownMenuItem data-part="manage-import" onSelect={() => fileRef.current?.click()}>
            <Codicon name="cloud-upload" size={14} />
            {t('more.import')}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <input
        ref={fileRef}
        type="file"
        accept=".json,application/json"
        hidden
        tabIndex={-1}
        aria-hidden="true"
        data-part="backup-file"
        onChange={onFile}
      />
      {pending ? <ImportDialog backup={pending} onClose={() => setPending(null)} /> : null}
    </>
  )
}

export type ImportPhase = { kind: 'confirm' } | { kind: 'importing' } | { kind: 'done'; report: DataReport } | { kind: 'failed'; message: string }

export interface ImportDialogProps {
  backup: BackupFile
  onClose: () => void
  /** Preview only: opens in a fixed phase. */
  initial?: ImportPhase
}

/** Why the import failed; for `invalid`, the backend's own reason too (it names what is wrong, never the file's content). */
function importErrorText(tc: Translate, error: unknown): string {
  const api = toApiError(error)
  const text = errorText(tc, api)
  return api.code === 'invalid' && api.message && api.message !== text ? `${text} (${api.message})` : text
}

function contentsLine(t: Translate, fmt: (n: number) => string, b: BackupFile): string {
  return t('backup.contents', { channels: fmt(b.counts.channels), folders: fmt(b.counts.folders), tabs: fmt(b.counts.tabs) })
}

/** Confirm → importing → what came in (or why it did not). */
export function ImportDialog({ backup, onClose, initial }: ImportDialogProps) {
  useManageStyles()
  const t = useT('manage')
  const tc = useT()
  const locale = useLocale()
  const [phase, setPhase] = useState<ImportPhase>(initial ?? { kind: 'confirm' })
  const fmt = (n: number) => new Intl.NumberFormat(locale).format(n)

  const run = () => {
    setPhase({ kind: 'importing' })
    importBackup(backup.data).then(
      (report) => {
        setPhase({ kind: 'done', report })
        // everything may have changed: every screen reads again
        void invalidateRest().catch(() => undefined)
      },
      (error: unknown) => setPhase({ kind: 'failed', message: t('backup.import_failed', { error: importErrorText(tc, error) }) })
    )
  }

  const busy = phase.kind === 'importing'
  let body
  let footer = null
  if (phase.kind === 'done') {
    const r = phase.report
    body = (
      <Stack gap={4}>
        <Banner tone="info" icon="pass" title={t('backup.done_title')}>
          {t('backup.done_desc')}
        </Banner>
        <div className={cx('mbackup-stats')} data-part="backup-report">
          <Stat label={t('backup.report.channels')} value={r.channels} />
          <Stat label={t('backup.report.folders')} value={r.folders} />
          <Stat label={t('backup.report.tags')} value={r.tags} />
          <Stat label={t('backup.report.tabs')} value={r.tabs} />
          <Stat label={t('backup.report.videos')} value={r.videos} />
          {r.skipped ? <Stat label={t('backup.report.skipped')} value={r.skipped} /> : null}
        </div>
        {r.warnings.length ? (
          <Banner tone="info" title={t('backup.warnings')}>
            <ul className={cx('mbackup-warnings')}>
              {r.warnings.map((w) => (
                <li key={w}>{w}</li>
              ))}
            </ul>
          </Banner>
        ) : null}
      </Stack>
    )
    footer = (
      <Button size="sm" onClick={onClose}>
        {t('backup.close')}
      </Button>
    )
  } else {
    body = (
      <Stack gap={3}>
        {phase.kind === 'failed' ? <Banner tone="error">{phase.message}</Banner> : null}
        <ApprovalCard
          autoFocus
          tone="default"
          title={t('backup.confirm_title')}
          description={
            <>
              <span className={cx('mbackup-file')}>{backup.name}</span> · {formatBytes(backup.size, locale)} · {contentsLine(t, fmt, backup)}
            </>
          }
          effects={[t('backup.effect_merge'), t('backup.effect_existing'), t('backup.effect_videos'), t('backup.effect_keep'), t('backup.effect_queue')]}
          confirmLabel={busy ? t('backup.importing') : t('backup.confirm')}
          cancelLabel={t('backup.cancel')}
          busy={busy}
          onConfirm={run}
          onCancel={onClose}
        />
      </Stack>
    )
  }

  return (
    <DialogFrame title={t('backup.title')} onClose={busy ? () => undefined : onClose} size="sm" footer={footer}>
      <div data-part="backup-import" data-phase={phase.kind} aria-busy={busy || undefined}>
        {body}
      </div>
    </DialogFrame>
  )
}
