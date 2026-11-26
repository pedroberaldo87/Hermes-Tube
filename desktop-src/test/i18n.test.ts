// i18n: every namespace exists in EN and PT-BR; `common` complete in both languages.
import { describe, expect, it } from 'vitest'
import { ERROR_CODES } from '../../shared/api-types'
import { MESSAGE_KEYS } from '../../shared/ids'
import { setPluginContext } from '../lib/ctx'
import { EMBEDDED, LOCALES, NAMESPACES, NAMESPACE_OWNERS, interpolate, registerEmbeddedTexts, tNow } from '../lib/i18n'
import { registerLocales } from './locales'
import { createMockCtx } from './sdk-mock'
import { listRepoFiles, readRepoFile } from './repo.mjs'

type Tree = { [k: string]: Tree | string }

function leafKeys(tree: Tree, prefix = ''): string[] {
  return Object.entries(tree).flatMap(([k, v]) =>
    typeof v === 'string' ? [`${prefix}${k}`] : leafKeys(v, `${prefix}${k}.`)
  )
}

const load = (loc: string, ns: string) => JSON.parse(readRepoFile(`desktop-src/locales/${loc}/${ns}.json`)) as Tree

describe('locale files', () => {
  it('each locale has exactly one file per namespace', () => {
    for (const loc of LOCALES) {
      const files = listRepoFiles(`desktop-src/locales/${loc}`, ['.json']).map((f) => f.split('/').pop()?.replace(/\.json$/, ''))
      expect(files.sort()).toEqual([...NAMESPACES].sort())
    }
  })

  it('every namespace has a declared owner', () => {
    expect(Object.keys(NAMESPACE_OWNERS).sort()).toEqual([...NAMESPACES].sort())
  })

  it('common has the same keys in EN and PT-BR', () => {
    expect(leafKeys(load('pt-BR', 'common')).sort()).toEqual(leafKeys(load('en', 'common')).sort())
  })

  it('common carries the MESSAGE_KEYS and one message per error code', () => {
    for (const loc of LOCALES) {
      const keys = new Set(leafKeys(load(loc, 'common')))
      for (const k of Object.values(MESSAGE_KEYS)) expect(keys.has(k), `${loc}: ${k}`).toBe(true)
      for (const code of ERROR_CODES) expect(keys.has(`errors.${code}`), `${loc}: errors.${code}`).toBe(true)
    }
  })

  it('the other namespaces start as a valid JSON object', () => {
    for (const loc of LOCALES) for (const ns of NAMESPACES) expect(typeof load(loc, ns)).toBe('object')
  })
})

describe('interpolate', () => {
  it('replaces {name} with the values and keeps what did not come', () => {
    expect(interpolate('▶ {count} novos', { count: 12 })).toBe('▶ 12 novos')
    expect(interpolate('{a} e {b}', { a: 'x' })).toBe('x e {b}')
    expect(interpolate('no vars')).toBe('no vars')
  })
})

describe('host without ctx.i18n (older Desktop)', () => {
  it('registering does not break; tNow uses the embedded EN, then the loaded EN; a missing key shows nothing', () => {
    const ctx = { ...createMockCtx().ctx, i18n: undefined }
    setPluginContext(ctx)
    expect(() => registerEmbeddedTexts(ctx)).not.toThrow()
    expect(tNow('common', 'plugin_name')).toBe('HermesTube')
    expect(tNow('common', 'nav.home')).toBe('')
    expect(() => registerLocales(ctx)).not.toThrow()
    expect(tNow('common', 'nav.home')).toBe('Subscriptions')
    expect(tNow('common', 'chip.new', { count: 4 })).toBe('▶ 4 new')
    expect(tNow('common', 'does.not.exist')).toBe('')
  })
})

describe('embedded strings', () => {
  it('are the same text as the files (picked from them, never copied)', () => {
    for (const loc of LOCALES) {
      for (const [ns, tree] of Object.entries(EMBEDDED[loc])) {
        const file = load(loc, ns)
        const walk = (node: unknown, path: string[]) => {
          if (typeof node === 'string') {
            let at: Tree | string | undefined = file
            for (const p of path) at = typeof at === 'object' ? at[p] : undefined
            expect(at, `${loc}/${ns}: ${path.join('.')}`).toBe(node)
          } else if (node && typeof node === 'object') for (const [k, v] of Object.entries(node)) walk(v, [...path, k])
        }
        walk(tree, [])
      }
    }
  })

  it('only what the loading/error state, the reload notice and register() need', () => {
    expect(Object.keys(EMBEDDED.en.common ?? {}).sort()).toEqual(
      [
        'error_title',
        'loading',
        'pane',
        'plugin_absent',
        'plugin_absent_unnamed',
        'plugin_name',
        'retry',
        'stale_screen',
        'texts_unavailable',
        'update_restart'
      ].sort()
    )
    expect(Object.keys(EMBEDDED.en).sort()).toEqual(['chrome', 'common', 'panes'])
    expect(Object.keys(EMBEDDED['pt-BR']).sort()).toEqual(['chrome', 'common', 'panes'])
  })
})
