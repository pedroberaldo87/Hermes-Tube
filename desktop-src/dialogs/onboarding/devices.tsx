// Connected browsers (GET /devices), in a discreet section: name, "active … ago" in the app language and
// "disconnect" with confirmation (ApprovalCard: focus stays on "not now"). Revoking is optimistic: the row disappears
// at once and comes back, with the error, if the request fails. Revoking has no undo (the token dies), so the
// confirmation says what happens and how to get back (generate another code).
// With `showPrefs` (the Welcome's first screen, the one Manage opens from "Browser connected"), the "In the browser"
// section follows the list while a browser is paired (./browser-prefs.tsx).
// A browser that runs an older copy of the extension than the one the plugin ships (`ext_version` older than
// `GET /extension/setup`'s `bundled_version`, or `null`: an extension that does not report it), or other files under the
// same version (`ext_build` is not `bundled_build`: lib/ext-update.ts `needsUpdate`), gets one line saying what to do.
// Other files under the same version are not "older": that line says the browser does not run the files Hermes ships
// (`otherFiles`). Once the folder Hermes keeps holds the shipped files (`folderHoldsShipped`), updating them is done:
// the line says only that Reload is left, for any of those browsers.
// With the server open to this computer's network (`GET /network` `bind = local_network`), one line on top says so,
// with "Turn off" (back to loopback), even with no browser listed: the choice stays visible outside the pairing step.
// Nothing when either version is unknown (an older plugin, no bundled build, a failed read). The line sits
// under the name and "Disconnect" across the row and wraps whole (./style.ts `obdevice-note`): it is the part that
// says what to do, so it is never cut with "…".
import { Button, Codicon } from '@hermes/plugin-sdk'
import { useState } from 'react'
import type { Device } from '../../../shared/api-types'
import { STATUS_POLL_MS } from '../../../shared/ids'
import { ApprovalCard, Banner, Dot, Section, Stack, formatRelative, useLocale } from '../../components'
import { useT } from '../../lib/i18n'
import { invalidateRest, restCall, useLastError, useRest, useRetryOnError } from '../../lib/rest'
import { useExtensionSetupStatus } from '../../lib/status'
import { cx } from '../../lib/style'
import { BrowserPrefsSection } from './browser-prefs'
import { setNetwork, useExtNetwork } from './network'
import { folderHoldsShipped, needsUpdate, otherFiles, shippedOf } from '../../lib/ext-update'
import { ONLINE_WINDOW_S } from './model'
import { useWindowVisible } from './parts'

