// The language of the extension's own pages (the popup, the welcome tab, the update page): every page follows the one
// rule in lib/language.ts (the browser's language before pairing, the one Hermes reports once paired), reads it from
// the same state cache and redraws when it changes, so two pages open at the same time always speak the same language.
import { useEffect, useState } from 'preact/hooks'
import { getLanguage, onLanguageChange, type Language } from '../lib/i18n'
import { followLanguage } from '../lib/language'

/** The current language; the page redraws (and `<html lang>` follows) whenever the rule gives another one. */
export function useLanguage(): Language {
  const [lang, setLang] = useState<Language>(getLanguage())
  useEffect(() => {
    let alive = true
    let stop: (() => void) | null = null
    const apply = () => {
      document.documentElement.lang = getLanguage()
      setLang(getLanguage())
    }
    const off = onLanguageChange(apply)
    void followLanguage().then((unfollow) => {
      if (!alive) return unfollow()
      stop = unfollow
      apply()
    })
    return () => {
      alive = false
      off()
      stop?.()
    }
  }, [])
  return lang
}
