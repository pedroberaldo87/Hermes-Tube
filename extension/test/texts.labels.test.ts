// Extension texts that point at something outside the extension, and the queue card title.
//  - Every “quoted” control the extension tells the user to click must exist: either a label of the extension itself
//    or a label the Hermes Desktop plugin really shows (desktop-src/locales/<lang>/*.json), in the same language.
//  - "Where do I find the code?" and the "no active code" error name the real way in: the "HermesTube" sidebar entry,
//    "Pair now" on the welcome screen, "Connect a browser" in Manage.
//  - The queue card title fits unsubscribes and resubscribes alike.
import { h, render } from 'preact'
import { describe, expect, it } from 'vitest'
import { LANGUAGES, NAMESPACES, catalog, setLanguage, type Language } from '../src/lib/i18n'
import type { QueueView } from '../src/popup/queue-view'
import { QueueCard } from '../src/popup/views'

// tsconfig.ext.json does not load @types/node: node:fs comes in through a dynamic import with a minimal local type.
type Fs = { readdirSync(p: string): string[]; readFileSync(p: string, enc: 'utf8'): string }
const fs = (): Promise<Fs> => import('node:fs' as string) as Promise<Fs>
// the repository root, from the test folder (import.meta.dirname: vitest runs on Node)
const ROOT = (import.meta as unknown as { dirname: string }).dirname.replace(/\/extension\/test$/, '')
const desktopLocales = (lang: Language) => `${ROOT}/desktop-src/locales/${lang}/`

type Tree = { [k: string]: string | Tree }

/** Every leaf of the Desktop locale of `lang`, as `namespace.dotted.key` → text. */
async function desktopStrings(lang: Language): Promise<Map<string, string>> {
  const f = await fs()
  const out = new Map<string, string>()
  const walk = (prefix: string, node: Tree) => {
    for (const [k, v] of Object.entries(node)) {
      if (typeof v === 'string') out.set(`${prefix}${k}`, v)
      else walk(`${prefix}${k}.`, v)
    }
  }
  for (const file of f.readdirSync(desktopLocales(lang))) {
    if (file.endsWith('.json')) walk(`${file.slice(0, -5)}.`, JSON.parse(f.readFileSync(desktopLocales(lang) + file, 'utf8')) as Tree)
  }
  return out
}

function desktop(strings: Map<string, string>, key: string): string {
  const v = strings.get(key)
  if (!v) throw new Error(`Desktop locale has no ${key}`)
  return v
}

const QUOTED = /“([^”]+)”/g

describe('labels the extension quotes exist', () => {
  for (const lang of LANGUAGES) {
    it(`${lang}: every “quoted” control is a real label of the extension or of the Desktop`, async () => {
      const desk = new Set((await desktopStrings(lang)).values())
      const own = new Set(NAMESPACES.flatMap((ns) => Object.values(catalog(lang, ns))))
      const missing: string[] = []
      let quoted = 0
      for (const ns of NAMESPACES) {
        for (const [key, text] of Object.entries(catalog(lang, ns))) {
          for (const [, label] of text.matchAll(QUOTED)) {
            quoted++
            if (!desk.has(label) && !own.has(label)) missing.push(`${ns}.${key}: “${label}”`)
          }
        }
      }
      expect(quoted).toBeGreaterThan(0)
      expect(missing).toEqual([])
    })

    it(`${lang}: "where is the code" and the no-code error name the HermesTube entry, Pair now and Connect a browser in Manage`, async () => {
      const desk = await desktopStrings(lang)
      const popup = catalog(lang, 'popup')
      const entry = desktop(desk, 'common.plugin_name')
      const pairNow = desktop(desk, 'home.welcome.pair_action')
      const connect = desktop(desk, 'manage.actions.connect')
      const manage = desktop(desk, 'common.routes.manage')
      const steps = [popup.where_step1, popup.where_step2, popup.where_step3].join(' ')
      for (const text of [steps, popup.err_no_active_code]) {
        expect(text).toContain(entry)
        expect(text).toContain(`“${pairNow}”`)
        expect(text).toContain(`“${connect}”`)
        expect(text).toContain(manage)
      }
    })
  }
})

describe('queue card title', () => {
  const view: QueueView = {
    state: 'waiting',
    heading: null,
    line: '1 approved change is waiting',
    notes: [],
    failures: [],
    holdReason: null,
    channels: ['Resubscribe: Nous Research'],
    ids: ['q1']
  }

  for (const lang of LANGUAGES) {
    it(`${lang}: the title does not call a resubscribe an unsubscribe (nor the other way round)`, () => {
      const label = catalog(lang, 'popup').queue_label
      expect(label).not.toMatch(/unsubscri|cancel|resubscri|reinscri/i)
      setLanguage(lang)
      const root = document.createElement('div')
      render(h(QueueCard, { view, busy: false, error: null, onStop() {}, onResume() {}, onOpenYouTube() {}, onRunNow() {}, onNotNow() {} }), root)
      expect(root.querySelector('#queue-title')?.textContent).toBe(label)
      render(null, root)
    })
  }
})
