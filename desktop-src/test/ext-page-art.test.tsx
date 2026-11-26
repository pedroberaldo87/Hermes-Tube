// "Where to click" drawings of a browser's Extensions page: inline SVG, theme colors only, the accent on what to click,
// a pulsing ring that stops with reduced motion, labels in the app language and in the chosen browser's own words,
// and long labels (the longest browser names in both languages) kept inside the drawing.
import { beforeEach, describe, expect, it } from 'vitest'
import { PLUGIN_ID } from '../../shared/ids'
import { ART_CSS, ART_VIEW_W, ExtPageArt, devLayout, loadLayout, reloadLayout } from '../components/ext-page-art'
import { setPluginContext } from '../lib/ctx'
import { registerLocales } from './locales'
import { CSS_TOKEN } from '../lib/style'
import enJson from '../locales/en/onboarding.json'
import ptJson from '../locales/pt-BR/onboarding.json'
import { textOf } from './fake-rest'
import { render } from './render'
import { createMockCtx, sdkMock } from './sdk-mock'

const L = (key: string, vars?: Record<string, string | number>) => textOf(enJson, key, vars)
const P = (key: string, vars?: Record<string, string | number>) => textOf(ptJson, key, vars)

const BROWSERS = ['chrome', 'chromium', 'edge', 'brave', 'vivaldi', 'opera', 'arc', 'generic'] as const
const art = (root: ParentNode) => root.querySelector('svg[data-part="ext-art"]')
const texts = (root: ParentNode) => [...root.querySelectorAll('svg text')].map((t) => t.textContent ?? '')

beforeEach(() => {
  const h = createMockCtx(PLUGIN_ID)
  setPluginContext(h.ctx)
  registerLocales(h.ctx)
  sdkMock.locale.set('en')
})

