// "Another computer": a visible choice, because the server listens on loopback until someone asks otherwise (rule 3).
// Turning it on stores the choice and restarts the server on the new bind, so the answer comes back with the address
// another computer dials. Layout: the title (`t-strong`), one line of what turning it on changes, the state with its
// icon and the addresses, then one button under them ("Turn on for my network" / "Turn off"). The state follows `GET /network` (lib/ext-network.ts):
//   - `pending` (the server owner has not restarted on the stored choice yet): "Hermes is switching…";
//   - on, listening, with a port and addresses: the `address:port` list, no label; with a `suggested` address and others,
//     the suggested one alone under the state line and the others below it, under "if that one doesn't connect" (none is
//     ever hidden: a bridge can be the real network card, and a `.0` address is valid in a subnet wider than /24);
//   - on without an address: the notice of its `reason` (`wsl`, `unavailable`, `needs_crypto`; no reason and no
//     address reads as `unavailable`), and never "can connect" without a port.
// A route this Hermes does not know yet (the plugin was updated with Hermes open) is never a blank block: it shows the
// restart notice, with no retry button (the route stays missing until Hermes restarts). `download` adds "Download the
// extension (.zip)" under a turned-on network, for the browser on the other computer (./download.tsx).
import { Button, Codicon } from '@hermes/plugin-sdk'
import { useCallback, useState } from 'react'
import { Banner, Stack } from '../../components'
import { type NetworkReason, networkOf } from '../../lib/ext-network'
import { useT } from '../../lib/i18n'
import { invalidateRest, isMissingRoute, restCall, useLastError, useRest } from '../../lib/rest'
import { cx } from '../../lib/style'
import { DownloadExtension } from './download'

/** `GET /network` with the shape of lib/ext-network.ts (the generated types are refreshed later). */
export function useExtNetwork(enabled = true) {
  const query = useRest('GET /network', {}, { enabled })
  const error = useLastError(query)
  return { query, error, data: networkOf(query.data) }
}

/** Stores the other bind, then reads the state again. */
export function setNetwork(bind: 'loopback' | 'local_network'): Promise<void> {
  return restCall('POST /network', { body: { bind } }).then(() => invalidateRest('GET /network', 'GET /status'))
}

export function NetworkChoice({ download = false }: { download?: boolean } = {}) {
  const t = useT('onboarding')
  const tc = useT()
  const { query, error, data } = useExtNetwork()
  const missing = error !== null && isMissingRoute(error)
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)
  const wide = data?.bind === 'local_network'

  const flip = useCallback(() => {
    setBusy(true)
    setFailed(false)
    void setNetwork(wide ? 'loopback' : 'local_network')
      .catch(() => setFailed(true))
      .finally(() => setBusy(false))
  }, [wide])

  if (data === undefined && error !== null) {
    return (
      <div data-part="pair-network" className={cx('t-body')}>
        <div data-part="pair-network-restart">
          {missing ? (
            <Banner tone="warning" icon="debug-restart">
              {tc('update_restart')}
            </Banner>
          ) : (
            <Banner tone="warning" icon="debug-restart" action={{ label: tc('retry'), onClick: () => void query.refetch() }}>
              {t('pair.network.failed')}
            </Banner>
          )}
        </div>
      </div>
    )
  }
  if (data === undefined) return <div data-part="pair-network" aria-busy={true} />

  const listening = data.listening === 'local_network' && data.port !== null
  const reason: NetworkReason = wide && !data.pending ? data.reason || (listening && data.addresses.length ? '' : 'unavailable') : ''
  const shown = wide && !data.pending && listening && !reason && data.addresses.length > 0
  const first = data.suggested === null ? data.addresses : data.addresses.filter((item) => item.address === data.suggested)
  const others = data.suggested === null ? [] : data.addresses.filter((item) => item.address !== data.suggested)
  const state = data.pending ? 'pending' : shown ? 'on' : wide ? 'blocked' : 'off'
  const stateText = data.pending ? t('pair.network.pending') : shown ? t('pair.network.on') : wide ? null : t('pair.network.off')
  const icon = data.pending ? 'loading' : shown ? 'broadcast' : 'lock'

  return (
    <div data-part="pair-network" data-state={state} className={cx('t-body obnet')}>
      <Stack gap={2}>
        <Stack gap={1}>
          <span className={cx('t-strong')} data-part="pair-network-title">
            {t('pair.network.title')}
          </span>
          <span className={cx('t-label')}>{t('pair.network.effect')}</span>
        </Stack>
        {stateText ? (
          <div data-part="pair-network-state">
            <Stack direction="row" gap={2} align="center">
              <span data-part="pair-network-icon" aria-hidden="true">
                <Codicon name={icon} size={12} spinning={data.pending} />
              </span>
              <span className={cx('t-label')}>{stateText}</span>
            </Stack>
          </div>
        ) : null}
        {shown ? (
          <ul data-part="pair-network-addresses">
            {first.map((item) => (
              <li key={item.address}>
                <code>
                  {item.address}:{data.port}
                </code>
              </li>
            ))}
          </ul>
        ) : null}
        {shown && others.length > 0 ? (
          <Stack gap={1}>
            <span className={cx('t-label')} data-part="pair-network-others-title">
              {t('pair.network.others')}
            </span>
            <ul data-part="pair-network-others">
              {others.map((item) => (
                <li key={item.address}>
                  <code>
                    {item.address}:{data.port}
                  </code>
                </li>
              ))}
            </ul>
          </Stack>
        ) : null}
        {reason ? (
          <div data-part="pair-network-reason" data-reason={reason}>
            <Banner tone="warning" icon="warning">
              {t(`pair.network.reason.${reason}`)}
            </Banner>
          </div>
        ) : null}
        {/* the button after the state it changes, never above it: at a narrow width it read as part of the title */}
        <Stack direction="row">
          <Button variant="secondary" size="sm" onClick={flip} disabled={busy || data.pending} data-part="pair-network-toggle">
            {busy ? t('pair.network.busy') : wide ? t('pair.network.turn_off') : t('pair.network.turn_on')}
          </Button>
        </Stack>
        {failed ? (
          <p role="alert" data-part="pair-network-failed">
            {t('pair.network.failed')}
          </p>
        ) : null}
        {download && shown ? (
          <Stack gap={1}>
            <span className={cx('t-label')}>{t('pair.download.hint')}</span>
            <DownloadExtension />
          </Stack>
        ) : null}
      </Stack>
    </div>
  )
}
