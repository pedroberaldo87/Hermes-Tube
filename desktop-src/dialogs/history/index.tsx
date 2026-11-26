// History (dialog `history`, opened from Manage ▸ More ▸ History; registered in main.tsx/DIALOGS).
//   data     GET /changes newest first, HISTORY_PAGE at a time; \"Show older changes\" reads the next page by `before_id`;
//            when the first page is read again (new entries pushed it up), the entries between it and the older pages
//            already shown are read too, so none goes missing; \"Show older\" goes away once a page comes back short
//   row      who (you, Hermes, the browser, a routine) · when · what, in one line (two below ~480 px, style.ts); a
//            history group is one row
//   undo     POST /changes/{id}/undo where the backend can (not an import, not twice); undoing a row undoes its group;
//            a refusal says why (an unsubscription already done points to Resubscribe in Cleanup) and the list is read
//            again; \"already undone\" marks the row as undone, \"already executed\"/\"not undoable\" take its button off
//   live     a change made in the browser shows up within 10 s while the window is visible (lib/live)
//   states   loading · empty (with the way out) · error with retry
// Rules: only lib/, components/ and shared/. Text through useT('history').
import { Button, Codicon, host } from '@hermes/plugin-sdk'
import { useEffect, useMemo, useRef, useState } from 'react'
import type { Actor, ChangeRecord } from '../../../shared/api-types'
import { DialogFrame, EmptyView, ErrorView, LoadingState, Stack, formatRelative, useLocale } from '../../components'
import type { DialogControls } from '../../lib/dialogs'
import { type Translate, errorText, useT } from '../../lib/i18n'
import { LIVE_ROUTES, useLibraryLive } from '../../lib/live'
import { invalidateRest, restCall, toApiError, useRest } from '../../lib/rest'
import { cx } from '../../lib/style'
import { HISTORY_PAGE, type HistoryRow, canUndo, groupChanges, lineOf, mergeEntries } from './model'
import { useHistoryStyles } from './style'

export { HISTORY_PAGE } from './model'

/** Most pages read to fill the space between the first page and the older ones already shown. */
const GAP_PAGES_MAX = 10

const ACTOR_ICON: Record<Actor, string> = {
  user: 'account',
  hermes: 'sparkle',
  extension: 'browser',
  routine: 'watch'
}

/** The `history` dialog takes no props of its own (`DialogProps['history']` is empty) — only the controls. */
export type HistoryDialogProps = DialogControls