describe('the three drawings', () => {
  it('dev: the Extensions header, the browser\'s Developer mode label and its switch under a pulsing ring', () => {
    const view = render(<ExtPageArt kind="dev" dev={L('pair.setup.browsers.chrome.dev')} load={L('pair.setup.browsers.chrome.load')} />)
    const svg = art(view.container)
    expect(svg?.getAttribute('data-art')).toBe('dev')
    expect(svg?.getAttribute('role')).toBe('img')
    expect(svg?.getAttribute('viewBox')).toBe('0 0 480 150')
    expect(svg?.getAttribute('aria-label')).toBe(L('pair.setup.art.dev_label', { dev: 'Developer mode' }))
    expect(texts(view.container)).toEqual(expect.arrayContaining([L('pair.setup.art.title'), L('pair.setup.art.search'), 'Developer mode']))
    expect(svg?.querySelectorAll('[data-part="ext-art-ring"]')).toHaveLength(1)
    expect(svg?.querySelector('[data-part="ext-art-ring"]')?.getAttribute('class')).toMatch(/xart-pulse/)
    expect(svg?.querySelector('[data-part="ext-art-cursor"]')).not.toBeNull()
    // nothing rasterized, nothing loaded
    expect(view.container.querySelector('image, img, use, foreignObject')).toBeNull()
  })

  it('load: Load unpacked highlighted, the other toolbar buttons and the folder dragged onto the dashed area', () => {
    const view = render(<ExtPageArt kind="load" dev={L('pair.setup.browsers.chrome.dev')} load={L('pair.setup.browsers.chrome.load')} />)
    const svg = art(view.container)
    expect(svg?.getAttribute('data-art')).toBe('load')
    expect(svg?.getAttribute('viewBox')).toBe('0 0 480 170')
    expect(svg?.getAttribute('aria-label')).toBe(L('pair.setup.art.load_label', { folder: L('pair.setup.art.folder'), load: 'Load unpacked' }))
    expect(texts(view.container)).toEqual(
      expect.arrayContaining(['Load unpacked', 'Developer mode', L('pair.setup.art.pack'), L('pair.setup.art.update'), L('pair.setup.art.folder')])
    )
    expect(svg?.querySelector('[data-part="ext-art-drop"]')?.getAttribute('class')).toMatch(/xart-pulse/)
  })

  it('reload: the HermesTube card with the plugin\'s version and the Reload button under the pulsing ring', () => {
    const view = render(<ExtPageArt kind="reload" version="0.2.0" />)
    const svg = art(view.container)
    expect(svg?.getAttribute('data-art')).toBe('reload')
    expect(svg?.getAttribute('aria-label')).toBe(L('pair.setup.art.reload_label'))
    expect(texts(view.container)).toEqual(expect.arrayContaining(['HermesTube', '0.2.0', L('pair.setup.art.details'), L('pair.setup.art.remove')]))
    expect(svg?.querySelector('[data-part="ext-art-ring"]')?.tagName.toLowerCase()).toBe('circle')
  })

  it('size: full (up to ~480 px) by default, small (~320 px) on request', () => {
    expect(art(render(<ExtPageArt kind="reload" />).container)?.getAttribute('data-size')).toBe('full')
    expect(art(render(<ExtPageArt kind="reload" size="small" />).container)?.getAttribute('data-size')).toBe('small')
    expect(ART_CSS).toMatch(/max-width:\s*480px/)
    expect(ART_CSS).toMatch(/\[data-size='small'\][^}]*max-width:\s*320px/)
  })

  it('PT-BR: the labels and the description follow the app language', () => {
    sdkMock.locale.set('pt-BR')
    const dev = render(<ExtPageArt kind="dev" dev={P('pair.setup.browsers.chrome.dev')} load={P('pair.setup.browsers.chrome.load')} />)
    expect(texts(dev.container)).toEqual(expect.arrayContaining(['Extensões', 'Pesquisar extensões', 'Modo do desenvolvedor']))
    expect(art(dev.container)?.getAttribute('aria-label')).toBe(P('pair.setup.art.dev_label', { dev: 'Modo do desenvolvedor' }))
    const load = render(<ExtPageArt kind="load" dev={P('pair.setup.browsers.chrome.dev')} load={P('pair.setup.browsers.chrome.load')} />)
    expect(texts(load.container)).toEqual(expect.arrayContaining(['Carregar sem compactação', 'Compactar extensão', 'Atualizar']))
    const reload = render(<ExtPageArt kind="reload" version="0.2.0" />)
    expect(texts(reload.container)).toEqual(expect.arrayContaining(['Detalhes', 'Remover']))
    expect(art(reload.container)?.getAttribute('aria-label')).toBe(P('pair.setup.art.reload_label'))
  })
})

describe('the Chrome names in both languages', () => {
  it.each([
    ['title', 'Extensions', 'Extensões'],
    ['search', 'Search extensions', 'Pesquisar extensões'],
    ['pack', 'Pack extension', 'Compactar extensão'],
    ['update', 'Update', 'Atualizar'],
    ['details', 'Details', 'Detalhes'],
    ['remove', 'Remove', 'Remover'],
    ['folder', 'HermesTube Extension', 'HermesTube Extension']
  ])('%s', (key, en, pt) => {
    expect(L(`pair.setup.art.${key}`)).toBe(en)
    expect(P(`pair.setup.art.${key}`)).toBe(pt)
  })
})

