// "In the browser": how HermesTube shows up on youtube.com, kept by the plugin and shared with the extension
// (GET /prefs/browser, PATCH /prefs/browser with only the key that changed). Shown under the connected browsers, only
// when a browser is paired. Two choices: where the bar goes (YouTube's menu, docked on the right, off) and "only
// favorites in the browser". Optimistic: the choice moves at once and goes back, with a toast, if the write fails.
// A write that worked shows what the server stored (its answer goes into the cache), even if the read after it fails.
// The extension reads it on its next state read (up to 30 s, or at once when the tab gets focus), which the note says.
// The home options of the next round are stored by the plugin already but not shown here.
// A failed read is never blank: a route the running Hermes does not know yet (the plugin was updated with Hermes open)
// asks for a restart; any other error says so. Both offer "Try again" and stay on screen while the read is retried.
import { SegmentedControl, Switch, host } from '@hermes/plugin-sdk'
import { useId, useRef, useState } from 'react'
import type { BarPosition, BrowserPrefs, BrowserPrefsPatch } from '../../../shared/api-types'
import { STATUS_POLL_MS } from '../../../shared/ids'
import { Banner, Section } from '../../components'
import { errorText, useT } from '../../lib/i18n'
import { invalidateRest, isMissingRoute, restCall, toApiError, updateRestData, useLastError, useRest, useRetryOnError } from '../../lib/rest'
import { cx } from '../../lib/style'
import { useWindowVisible } from './parts'

const POSITIONS: readonly BarPosition[] = ['left', 'right', 'off']

export function BrowserPrefsSection() {
  const t = useT('onboarding')
  const tc = useT()
  const visible = useWindowVisible()
  // read again while the window is visible: a choice saved from the extension's popup shows here (the optimistic
  // layer of a write in flight stays on top); a route this Hermes does not know is not read again by itself
  const query = useRest('GET /prefs/browser', {}, { refetchInterval: (_d, err) => (visible && !(err && isMissingRoute(err)) ? STATUS_POLL_MS : false) })
  const error = useLastError(query)
  const missing = error !== null && isMissingRoute(error)
  // a missing route stays missing until Hermes restarts: only "Try again" reads it again
  useRetryOnError(query, !missing)
  const [pending, setPending] = useState<BrowserPrefsPatch>({})
  const writes = useRef(0)
  const switchId = useId()

  if (query.data === undefined) {
    if (!error) return null
    const retry = { label: tc('retry'), onClick: () => void query.refetch() }
    return (
      <div className={cx('obprefs')} data-part="browser-prefs">
        {missing ? (
          <div data-part="browser-prefs-restart">
            <Banner tone="warning" icon="debug-restart" action={retry}>
              {tc('update_restart')}
            </Banner>
          </div>
        ) : (
          <Banner tone="error" icon="browser" action={retry}>
            {t('browser.error')}
          </Banner>
        )}
      </div>
    )
  }

  const prefs: BrowserPrefs = { ...query.data, ...pending }

  const save = (patch: BrowserPrefsPatch) => {
    const write = ++writes.current
    setPending((p) => ({ ...p, ...patch }))
    const clear = () =>
      setPending((p) => {
        const next = { ...p }
        for (const k of Object.keys(patch) as Array<keyof BrowserPrefsPatch>) if (next[k] === patch[k]) delete next[k]
        return next
      })
    restCall('PATCH /prefs/browser', { body: patch }).then(
      async (stored) => {
        // what the server stored is on screen before the optimistic layer goes (a newer write keeps its own layer)
        if (write === writes.current) updateRestData('GET /prefs/browser', () => stored)
        await invalidateRest('GET /prefs/browser').catch(() => undefined)
        clear()
      },
      (err: unknown) => {
        clear()
        host.notify({ kind: 'error', message: t('browser.save_failed', { error: errorText(tc, toApiError(err)) }) })
      }
    )
  }

  const options = POSITIONS.map((id) => ({ id, label: t(`browser.position_${id}`) }))

  return (
    <div className={cx('obprefs')} data-part="browser-prefs">
      <Section title={t('browser.title')} description={t('browser.desc')}>
        <div className={cx('sgroup')}>
          <div className={cx('srow obprefs-row')} data-part="browser-position">
            <div className={cx('srow-main')}>
              <span className={cx('srow-subject t-body')} id={`${switchId}-pos`}>
                {t('browser.position')}
              </span>
            </div>
            <div className={cx('srow-actions')} role="group" aria-labelledby={`${switchId}-pos`}>
              <SegmentedControl<BarPosition>
                options={options}
                value={prefs.bar_position}
                onChange={(id: BarPosition) => {
                  if (id !== prefs.bar_position) save({ bar_position: id })
                }}
                sizing="content"
              />
            </div>
          </div>
          <div className={cx('srow obprefs-row')}>
            <div className={cx('srow-main')}>
              <label className={cx('srow-subject t-body')} htmlFor={switchId}>
                {t('browser.only_favorites')}
              </label>
              <span className={cx('srow-reason srow-reason-wrap t-label')}>{t('browser.only_favorites_hint')}</span>
            </div>
            <div className={cx('srow-actions')}>
              <Switch
                id={switchId}
                data-part="browser-only-favorites"
                checked={prefs.only_favorites}
                onCheckedChange={(checked: boolean) => save({ only_favorites: checked })}
              />
            </div>
          </div>
        </div>
        <p className={cx('obprefs-note t-label')} data-part="browser-sync-note">
          {t('browser.sync_note')}
        </p>
      </Section>
    </div>
  )
}
