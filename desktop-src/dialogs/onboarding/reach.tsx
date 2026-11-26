// Can a browser pair with the gateway the app is talking to? Before showing a code and steps that cannot work, the
// connect path checks that the plugin answers in the active profile (`GET /status` never reached it → the same
// explanation as the side panel: go back to the profile where it was installed, or turn it on in Capabilities →
// Plugins).
// A window connected to a Hermes on another computer (`useGatewayPlace().remote`) gets `elsewhere`: the extension works
// with the Hermes of this computer, so no code is opened there (the dialog shows the same notice as the setup part).
// Both are read again on every connection/profile switch (the cache is per connection, see lib/rest).
import { atom, host, useValue } from '@hermes/plugin-sdk'
import { Banner } from '../../components'
import { useT } from '../../lib/i18n'
import { pluginMissing, useGatewayPlace, useStatus } from '../../lib/status'

export type PairReach =
  | { kind: 'checking' }
  | { kind: 'ok' }
  | { kind: 'elsewhere' }
  | { kind: 'off'; profile: string; retry: () => void }

/** Fallback atom for an older Desktop without `host.state.profile`. */
const NO_PROFILE = atom('default')

export function usePairReach(): PairReach {
  const place = useGatewayPlace()
  const status = useStatus()
  const profile = useValue(host.state?.profile ?? NO_PROFILE) || 'default'
  if (!place.known) return { kind: 'checking' }
  if (place.remote) return { kind: 'elsewhere' }
  if (!status.data && pluginMissing(status.error, { disabled: true })) return { kind: 'off', profile, retry: () => void status.refetch() }
  return { kind: 'ok' }
}

export function PluginOffNotice({ profile, onRetry }: { profile: string; onRetry: () => void }) {
  const t = useT('onboarding')
  const tc = useT()
  return (
    <div data-part="pair-off">
      <Banner tone="warning" icon="plug" title={t('reach.off_title', { profile })} action={{ label: tc('retry'), onClick: onRetry }}>
        {t('reach.off_body', { profile })}
      </Banner>
    </div>
  )
}
