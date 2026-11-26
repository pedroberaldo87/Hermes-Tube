// MV3 service worker — `background.js` output (ESM). All the logic is in lib/background.ts; here only the
// start-up, synchronous at the top of the module (Chrome only wakes the SW for an alarm/message if the listeners are
// registered on the first turn of the event loop).
import { createBackground } from '../lib/background'
import { compiledBuild } from '../lib/build-stamp'
import { BACKGROUND_MODULES } from '../lib/registry-background'

// the stamp of the files this worker was loaded from: only the service worker reports it (lib/build-stamp.ts)
const bg = createBackground({ modules: BACKGROUND_MODULES, build: compiledBuild() })
bg.start()

/**
 * Debug/harness hooks (only visible in the service worker context: DevTools or Playwright `sw.evaluate`), only in a
 * build made with TUBE_EXT_DEBUG=1 (the Playwright harness makes one). The release build drops the whole block
 * (`__TUBE_DEBUG__` is the constant false there): `dispatch` sends with no sender, past the router's sender rule.
 * Nothing here returns the token.
 */
if (typeof __TUBE_DEBUG__ !== 'undefined' && __TUBE_DEBUG__) {
  const debug = {
    bootAt: Date.now(),
    refreshState: () => bg.refreshState(),
    dispatch: (message: unknown) => bg.router.dispatch(message),
    status: () => bg.client.status(),
    discover: () => bg.client.discover(),
    pair: (code: string, name?: string) => bg.client.pair(code, name)
  }
  ;(globalThis as unknown as { __tubeDebug: typeof debug }).__tubeDebug = debug
}
