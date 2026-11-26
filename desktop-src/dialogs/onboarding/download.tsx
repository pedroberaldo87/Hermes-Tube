// "Download the extension (.zip)": the extension for a browser on another computer of this computer's network. The
// zip comes from Hermes (`GET /extension/download`, behind its login) and is saved by the page (lib/ext-network.ts);
// it holds the folder's marker, so the unpacked copy updates itself later, and never the invitation (that computer
// pairs with the address and the code). `update` names the same file for a browser that runs an older copy: "Download
// the new version (.zip)", never "Update the files" (that writes a folder on the computer where Hermes runs).
// A route this Hermes does not know yet (the plugin was updated with Hermes open) shows the restart notice, with no
// retry button: the route stays missing until Hermes restarts (lib/rest.ts `isMissingRoute`).
import { Button, Codicon } from '@hermes/plugin-sdk'
import { useState } from 'react'
import { Banner, Stack } from '../../components'
import { downloadExtension } from '../../lib/ext-network'
import { useT } from '../../lib/i18n'
import { isMissingRoute } from '../../lib/rest'
import { cx } from '../../lib/style'

type DownloadState = { kind: 'idle' } | { kind: 'busy' } | { kind: 'saved'; file: string } | { kind: 'missing' } | { kind: 'failed' }

export function DownloadExtension({ update = false }: { update?: boolean }) {
  const t = useT('onboarding')
  const tc = useT()
  const [state, setState] = useState<DownloadState>({ kind: 'idle' })

  if (state.kind === 'missing') {
    return (
      <div data-part="ext-download" data-state="missing">
        <Banner tone="warning" icon="debug-restart">
          {tc('update_restart')}
        </Banner>
      </div>
    )
  }

  const run = () => {
    setState({ kind: 'busy' })
    downloadExtension().then(
      (file) => setState({ kind: 'saved', file }),
      (error: unknown) => setState(isMissingRoute(error) ? { kind: 'missing' } : { kind: 'failed' })
    )
  }

  return (
    <div data-part="ext-download" data-state={state.kind}>
      <Stack gap={2}>
        <Stack direction="row" gap={2} align="center" wrap>
          <Button variant="secondary" size="sm" onClick={run} disabled={state.kind === 'busy'} data-part="ext-download-button">
            <Codicon name="desktop-download" size={14} />
            {update ? t('pair.download.update') : t('pair.download.button')}
          </Button>
        </Stack>
        {state.kind === 'saved' ? (
          <p className={cx('t-label')} role="status" data-part="ext-download-saved">
            {t('pair.download.saved', { file: state.file })}
          </p>
        ) : null}
        {state.kind === 'failed' ? (
          <p className={cx('t-label')} role="alert" data-part="ext-download-failed">
            {t('pair.download.failed')}
          </p>
        ) : null}
      </Stack>
    </div>
  )
}
