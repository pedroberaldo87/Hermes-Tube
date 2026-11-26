// The extension's service worker in the harness: find it, evaluate, stop it through CDP and wait for it to restart.
// Measured: `ServiceWorker.stopAllWorkers` stops the SW; `chrome.alarms` wakes it up again (Playwright's `close`
// event may not fire — the proof is the new request on the server / a different `bootAt`).
import type { BrowserContext, Page, Worker } from '@playwright/test'

export async function extensionServiceWorker(context: BrowserContext, timeout = 15_000): Promise<Worker> {
  const isOurs = (w: Worker) => w.url().startsWith('chrome-extension://') && w.url().endsWith('/background.js')
  const found = context.serviceWorkers().find(isOurs)
  if (found) return found
  return context.waitForEvent('serviceworker', { predicate: isOurs, timeout })
}

export function extensionIdOf(sw: Worker): string {
  return new URL(sw.url()).host
}

/**
 * Stops all the browser's service workers through CDP (from an extension page).
 * Returns the time (ms) of the stop request.
 */
export async function stopServiceWorker(context: BrowserContext, extensionId: string): Promise<number> {
  const page = await context.newPage()
  try {
    await page.goto(`chrome-extension://${extensionId}/popup/index.html`)
    const cdp = await context.newCDPSession(page)
    await cdp.send('ServiceWorker.enable')
    const at = Date.now()
    await cdp.send('ServiceWorker.stopAllWorkers')
    await cdp.detach()
    return at
  } finally {
    await page.close()
  }
}

export interface SwStatusEvent {
  at: number
  /** CDP runningStatus: starting | running | stopping | stopped */
  status: string
}

export interface ServiceWorkerMonitor {
  /** runningStatus changes of background.js, in order */
  readonly events: SwStatusEvent[]
  /** stops all SWs (CDP `ServiceWorker.stopAllWorkers`); returns the time of the stop */
  stop(): Promise<number>
  close(): Promise<void>
}

/**
 * Follows the SW lifecycle through CDP (`ServiceWorker.workerVersionUpdated`), from an extension page that
 * stays open. Measured here (Chrome for Testing 1248): stopped through CDP, the 30 s alarm wakes it up
 * (`stopped` → `starting` → `running`); Playwright does not emit `serviceworker` again — the same `Worker`
 * now points to the new SW (`evaluate` returns the new `bootAt`).
 */
export async function monitorServiceWorker(context: BrowserContext, extensionId: string): Promise<ServiceWorkerMonitor> {
  const page = await context.newPage()
  await page.goto(`chrome-extension://${extensionId}/popup/index.html`)
  const cdp = await context.newCDPSession(page)
  const events: SwStatusEvent[] = []
  cdp.on('ServiceWorker.workerVersionUpdated', (e: { versions: Array<{ scriptURL: string; runningStatus: string }> }) => {
    for (const v of e.versions) {
      if (!v.scriptURL.endsWith('/background.js')) continue
      if (events.at(-1)?.status !== v.runningStatus) events.push({ at: Date.now(), status: v.runningStatus })
    }
  })
  await cdp.send('ServiceWorker.enable')
  return {
    events,
    async stop() {
      const at = Date.now()
      await cdp.send('ServiceWorker.stopAllWorkers')
      return at
    },
    async close() {
      await cdp.detach().catch(() => undefined)
      await page.close().catch(() => undefined)
    }
  }
}

/**
 * Reloads the extension as a person does: opens chrome://extensions in a new tab (the YouTube tabs go to the
 * background), turns on Developer mode if needed and clicks Reload on the extension's card (open Shadow DOM, which
 * Playwright's CSS locators pierce). The extensions tab stays in front; the caller goes back to its page with
 * `page.bringToFront()`. Returns the new service worker (the first one that started after the click) and the click time.
 * Measured (Chrome for Testing 1248, headless): `chrome.runtime.reload()` from the service worker unloads the
 * extension and never loads it back, so it cannot stand in for the button here; the button works.
 * Measured too: `evaluate` on a `Worker` whose service worker was stopped hangs for ~28 s, so every read here has
 * a short time limit (a hang would delay the click, not the extension).
 */
export async function reloadExtensionFromExtensionsPage(
  context: BrowserContext,
  sw: Worker,
  timeout = 30_000
): Promise<{ worker: Worker; extensionsPage: Page; clickedAt: number }> {
  const bootOf = (w: Worker): Promise<number | null> =>
    Promise.race([
      w.evaluate(() => (globalThis as unknown as SwScope).__tubeDebug.bootAt).catch(() => null),
      new Promise<null>((r) => setTimeout(() => r(null), 1000))
    ])
  const id = extensionIdOf(sw)
  const extensionsPage = await context.newPage()
  await extensionsPage.goto('chrome://extensions')
  const devMode = extensionsPage.locator('extensions-toolbar #devMode')
  if ((await devMode.getAttribute('aria-pressed')) !== 'true') await devMode.click()
  const clickedAt = Date.now()
  await extensionsPage.locator(`extensions-item#${id} #dev-reload-button`).click()
  const deadline = Date.now() + timeout
  while (Date.now() < deadline) {
    for (const w of context.serviceWorkers()) {
      if (!w.url().endsWith('/background.js')) continue
      const boot = await bootOf(w)
      if (boot !== null && boot >= clickedAt) return { worker: w, extensionsPage, clickedAt }
    }
    await new Promise((r) => setTimeout(r, 200))
  }
  throw new Error('reloadExtensionFromExtensionsPage: no new service worker in time')
}

/**
 * Minimal view of the service worker scope for `sw.evaluate` (tsconfig.node.json does not load the `chrome`
 * types): `(globalThis as unknown as SwScope).chrome.storage.local.get(…)`.
 */
export interface SwScope {
  chrome: {
    storage: { local: { get(keys?: string | string[] | null): Promise<Record<string, unknown>>; set(items: object): Promise<void> } }
    alarms: { getAll(): Promise<Array<{ name: string; periodInMinutes?: number; scheduledTime: number }>> }
    runtime: { getManifest(): Record<string, unknown>; sendMessage(msg: unknown): Promise<unknown>; id: string }
  }
  __tubeDebug: TubeDebug
}

/** Debug hooks exposed by background/index.ts (`globalThis.__tubeDebug`). */
export interface TubeDebug {
  bootAt: number
  refreshState(): Promise<unknown>
  dispatch(message: unknown): Promise<unknown>
  status(): Promise<{ state: string; port: number | null; device_id: string | null }>
  discover(): Promise<Array<{ port: number; health: { service: string; pairing_open: boolean } }>>
  pair(code: string, name?: string): Promise<{ ok: boolean; data?: { state: string; port: number }; error?: { code: string } }>
}
