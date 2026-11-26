// The bar's header line: "HermesTube" stays whole in YouTube's 240 px guide with the section open.
// jsdom has no layout, so these tests pin the rules that decide the result:
//  - only the title may shrink (every other part of the line keeps its size), and only as the very last resort;
//  - a header too narrow for every part drops the Edit label first (the button keeps its icon and its name);
//  - the open header in the guide uses the room YouTube's own section headers use (the whole section width);
//  - the order of the parts does not change.
// The measured result (title width against its text, 240 px, both languages, 1 to 3 digits) is in the e2e scenario.
import { render } from 'preact'
import { afterEach, describe, expect, it } from 'vitest'
import type { Language } from '../src/lib/i18n'
import { setLanguage, t } from '../src/lib/i18n'
import { DOCK } from '../src/content/sidebar/dock-layout'
import { DOCK_CSS, SECTION_CSS } from '../src/content/sidebar/styles'
import { SectionView, type SectionProps } from '../src/content/sidebar/view'

const noop = () => undefined

function head(lang: Language, o: Partial<SectionProps> = {}): HTMLElement {
  setLanguage(lang)
  const mount = document.createElement('div')
  document.body.append(mount)
  const props: SectionProps = {
    t: (key, vars) => t('sidebar', key, vars),
    lang,
    data: { total: 888, tabs: [], folders: [], refreshing: false },
    tree: [],
    expanded: new Set(),
    focusKey: null,
    openKey: null,
    conn: 'connected',
    onClick: noop,
    onKeyDown: noop,
    onFocusIn: noop,
    placement: 'left',
    onEdit: noop,
    onHead: noop,
    onGear: noop,
    ...o
  }
  render(<SectionView {...props} />, mount)
  return mount.querySelector<HTMLElement>('.head')!
}

/** The declarations of a top-level rule (`\n<selector> {`), as written. */
const rule = (css: string, selector: string): string => {
  const at = css.indexOf(`\n${selector} {`)
  expect(at, selector).toBeGreaterThanOrEqual(0)
  return css.slice(at, css.indexOf('}', at))
}

/** The `@container tube-head (max-width: Npx)` block: its width and its body. */
function compactBlock(css: string): { max: number; body: string } {
  const m = /@container tube-head \(max-width: ([\d.]+)px\) \{/.exec(css)
  expect(m, '@container tube-head').not.toBeNull()
  let depth = 0
  let end = m!.index + m![0].length - 1
  for (; end < css.length; end++) {
    if (css[end] === '{') depth++
    else if (css[end] === '}' && --depth === 0) break
  }
  return { max: Number(m![1]), body: css.slice(m!.index + m![0].length, end) }
}

const inner = (body: string, selector: string): string => {
  const at = body.indexOf(`\n  ${selector} {`)
  expect(at, selector).toBeGreaterThanOrEqual(0)
  return body.slice(at, body.indexOf('}', at))
}

afterEach(() => {
  document.body.innerHTML = ''
  setLanguage('en')
})

describe('header line: parts and names', () => {
  for (const lang of ['en', 'pt-BR'] as const) {
    it(`${lang}: wing, title, total, chevron, Edit, gear, in this order; Edit keeps its name with or without its label`, () => {
      const h = head(lang)
      expect([...h.children].map((el) => el.getAttribute('data-part') ?? el.className)).toEqual(['wing', 'collapse', 'total', 'collapse-icon', 'edit', 'gear'])
      expect(h.querySelector('[data-part="collapse"]')!.textContent).toBe('HermesTube')
      const edit = h.querySelector<HTMLElement>('[data-part="edit"]')!
      const label = t('sidebar', 'edit')
      expect(label).toBe(lang === 'en' ? 'Edit' : 'Editar')
      // the name does not depend on the label being shown
      expect(edit.getAttribute('aria-label')).toBe(label)
      expect(edit.getAttribute('title')).toBe(t('sidebar', 'edit_title'))
      expect(edit.textContent).toBe(label)
      expect(edit.querySelector('.edit-label')!.textContent).toBe(label)
      expect(edit.querySelector('svg')!.getAttribute('aria-hidden')).toBe('true')
    })
  }

  it('edit mode on: the same button, pressed; settings open: the gear says so', () => {
    const h = head('pt-BR', { editing: true, settings: { status: 'idle' } })
    const edit = h.querySelector<HTMLElement>('[data-part="edit"]')!
    expect(edit.getAttribute('aria-pressed')).toBe('true')
    expect(edit.getAttribute('aria-label')).toBe('Editar')
    expect(h.querySelector('[data-part="gear"]')!.getAttribute('aria-expanded')).toBe('true')
  })

  it('collapsed: wing, title, total and chevron only (no Edit, no gear)', () => {
    const h = head('pt-BR', { collapsed: true })
    expect([...h.children].map((el) => el.getAttribute('data-part') ?? el.className)).toEqual(['wing', 'collapse', 'total', 'collapse-icon'])
  })

  it('dock: wing, title, total, Edit, gear, close', () => {
    const h = head('pt-BR', { placement: 'right', onCloseBar: noop })
    expect([...h.children].map((el) => el.getAttribute('data-part') ?? el.className)).toEqual(['wing', 'head-title', 'total', 'edit', 'gear', 'close-bar'])
  })
})

describe('header line: who gives way', () => {
  for (const [name, css] of [
    ['guide section', SECTION_CSS],
    ['dock', DOCK_CSS]
  ] as const) {
    it(`${name}: every part but the title keeps its size; the title can still shrink, as the last resort`, () => {
      for (const sel of ['.head-mark', '.total', '.spin', '.head-chev', '.edit-btn', '.gear']) expect(rule(css, sel), sel).toMatch(/flex: none;/)
      const title = rule(css, '.head-title')
      expect(title).toMatch(/min-width: 0;/)
      expect(title).toMatch(/text-overflow: ellipsis;/)
      expect(title).not.toMatch(/flex: none|flex-shrink: 0/)
      // the room left over goes before the total (an empty gap), never into the title
      expect(rule(css, '.total')).toMatch(/margin-left: auto;/)
    })

    it(`${name}: a header too narrow for every part drops the Edit label first and keeps its icon`, () => {
      expect(rule(css, '.head')).toMatch(/container: tube-head \/ inline-size;/)
      // wide: the label, no icon
      expect(rule(css, '.edit-btn svg')).toMatch(/display: none;/)
      const { max, body } = compactBlock(css)
      expect(inner(body, '.edit-label')).toMatch(/display: none;/)
      expect(inner(body, '.edit-btn svg')).toMatch(/display: block;/)
      // the open header in the 240 px guide is 204 px wide (24 px of padding on the left): always compact
      expect(max).toBeGreaterThan(204)
      // the dock at its normal width (header: dock width - 8 px section padding - 12 px row end - 24 px padding) keeps the label
      expect(DOCK.width - 8 - 12 - 24).toBeGreaterThan(max)
    })
  }

  it('the open section in the guide spans the width YouTube gives its own section headers', () => {
    expect(rule(SECTION_CSS, ".section[data-placement='left']:not([data-collapsed]) .head")).toMatch(/margin-right: 0;/)
    // collapsed and dock: the header keeps the row end on the right, as before
    expect(rule(SECTION_CSS, '.head')).toMatch(/margin: 0 var\(--g-row-end\) 0 0;/)
    expect(rule(DOCK_CSS, '.head')).toMatch(/margin: 0 var\(--g-row-end\) 0 0;/)
  })
})
