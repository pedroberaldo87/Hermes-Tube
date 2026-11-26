// Constants the extension build (extension/vite.config.ts `define`) writes into the bundles.

/** true only in a build made with TUBE_EXT_DEBUG=1 (the Playwright harness); undeclared under Vitest */
declare const __TUBE_DEBUG__: boolean

/**
 * Only in the service worker build: `tube-ext-build:<sha256 of the built folder>`, written by extension/build-stamp.mjs
 * over a placeholder of 64 zeros. Undefined in every other bundle and under Vitest (read it through lib/build-stamp.ts).
 */
declare const __TUBE_EXT_BUILD__: string | undefined
