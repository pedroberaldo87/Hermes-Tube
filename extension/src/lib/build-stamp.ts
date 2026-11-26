// The build stamp compiled into this bundle: which built files the service worker was loaded from.
//
// extension/build-stamp.mjs writes `tube-ext-build:<sha256 of the built folder>` into background.js after the build;
// only the service worker build defines `__TUBE_EXT_BUILD__` (extension/vite.config.ts). The browser keeps running the
// service worker it loaded until the person presses Reload on the extension's card, even when the folder's files were
// replaced and the worker was stopped and started again; a page of the extension (popup, update page) is loaded fresh
// from the folder. So only the service worker reports a stamp (`GET /ext/state?b=`), read once at its start.

const MARK = /^tube-ext-build:([0-9a-f]{64})$/
const UNSTAMPED = /^0+$/

/** The stamp of this bundle (64 lowercase hex), or `undefined`: not the service worker build, or never stamped. */
export function compiledBuild(): string | undefined {
  const raw = typeof __TUBE_EXT_BUILD__ === 'string' ? __TUBE_EXT_BUILD__ : ''
  const m = MARK.exec(raw)
  return m && !UNSTAMPED.test(m[1]) ? m[1] : undefined
}
