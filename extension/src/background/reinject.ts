// background/reinject — puts the content script back in the YouTube tabs that are already open.
//
// Chrome runs the manifest content script only on page loads. After the extension is installed, reloaded on the
// Extensions page or updated, the tabs already open keep no script (install) or an orphaned one whose extension
// context is gone (reload, update): the HermesTube section vanishes from the guide until the tab is reloaded. So, on
// `install` and `update`, the service worker injects the same files into every open tab the manifest matches. Only
// the permissions the manifest already has: `tabs` (query by URL), `scripting` and the YouTube host permission.
// The new copy takes over from the orphan in the page (lib/content.ts), so nothing shows or runs twice.

/** Content scripts declared in the manifest: the URL patterns and the files to inject. */
export function contentScripts(manifest: chrome.runtime.Manifest | undefined): Array<{ matches: string[]; files: string[] }> {
  const list = (manifest as { content_scripts?: Array<{ matches?: string[]; js?: string[] }> } | undefined)?.content_scripts ?? []
  return list
    .map((cs) => ({ matches: (cs.matches ?? []).filter((m) => typeof m === 'string'), files: (cs.js ?? []).filter((f) => typeof f === 'string') }))
    .filter((cs) => cs.matches.length > 0 && cs.files.length > 0)
}

/** Time limit for one tab: a renderer that does not answer is given up on (the next load brings the script). */
export const REINJECT_TAB_TIMEOUT_MS = 10_000

/** Injects into one tab; `true` when it took the script. Never throws, never waits past the time limit. */
async function injectInto(tabId: number, files: string[]): Promise<boolean> {
  let timer: ReturnType<typeof setTimeout> | undefined
  const timeout = new Promise<'timeout'>((resolve) => {
    timer = setTimeout(() => resolve('timeout'), REINJECT_TAB_TIMEOUT_MS)
  })
  try {
    // same as the manifest content script: top frame, isolated world
    const out = await Promise.race([chrome.scripting.executeScript({ target: { tabId }, files }).then(() => 'ok' as const), timeout])
    if (out === 'timeout') console.debug('[tube] content script not re-injected in a tab: no answer in time')
    return out === 'ok'
  } catch (e) {
    // closed meanwhile, error page, a page Chrome does not let extensions touch: the next load brings the script
    console.debug('[tube] content script not re-injected in a tab:', e instanceof Error ? e.message : String(e))
    return false
  } finally {
    clearTimeout(timer)
  }
}

/**
 * Injects the content scripts into the open tabs they match, all tabs at once, each with its own time limit: a tab
 * that fails or hangs holds none of the others. Never throws; returns how many tabs got them.
 */
export async function reinjectContentScripts(): Promise<number> {
  const runs: Array<Promise<boolean>> = []
  for (const cs of contentScripts(chrome.runtime.getManifest?.())) {
    let tabs: chrome.tabs.Tab[] = []
    try {
      tabs = await chrome.tabs.query({ url: cs.matches })
    } catch (e) {
      console.warn('[tube] could not list the open tabs', e)
      continue
    }
    for (const tab of tabs) {
      // a discarded tab would be reloaded by the injection; it loads the script by itself when it comes back
      if (typeof tab.id !== 'number' || tab.discarded) continue
      runs.push(injectInto(tab.id, cs.files))
    }
  }
  const results = await Promise.all(runs)
  return results.filter(Boolean).length
}

/** `chrome.runtime.onInstalled` handler: install and extension update (a reload on the Extensions page counts as one). */
export function onInstalledReinject(details: Pick<chrome.runtime.InstalledDetails, 'reason'> | undefined): void {
  if (details?.reason === 'install' || details?.reason === 'update') void reinjectContentScripts()
}
