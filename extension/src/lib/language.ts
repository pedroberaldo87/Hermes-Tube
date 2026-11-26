// The one language rule of the extension, shared by every surface (popup, welcome tab, content scripts, service worker):
//   - not paired: the browser's language;
//   - paired: the language Hermes reports in `ExtState.language`, read from the state cache the service worker keeps in
//     `chrome.storage.local` (`STORAGE_KEYS.stateCache`). Unpairing erases that storage, so the browser's applies again.
// Each surface applies the cache it reads (`applyCachedLanguage`) and redraws when the language changes
// (`onLanguageChange` in lib/i18n.ts); `followLanguage` does both reads for surfaces with no state cache of their own.
import { STORAGE_KEYS } from '../../../shared/ext-messages'
import { setLanguage, type Language } from './i18n'

/** The language Hermes reported, from the state cache value (`{state, fetched_at}`); `null` = none (not paired). */
export function cachedLanguage(cached: unknown): string | null {
  const lang = (cached as { state?: { language?: unknown } } | null | undefined)?.state?.language
  return typeof lang === 'string' && lang.trim() ? lang : null
}

/** Applies the rule to the state cache value (absent = not paired = the browser's language). */
export function applyCachedLanguage(cached: unknown): Language {
  return setLanguage(cachedLanguage(cached))
}

/**
 * Reads the state cache now and follows its changes. Returns the function that stops following.
 * Never throws: an unreadable cache means the browser's language.
 */
export async function followLanguage(): Promise<() => void> {
  const onChanged = (changes: Record<string, chrome.storage.StorageChange>, area: string) => {
    if (area === 'local' && STORAGE_KEYS.stateCache in changes) applyCachedLanguage(changes[STORAGE_KEYS.stateCache].newValue)
  }
  try {
    chrome.storage.onChanged.addListener(onChanged)
    const got = await chrome.storage.local.get(STORAGE_KEYS.stateCache)
    applyCachedLanguage(got[STORAGE_KEYS.stateCache])
  } catch {
    applyCachedLanguage(null)
  }
  return () => {
    try {
      chrome.storage.onChanged.removeListener(onChanged)
    } catch {
      /* extension context gone */
    }
  }
}
