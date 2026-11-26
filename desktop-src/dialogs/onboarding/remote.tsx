// The pairing step in a window connected to a Hermes on another computer (`usePairReach().kind === 'elsewhere'`):
// the browser of this computer pairs with that Hermes over its computer's network. Three steps: turn on "Another
// computer" (./network.tsx, on that Hermes), download the extension (./download.tsx: the zip comes from that Hermes,
// behind its login), then type an address and the code in the extension. The code itself is issued by that Hermes
// and shown in the pairing panel next to this part (PR-21: it stays behind the Hermes login).
// Nothing is written or opened on that computer and its setup status is never read (it lists that computer's
// browsers). A browser that reports an older version than the plugin of that Hermes (`GET /status` `desktop_build`)
// gets "Download the new version (.zip)" and the way through the extension's own page, never "Update the files" (that
// writes a folder on the computer where Hermes runs).
import { STATUS_POLL_MS } from '../../../shared/ids'
import { Stack } from '../../components'
import { needsUpdate } from '../../lib/ext-update'
import { useT } from '../../lib/i18n'
import { useRest } from '../../lib/rest'
import { cx } from '../../lib/style'
import { DownloadExtension } from './download'
import { NetworkChoice } from './network'
import { useWindowVisible } from './parts'

export function RemotePairSide() {
  const t = useT('onboarding')
  const visible = useWindowVisible()
  const devices = useRest('GET /devices', {}, { refetchInterval: visible ? STATUS_POLL_MS : false })
  const status = useRest('GET /status', {})
  const version = status.data?.desktop_build?.version || null
  const outdated = !!version && (devices.data?.items ?? []).some((d) => d.revoked_at == null && needsUpdate(d, { version, build: null }))

  return (
    <div data-part="pair-remote" className={cx('t-body')}>
      <Stack gap={3}>
        <span className={cx('t-strong')}>{t('pair.remote.title')}</span>
        {/* numbered in the text: the app's CSS takes the markers off lists */}
        <ol data-part="pair-remote-steps" className={cx('t-label obremote-steps')}>
          <li>1. {t('pair.remote.step_network')}</li>
          <li>2. {t('pair.remote.step_download')}</li>
          <li>3. {t('pair.remote.step_pair')}</li>
        </ol>
        <NetworkChoice />
        <DownloadExtension update={outdated} />
        {outdated ? (
          <p className={cx('t-label')} data-part="pair-remote-update">
            {t('pair.remote.update_hint')}
          </p>
        ) : null}
      </Stack>
    </div>
  )
}