export function HistoryDialog({ onClose }: HistoryDialogProps) {
  const t = useT('history')
  const tc = useT()
  const locale = useLocale()
  useHistoryStyles()
  useLibraryLive()
  const first = useRest('GET /changes', { query: { limit: HISTORY_PAGE } })
  const folders = useRest('GET /folders', {})
  const [older, setOlder] = useState<ChangeRecord[]>([])
  /** At least one older page was read (then `olderFull` says whether there may be more). */
  const [olderLoaded, setOlderLoaded] = useState(false)
  const [olderFull, setOlderFull] = useState(true)
  /** `older` holds every entry below this id (down to its oldest); `null` before the first older page. */
  const olderTop = useRef<number | null>(null)
  const gapRun = useRef(0)
  const [loadingMore, setLoadingMore] = useState(false)
  const [moreError, setMoreError] = useState<unknown>(null)
  const [busy, setBusy] = useState<ReadonlySet<number>>(new Set())
  /** Undone here, before the next read says so (id → time). */
  const [undoneHere, setUndoneHere] = useState<ReadonlyMap<number, number>>(new Map())
  /** Rows whose undo the backend refused for good (already executed, not undoable any more). */
  const [refused, setRefused] = useState<ReadonlySet<number>>(new Set())

  const folderNames = useMemo(() => new Map((folders.data?.items ?? []).map((f) => [f.id, f.name])), [folders.data])
  const firstItems = first.data?.items
  const rows = useMemo(() => {
    if (!Array.isArray(firstItems)) return null
    const merged = mergeEntries(firstItems, older).map((c) => (c.undone_at == null && undoneHere.has(c.id) ? { ...c, undone_at: undoneHere.get(c.id) ?? null } : c))
    return groupChanges(merged)
  }, [firstItems, older, undoneHere])
  const hasMore = olderLoaded ? olderFull : (firstItems?.length ?? 0) >= HISTORY_PAGE

  // the first page read again after older pages were shown: read what lies between them (bounded), or, if that read
  // fails, go back to the first page alone (never a list with a hole in it)
  useEffect(() => {
    const top = olderTop.current
    if (!Array.isArray(firstItems) || top === null || firstItems.length < HISTORY_PAGE) return undefined
    const oldestFirst = Math.min(...firstItems.map((c) => c.id))
    if (!(oldestFirst > top)) return undefined
    const run = ++gapRun.current
    let cancelled = false
    void (async () => {
      let before = oldestFirst
      const found: ChangeRecord[] = []
      try {
        for (let i = 0; i < GAP_PAGES_MAX; i++) {
          const page = await restCall('GET /changes', { query: { limit: HISTORY_PAGE, before_id: before } })
          found.push(...page.items)
          const oldest = page.items.length ? Math.min(...page.items.map((c) => c.id)) : top
          if (page.items.length < HISTORY_PAGE || oldest <= top) break
          before = oldest
          if (i === GAP_PAGES_MAX - 1) throw new Error('history gap too long')
        }
      } catch {
        if (cancelled || run !== gapRun.current) return
        olderTop.current = null
        setOlder([])
        setOlderLoaded(false)
        setOlderFull(true)
        return
      }
      if (cancelled || run !== gapRun.current) return
      olderTop.current = oldestFirst
      setOlder((o) => mergeEntries(found, o))
    })()
    return () => {
      cancelled = true
    }
  }, [firstItems])

  const line = (row: HistoryRow) => {
    const l = lineOf(row.lead, { folderName: (id) => folderNames.get(id) ?? null })
    return t(`line.${l.key}`, l.vars)
  }

  const loadMore = () => {
    const all = mergeEntries(firstItems ?? [], older)
    const last = all[all.length - 1]
    if (!last || loadingMore) return
    setLoadingMore(true)
    setMoreError(null)
    restCall('GET /changes', { query: { limit: HISTORY_PAGE, before_id: last.id } }).then(
      (page) => {
        // everything below the first page as it was read is now contiguous down to this page
        if (olderTop.current === null) olderTop.current = last.id
        setOlder((o) => mergeEntries(o, page.items))
        setOlderLoaded(true)
        setOlderFull(page.items.length >= HISTORY_PAGE)
        setLoadingMore(false)
      },
      (error: unknown) => {
        setMoreError(error)
        setLoadingMore(false)
      }
    )
  }

  const undo = (row: HistoryRow) => {
    const what = line(row)
    setBusy((s) => new Set(s).add(row.id))
    const done = () =>
      setBusy((s) => {
        const next = new Set(s)
        next.delete(row.id)
        return next
      })
    restCall('POST /changes/{id}/undo', { path: { id: row.id } }).then(
      (res) => {
        const now = Math.floor(Date.now() / 1000)
        setUndoneHere((m) => {
          const next = new Map(m)
          for (const id of row.ids) next.set(id, now)
          for (const c of res.undone ?? []) next.set(c.id, c.undone_at ?? now)
          return next
        })
        done()
        host.notify({ kind: 'success', message: t('toast.undone', { what }) })
        void invalidateRest(...LIVE_ROUTES).catch(() => undefined)
      },
      (error: unknown) => {
        done()
        const api = toApiError(error)
        if (api.code === 'undo_refused' && api.reason === 'already_undone') {
          const now = Math.floor(Date.now() / 1000)
          setUndoneHere((m) => {
            const next = new Map(m)
            for (const id of row.ids) if (!next.has(id)) next.set(id, now)
            return next
          })
        } else if (api.code === 'undo_refused' && (api.reason === 'already_executed' || api.reason === 'not_undoable')) {
          setRefused((s) => new Set(s).add(row.id))
        }
        host.notify({ kind: 'error', message: undoError(t, tc, error) })
        // someone else changed this entry: what the list shows is old
        void invalidateRest('GET /changes').catch(() => undefined)
      }
    )
  }

  let body
  if (!rows) {
    body = first.error ? (
      <ErrorView error={first.error} title={t('error.title')} onRetry={() => void first.refetch()} />
    ) : (
      <div data-part="history-skeleton">
        <LoadingState />
      </div>
    )
  } else if (!rows.length) {
    body = (
      <EmptyView
        icon="history"
        title={t('empty.title')}
        description={t('empty.description')}
        action={
          <Button variant="outline" size="sm" onClick={onClose}>
            {t('empty.action')}
          </Button>
        }
      />
    )
  } else {
    const now = Date.now()
    body = (
      <div data-part="history" className={cx('hlist')}>
        <Stack gap={3}>
        <div className={cx('sgroup')}>
          <div role="list" aria-label={tc('dialogs.history')}>
            {rows.map((row) => {
              const what = line(row)
              const who = t(`actor.${row.actor}`)
              const when = formatRelative(row.ts, now, locale)
              return (
                <div key={row.id} role="listitem" className={cx('srow')} data-part="history-row" data-id={row.id} data-actor={row.actor} data-undone={row.undone || undefined}>
                  <span className={cx('approval-icon')} aria-hidden="true">
                    <Codicon name={ACTOR_ICON[row.actor] ?? 'history'} size={15} />
                  </span>
                  <div className={cx('srow-main')}>
                    <div className={cx('srow-line t-body')}>
                      <span className={cx('srow-subject')} title={what}>
                        {what}
                      </span>
                    </div>
                    <div className={cx('srow-reason t-label num')}>
                      {t('meta', { who, when })}
                      {row.size > 1 ? ` · ${t('group', { count: row.size })}` : ''}
                    </div>
                  </div>
                  <div className={cx('srow-actions')}>
                    {row.undone ? (
                      <span className={cx('srow-reason t-label')} data-part="history-undone">
                        {t('undone')}
                      </span>
                    ) : canUndo(row) && !refused.has(row.id) ? (
                      <Button
                        variant="ghost"
                        size="xs"
                        data-part="history-undo"
                        aria-label={t('undo_label', { what })}
                        disabled={busy.has(row.id)}
                        onClick={() => undo(row)}
                      >
                        {t('undo')}
                      </Button>
                    ) : null}
                  </div>
                </div>
              )
            })}
          </div>
        </div>
        {moreError ? <ErrorView compact error={moreError} title={t('error.more')} onRetry={loadMore} /> : null}
        {hasMore && !moreError ? (
          <div className={cx('state-actions')}>
            <Button variant="outline" size="sm" data-part="history-more" disabled={loadingMore} onClick={loadMore}>
              {loadingMore ? t('loading_more') : t('more')}
            </Button>
          </div>
        ) : null}
        </Stack>
      </div>
    )
  }

  return (
    <DialogFrame title={tc('dialogs.history')} description={t('description')} onClose={onClose}>
      {body}
    </DialogFrame>
  )
}

/** Why an undo was refused, in words (an executed unsubscription has its own way back). */
function undoError(t: Translate, tc: Translate, error: unknown): string {
  const api = toApiError(error)
  if (api.code === 'undo_refused' && api.reason === 'already_executed') return tc('already_executed')
  if (api.code === 'undo_refused' && api.reason === 'already_undone') return t('toast.already_undone')
  return t('toast.undo_failed', { error: errorText(tc, api) })
}