export function DevicesSection({ showPrefs = false, network: withNetwork = true }: { showPrefs?: boolean; network?: boolean } = {}) {
  const t = useT('onboarding')
  const tc = useT()
  const locale = useLocale()
  // read again while the window is visible: a browser disconnected from its own popup (or pairing elsewhere) shows here
  const query = useRest('GET /devices', {}, { refetchInterval: useWindowVisible() ? STATUS_POLL_MS : false })
  // a failed list is read again by itself (growing wait), not only through "Try again"
  useRetryOnError(query)
  const error = useLastError(query)
  const paired = (query.data?.items ?? []).some((d) => d.revoked_at == null)
  // the version the plugin ships, to tell a browser that still runs an older copy (only read with a browser listed, and
  // only from a Hermes known to run on this computer: on another computer's the line would ask for files there)
  const setup = useExtensionSetupStatus(paired)
  const shipped = shippedOf(setup.data)
  // the folder already holds the shipped files (the write was done; the browser was closed or not reloaded): the line
  // says only what is left, Reload, never "Update the files"
  const written = folderHoldsShipped(setup.data)
  const [removed, setRemoved] = useState<ReadonlySet<string>>(new Set())
  const [confirming, setConfirming] = useState<string | null>(null)
  const [failed, setFailed] = useState<string | null>(null)
  const network = useExtNetwork()
  const open = withNetwork && network.data?.bind === 'local_network'
  const [netBusy, setNetBusy] = useState(false)
  const [netFailed, setNetFailed] = useState(false)
  const turnOff = () => {
    setNetBusy(true)
    setNetFailed(false)
    void setNetwork('loopback')
      .catch(() => setNetFailed(true))
      .finally(() => setNetBusy(false))
  }
  const networkLine = open ? (
    <div data-part="devices-network" className={cx('t-label')}>
      <Stack direction="row" gap={2} align="center" wrap>
        <Codicon name="broadcast" size={12} />
        <span>{t('devices.network_on')}</span>
        <Button variant="ghost" size="xs" data-part="devices-network-off" disabled={netBusy} onClick={turnOff}>
          {t('devices.network_turn_off')}
        </Button>
      </Stack>
      {netFailed ? <p role="alert">{t('devices.network_failed')}</p> : null}
    </div>
  ) : null

  // discreet: nothing while loading; an error is an error (never a false "no devices")
  if (query.data === undefined) {
    if (!error) return null
    return (
      <div data-part="devices">
        <Banner tone="error" icon="plug" action={{ label: tc('retry'), onClick: () => void query.refetch() }}>
          {t('devices.error')}
        </Banner>
      </div>
    )
  }

  const items = query.data.items.filter((d) => d.revoked_at == null && !removed.has(d.id))
  if (!items.length && !failed) return networkLine ? <div data-part="devices">{networkLine}</div> : null

  const nameOf = (d: Device) => d.name?.trim() || t('pair.unnamed')
  const now = Date.now()
  const target = items.find((d) => d.id === confirming) ?? null

  const revoke = (d: Device) => {
    setConfirming(null)
    setFailed(null)
    setRemoved((s) => new Set(s).add(d.id))
    restCall('POST /devices/{id}/revoke', { path: { id: d.id } }).then(
      () => void invalidateRest('GET /devices', 'GET /status'),
      () => {
        setRemoved((s) => {
          const next = new Set(s)
          next.delete(d.id)
          return next
        })
        setFailed(nameOf(d))
      }
    )
  }

  return (
    <div data-part="devices">
      <Section title={t('devices.title')} count={items.length} description={t('devices.desc')}>
        {networkLine}
        {failed ? (
          <Banner tone="error" onDismiss={() => setFailed(null)}>
            {t('devices.revoke_failed', { name: failed })}
          </Banner>
        ) : null}
        {items.length ? (
          <div className={cx('sgroup')}>
            <div role="list">
              {items.map((d) => {
                const name = nameOf(d)
                const online = d.last_seen != null && now / 1000 - d.last_seen <= ONLINE_WINDOW_S
                return (
                  <div key={d.id} role="listitem" className={cx('srow')} data-part="device-row" data-id={d.id}>
                    <span className={cx('approval-icon')} aria-hidden="true">
                      <Codicon name="browser" size={15} />
                    </span>
                    <div className={cx('srow-main')}>
                      <div className={cx('srow-line t-body')}>
                        <span className={cx('srow-subject')} title={name}>
                          {name}
                        </span>
                        {online ? <Dot tone="success" label={t('devices.online')} /> : null}
                      </div>
                      <div className={cx('srow-reason t-label num')}>
                        {d.last_seen != null
                          ? t('devices.seen', { when: formatRelative(d.last_seen, now, locale) })
                          : t('devices.never_seen')}
                      </div>
                    </div>
                    <div className={cx('srow-actions')}>
                      <Button
                        variant="ghost"
                        size="xs"
                        data-part="device-revoke"
                        aria-label={t('devices.revoke_label', { name })}
                        aria-expanded={confirming === d.id}
                        onClick={() => setConfirming(confirming === d.id ? null : d.id)}
                      >
                        {t('devices.revoke')}
                      </Button>
                    </div>
                    {/* under the name and "Disconnect", the row's full width: it wraps and is never cut */}
                    {needsUpdate(d, shipped) ? (
                      <div className={cx('srow-reason srow-reason-wrap t-label obdevice-note')} data-part="device-outdated" data-tone="warning">
                        <Codicon name="warning" size={12} />{' '}
                        {written
                          ? t('devices.reload_left')
                          : otherFiles(d, shipped)
                            ? t('devices.other_files')
                            : d.ext_version
                              ? t('devices.outdated', { version: d.ext_version })
                              : t('devices.outdated_unknown')}
                      </div>
                    ) : null}
                  </div>
                )
              })}
            </div>
          </div>
        ) : null}
        {target ? (
          <ApprovalCard
            autoFocus
            title={t('devices.revoke_title', { name: nameOf(target) })}
            description={t('devices.revoke_desc')}
            effects={[t('devices.revoke_effect_stop'), t('devices.revoke_effect_again')]}
            confirmLabel={t('devices.revoke_confirm', { name: nameOf(target) })}
            cancelLabel={t('devices.revoke_cancel')}
            onConfirm={() => revoke(target)}
            onCancel={() => setConfirming(null)}
          />
        ) : null}
      </Section>
      {showPrefs && items.length ? <BrowserPrefsSection /> : null}
    </div>
  )
}