describe('long labels stay inside the drawing', () => {
  const cases = BROWSERS.flatMap((b) => [
    ['en', b, L(`pair.setup.browsers.${b}.dev`), L(`pair.setup.browsers.${b}.load`)],
    ['pt-BR', b, P(`pair.setup.browsers.${b}.dev`), P(`pair.setup.browsers.${b}.load`)]
  ])

  it.each(cases)('%s · %s', (lang, _b, dev, load) => {
    const T = lang === 'en' ? L : P
    const d = devLayout(dev, T('pair.setup.art.title'), T('pair.setup.art.search'))
    // the label ends where the reference puts it, starts after the search box, and the ring holds label and switch
    expect(d.dev.x - d.dev.w).toBeGreaterThanOrEqual(d.search.x + d.search.w + 8)
    expect(d.ring.x).toBeGreaterThanOrEqual(d.search.x + d.search.w)
    expect(d.ring.x).toBeLessThanOrEqual(d.dev.x - d.dev.w)
    expect(d.ring.x + d.ring.w).toBeLessThanOrEqual(ART_VIEW_W - 2)
    expect(d.title.w).toBeLessThanOrEqual(d.search.x - 46 - 8)
    // the placeholder fits its box (cut with an ellipsis when the box shrinks)
    expect(d.searchText.length * 11 * 0.56).toBeLessThanOrEqual(d.search.w - 20)

    const l = loadLayout(load, T('pair.setup.art.pack'), T('pair.setup.art.update'), dev)
    expect(l.ring.x + l.ring.w).toBeLessThanOrEqual(ART_VIEW_W - 2)
    for (const b of l.buttons) {
      expect(b.x + b.w).toBeLessThanOrEqual(464)
      expect(b.text.w).toBeLessThanOrEqual(b.w - 20)
    }
    expect(l.buttons[0].label).toBe(load)
    expect(l.dev.x - l.dev.w).toBeGreaterThan(46 + l.title.w)

    const r = reloadLayout(T('pair.setup.art.details'), T('pair.setup.art.remove'))
    expect(r.buttons[1].x + r.buttons[1].w).toBeLessThan(292 - 14)
  })

  it('a label too long for its room is squeezed to it (textLength), never cut', () => {
    const view = render(<ExtPageArt kind="dev" dev={'Modo de desenvolvedor (Developer mode) — muito longo'} load="x" />)
    const label = [...view.container.querySelectorAll('svg text')].find((t) => t.textContent?.startsWith('Modo de'))
    expect(label?.getAttribute('textLength')).not.toBeNull()
    expect(label?.getAttribute('lengthAdjust')).toBe('spacingAndGlyphs')
    expect(Number(label?.getAttribute('textLength'))).toBeLessThanOrEqual(200)
  })

  it('the Chrome labels in English keep the reference geometry (no squeeze)', () => {
    const d = devLayout('Developer mode', 'Extensions', 'Search extensions')
    expect(d.dev.fit).toBeUndefined()
    expect(d.search.w).toBe(140)
    expect(d.searchText).toBe('Search extensions')
    const l = loadLayout('Load unpacked', 'Pack extension', 'Update', 'Developer mode')
    expect(l.buttons.map((b) => b.label)).toEqual(['Load unpacked', 'Pack extension', 'Update'])
  })
})

describe('the stylesheet', () => {
  it('theme variables only, the accent on the highlight, prefixed classes', () => {
    expect(ART_CSS).not.toMatch(/#[0-9a-fA-F]{3,8}\b|\brgba?\(|\bhsla?\(|\bwhite\b|\bblack\b/)
    expect(ART_CSS).toMatch(/xart-ring\s*\{[^}]*var\(--ui-accent\)/)
    expect(ART_CSS).toContain(`.${CSS_TOKEN}xart`)
  })

  it('the pulse stops with reduced motion', () => {
    const reduced = ART_CSS.match(/@media\s*\(prefers-reduced-motion:\s*reduce\)\s*\{([\s\S]*?)\n\}/)
    expect(reduced?.[1]).toMatch(/xart-pulse[\s\S]*animation:\s*none/)
  })

  it('mounted once while a drawing is on screen, removed after the last one', () => {
    const a = render(<ExtPageArt kind="reload" />)
    const b = render(<ExtPageArt kind="reload" size="small" />)
    const sheets = () => [...document.head.querySelectorAll('style')].filter((s) => (s.textContent ?? '').includes('xart-pulse'))
    expect(sheets()).toHaveLength(1)
    a.unmount()
    expect(sheets()).toHaveLength(1)
    b.unmount()
    expect(sheets()).toHaveLength(0)
  })
})
