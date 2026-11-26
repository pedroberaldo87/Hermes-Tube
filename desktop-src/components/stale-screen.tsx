// The reload notice of a screen older than the code on disk (lib/build.ts): the plugin was updated while Hermes
// Desktop was open and the Desktop still runs its copy of the old plugin.js. Same place and look as the extension
// update strip (components/ext-update.tsx): under the header of the single page, above every section; and in the
// texts gate instead of its error, so an older screen never shows an error or "Restart Hermes" for this.
import { reloadScreen, useStaleScreen } from '../lib/build'
import { useT } from '../lib/i18n'
import { cx } from '../lib/style'
import { Banner } from './Page'

/** The notice itself (the strip and the texts gate place it). */
export function StaleScreenNotice() {
  const t = useT()
  return (
    <div data-part="stale-screen">
      <Banner tone="warning" strong icon="sync" action={{ label: t('stale_screen.reload'), onClick: reloadScreen }}>
        {t('stale_screen.text')}
      </Banner>
    </div>
  )
}

/** Under the header of the single page; nothing while the screen is the build on disk. */
export function StaleScreenStrip() {
  const stale = useStaleScreen()
  if (!stale) return null
  return (
    <div className={cx('shell-strip')} data-part="shell-strip">
      <StaleScreenNotice />
    </div>
  )
}
