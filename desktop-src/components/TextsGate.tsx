// Every surface of the plugin (page, pane, chip, chat card) renders through this gate: until the interface texts of
// the app's language arrive (lib/texts.ts, milliseconds on the same machine) it shows the loading state the screens
// already use; if they cannot arrive (after one quick new try), the error state with "Try again". Both use only the
// strings embedded in plugin.js (lib/i18n.ts EMBEDDED), so they read right in either language and never show a key.
// A screen older than the code on disk (lib/build.ts) shows the reload notice instead of the error: the texts of a newer
// plugin may not suit this screen, and a restart of Hermes would not help. The Hermes this window is connected to has
// no HermesTube at all (`404 Plugin not found`): it says so, with the connection's name, instead of asking for a restart.
import type { ReactNode } from 'react'
import { useStaleScreen } from '../lib/build'
import { localeFolder, useT } from '../lib/i18n'
import { isPluginAbsent } from '../lib/rest'
import { useGatewayPlace } from '../lib/status'
import { isOlderPlugin, retryTexts, useTexts } from '../lib/texts'
import { useLocale } from './kit'
import { StaleScreenNotice } from './stale-screen'
import { ErrorView, LoadingState } from './states'

export interface TextsGateProps {
  children: ReactNode
  /** Small surfaces (status bar chip, chat card): nothing while loading or failing; the page and the pane explain. */
  quiet?: boolean
}

export function TextsGate({ children, quiet }: TextsGateProps) {
  const folder = localeFolder(useLocale())
  const state = useTexts(folder)
  const t = useT()
  const stale = useStaleScreen()
  const place = useGatewayPlace()
  if (state.status === 'ready') return <>{children}</>
  if (quiet) return null
  if (state.status === 'error' && stale) {
    return (
      <div data-part="texts-gate" data-state="stale">
        <StaleScreenNotice />
      </div>
    )
  }
  if (state.status === 'error') {
    const absent = isPluginAbsent(state.error)
    const name = place.remote ? place.name : place.local
    const description = absent
      ? name
        ? t('plugin_absent', { name })
        : t('plugin_absent_unnamed')
      : t(isOlderPlugin(state.error) ? 'update_restart' : 'texts_unavailable')
    return (
      <div data-part="texts-gate" data-state={absent ? 'absent' : 'error'}>
        <ErrorView
          error={state.error}
          title={t('error_title')}
          description={description}
          onRetry={() => void retryTexts(folder)}
        />
      </div>
    )
  }
  return (
    <div data-part="texts-gate" data-state="loading">
      <LoadingState />
    </div>
  )
}
