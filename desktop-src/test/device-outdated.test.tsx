// The outdated-extension line in "Connected browsers" shows whole: it wraps instead of ending in "…", and it uses the
// row's full width under "Disconnect" (the button stays next to the name). jsdom does not measure, so the line is
// checked by its classes and by the rules the plugin sheets give it (the real layout is in
// device-outdated.browser.test.tsx). The sentence stays short and says the three things in both languages.
import { beforeEach, describe, expect, it } from 'vitest'
import type { Device, StatusResponse } from '../../shared/api-types'
import { PLUGIN_ID } from '../../shared/ids'
import { OnboardingDialog } from '../dialogs/onboarding'
import { ONBOARDING_CSS } from '../dialogs/onboarding/style'
import { setPluginContext } from '../lib/ctx'
import { registerLocales } from './locales'
import { CLASS_PREFIX, resolveCss } from '../lib/style'
import { CSS_ORDER } from '../styles'
import enOnboarding from '../locales/en/onboarding.json'
import ptOnboarding from '../locales/pt-BR/onboarding.json'
import { $, installFakeRest, textOf } from './fake-rest'
import { click, flush, render } from './render'
import { readRepoFile } from './repo.mjs'
import { createMockCtx } from './sdk-mock'

const L = (key: string, vars?: Record<string, string | number>) => textOf(enOnboarding, key, vars)
const P = (key: string, vars?: Record<string, string | number>) => textOf(ptOnboarding, key, vars)
const NOW_S = Math.floor(Date.now() / 1000)

// ------------------------------------------------------------------ a small cascade over the plugin sheets

interface Rule {
  selector: string
  decls: Record<string, { value: string; important: boolean }>
  order: number
}

