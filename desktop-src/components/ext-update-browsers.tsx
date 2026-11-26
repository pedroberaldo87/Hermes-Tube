// The parts of the extension update (components/ext-update.tsx) that list the browsers: one line per browser with when
// it was last seen and where it stands (lib/ext-update.ts `browserUpdateState`), Disconnect for one that did not
// respond, and the note when a disconnect failed.
import { Button, Codicon } from '@hermes/plugin-sdk'
import type { ReactNode } from 'react'
import type { Device } from '../../shared/api-types'
import type { BrowserRow } from '../lib/ext-update'
import { type Translate, useT } from '../lib/i18n'
import { cx } from '../lib/style'
import { formatRelative, useLocale } from './kit'

export interface BrowserListProps {
  rows: readonly BrowserRow[]
  nowMs: number
  /** Disconnect a browser that did not respond (the person's click). */
  onDisconnect: (d: Device) => void
}

/** The browsers of the update, one line each: name, when it was last seen, where it stands. */
export function BrowserList({ rows, nowMs, onDisconnect }: BrowserListProps) {
  const t = useT('onboarding')
  const locale = useLocale()
  if (!rows.length) return null
  return (
    <ul className={cx('extupd-list')} data-part="ext-update-browsers" aria-label={t('update_banner.browsers_label')}>
      {rows.map(({ device: d, state }) => {
        const name = d.name?.trim() || t('pair.unnamed')
        const seen = d.last_seen != null ? t('update_banner.seen', { when: formatRelative(d.last_seen, nowMs, locale) }) : t('devices.never_seen')
        let note: ReactNode = null
        if (state === 'updated') {
          note = (
            <>
              <span className={cx('extupd-note-icon')} aria-hidden="true">
                <Codicon name="pass-filled" size={12} />
              </span>{' '}
              {t('update_banner.row_updated', { version: d.ext_version ?? '' })}
            </>
          )
        } else if (state === 'silent') {
          note = t('update_banner.silent')
        }
        return (
          <li key={d.id} className={cx('extupd-row')} data-part="ext-update-browser" data-id={d.id} data-state={state}>
            <span className={cx('extupd-icon')} aria-hidden="true">
              <Codicon name="browser" size={14} />
            </span>
            <span className={cx('extupd-main')}>
              <span className={cx('extupd-line')}>
                <strong className={cx('extupd-name')}>{name}</strong>
                <span className={cx('extupd-seen t-label num')} data-part="ext-update-seen">
                  {seen}
                </span>
              </span>
              {note ? (
                <span className={cx('extupd-note t-label')} data-part="ext-update-note">
                  {note}
                </span>
              ) : null}
            </span>
            {state === 'silent' ? (
              <Button
                variant="outline"
                size="xs"
                className={cx('extupd-disconnect')}
                data-part="ext-update-disconnect"
                aria-label={t('devices.revoke_label', { name })}
                onClick={() => onDisconnect(d)}
              >
                {t('devices.revoke')}
              </Button>
            ) : null}
          </li>
        )
      })}
    </ul>
  )
}

/** "We couldn't disconnect {name}" (the row came back). */
export function failedNote(t: Translate, failed: string | null): ReactNode {
  return failed ? (
    <p className={cx('extupd-failed t-label')} role="alert" data-part="ext-update-disconnect-failed">
      {t('devices.revoke_failed', { name: failed })}
    </p>
  ) : null
}