/** Every style rule, including the ones inside @container/@media (counted as if they applied: the worst case). */
function flatRules(css: string, offset = 0): Rule[] {
  const src = css.replace(/\/\*[\s\S]*?\*\//g, '')
  const out: Rule[] = []
  let start = 0
  for (let i = 0; i < src.length; i++) {
    const c = src[i]
    if (c === '{') {
      const prelude = src.slice(start, i).trim()
      start = i + 1
      if (prelude.startsWith('@')) continue // a group: its rules follow
      const end = src.indexOf('}', i)
      const decls: Rule['decls'] = {}
      for (const part of src.slice(i + 1, end).split(';')) {
        const colon = part.indexOf(':')
        if (colon < 0) continue
        const prop = part.slice(0, colon).trim().toLowerCase()
        let value = part.slice(colon + 1).trim()
        const important = /!important$/.test(value)
        value = value.replace(/\s*!important$/, '')
        if (prop) decls[prop] = { value, important }
      }
      out.push({ selector: prelude, decls, order: offset + out.length })
      i = end
      start = end + 1
    } else if (c === '}' || c === ';') start = i + 1
  }
  return out
}

function specificity(sel: string): number {
  const ids = (sel.match(/#[\w-]+/g) ?? []).length
  const classes = (sel.match(/\.[\w-]+|\[[^\]]+\]|:(?!:)[\w-]+/g) ?? []).length
  const types = (sel.replace(/\[[^\]]+\]/g, '').match(/(?:^|[\s>+~])[a-z][\w-]*/gi) ?? []).length
  return ids * 10_000 + classes * 100 + types
}

/** The value the sheets give `prop` on `el` (no inheritance), or undefined. */
function resolved(el: Element, prop: string, rules: Rule[]): string | undefined {
  let best: { value: string; key: [number, number, number] } | undefined
  for (const r of rules) {
    const d = r.decls[prop]
    if (!d) continue
    for (const sel of r.selector.split(',').map((s) => s.trim())) {
      if (!sel || sel.includes('::')) continue
      let hit = false
      try {
        hit = el.matches(sel)
      } catch {
        hit = false
      }
      if (!hit) continue
      const key: [number, number, number] = [d.important ? 1 : 0, specificity(sel), r.order]
      if (!best || key[0] > best.key[0] || (key[0] === best.key[0] && (key[1] > best.key[1] || (key[1] === best.key[1] && key[2] > best.key[2]))))
        best = { value: d.value, key }
    }
  }
  return best?.value
}

// the app sheet first (in vitest `.css?raw` is empty: read the sheets from disk, in the bundle's order), then the
// Welcome sheet (mounted after it)
const plugin = flatRules(resolveCss(CSS_ORDER.map((name) => readRepoFile(`desktop-src/styles/${name}.css`)).join('\n')))
const RULES = [...plugin, ...flatRules(resolveCss(ONBOARDING_CSS), plugin.length)]

// ------------------------------------------------------------------ the dialog over fake routes

function device(id: string, ext: string | null): Device {
  return { id, name: `Browser ${id}`, created_at: NOW_S - 1000, last_seen: NOW_S - 30, revoked_at: null, origin: null, ext_version: ext }
}

function status(): StatusResponse {
  return {
    new_total: 0,
    new_by_tab: [],
    fav_new: [],
    ext_endpoint_up: true,
    last_rss_at: null,
    refresh_running: false,
    queue_pending: 0,
    search_pending: 0,
    devices_online: 1,
    ext_port: 47615,
    rss_down_since: null,
    rss_fallback_channels: 0
  }
}

beforeEach(() => {
  installFakeRest({
    'GET /devices': () => ({ items: [device('old', '0.1.9'), device('silent', null)] }),
    'GET /extension/setup': () => ({ state: 'installed', path: '/x', bundled_version: '0.2.0', installed_version: '0.2.0', platform: 'macos', browsers: [] }),
    'GET /demo': () => ({ loaded: false }),
    'GET /status': () => status(),
    'GET /channels': () => ({ items: [], total: 0 }),
    'GET /prefs/browser': () => ({ bar_position: 'left', only_favorites: false, home_enabled: false, home_replaces_youtube: false, updated_at: null }),
    'POST /pair/start': () => ({ code: '482913', expires_at: NOW_S + 300, port: 47615 })
  })
  const h = createMockCtx(PLUGIN_ID)
  setPluginContext(h.ctx)
  registerLocales(h.ctx)
})

const rowOf = (root: ParentNode, id: string) => $(root, `[data-part="device-row"][data-id="${id}"]`)!
const noteOf = (root: ParentNode, id: string) => rowOf(root, id).querySelector<HTMLElement>('[data-part="device-outdated"]')!

describe('the outdated-extension line shows whole', () => {
  it('the cascade helper sees the cut rule on a plain reason line (the old class)', () => {
    // a reason line as the list draws it: one line, cut with "…"
    const el = document.createElement('div')
    el.className = `${CLASS_PREFIX}srow-reason ${CLASS_PREFIX}t-label`
    expect(resolved(el, 'white-space', RULES)).toBe('nowrap')
    expect(resolved(el, 'text-overflow', RULES)).toBe('ellipsis')
  })

  it.each(['old', 'silent'])('%s: wraps with the existing wrapping reason class, no "…" rule and no line cap', async (id) => {
    const view = render(<OnboardingDialog onClose={() => undefined} />)
    await flush(14)
    const note = noteOf(view.container, id)
    expect(note).not.toBeNull()
    // the existing pattern of a reason that wraps
    expect(note.className).toMatch(/(^|\s)\S*srow-reason-wrap(\s|$)/)
    // and nothing in the sheets cuts it: wraps, no ellipsis, no line clamp, height follows the text
    expect(resolved(note, 'white-space', RULES)).toBe('normal')
    expect(resolved(note, 'text-overflow', RULES)).not.toBe('ellipsis')
    expect(['none', undefined]).toContain(resolved(note, '-webkit-line-clamp', RULES))
    expect(['none', undefined]).toContain(resolved(note, 'line-clamp', RULES))
    expect(['auto', undefined]).toContain(resolved(note, 'height', RULES))
    expect(resolved(note, 'overflow', RULES)).not.toBe('hidden')
    view.unmount()
  })

  it('uses the full row width under "Disconnect"; the button stays in the row and works', async () => {
    const view = render(<OnboardingDialog onClose={() => undefined} />)
    await flush(14)
    const row = rowOf(view.container, 'old')
    const note = noteOf(view.container, 'old')
    // out of the name column, a grid item of the row that runs to its last column
    expect(note.parentElement).toBe(row)
    expect(resolved(note, 'grid-column', RULES)).toBe('2 / -1')
    const revoke = row.querySelector<HTMLButtonElement>('[data-part="device-revoke"]')!
    expect(revoke).not.toBeNull()
    click(revoke)
    await flush()
    expect(revoke.getAttribute('aria-expanded')).toBe('true')
    expect(view.container.querySelector('[data-part="approval-confirm"]')).not.toBeNull()
    view.unmount()
  })
})

describe('the sentence', () => {
  const both = (k: string) => [
    ['en', L(k, { version: '0.1.9' })],
    ['pt-BR', P(k, { version: '0.1.9' })]
  ]

  it.each(['devices.outdated', 'devices.outdated_unknown'])('%s says the three things in both languages', (k) => {
    const [[, en], [, pt]] = both(k)
    // 1. this browser's extension is older
    expect(en).toMatch(/older/i)
    expect(pt).toMatch(/mais antiga/)
    // 2. update the files, then Reload
    expect(en).toMatch(/update the files/i)
    expect(en).toContain('Reload')
    expect(pt).toMatch(/atualize os arquivos/i)
    expect(pt).toContain('Recarregar')
    // 3. if it stays, the browser loads it from another folder, whose path is under Details
    expect(en).toMatch(/another folder/)
    expect(en).toContain('Details')
    expect(pt).toMatch(/outra pasta/)
    expect(pt).toContain('Detalhes')
    if (k === 'devices.outdated') for (const [, s] of both(k)) expect(s).toContain('0.1.9')
  })

  it.each(['devices.outdated', 'devices.outdated_unknown'])('%s is short: at most 130 characters in each language', (k) => {
    for (const [lang, s] of both(k)) expect(s.length, `${lang}: ${s}`).toBeLessThanOrEqual(130)
  })
})
