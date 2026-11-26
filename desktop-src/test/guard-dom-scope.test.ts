// @vitest-environment node
// Guard (plans A11/A12, V03-F4): Desktop code stays inside its own scope. The rule is a real parse with the TypeScript
// compiler API and its type checker (`dom-scope.mjs`), over every plugin source (no tests, no preview, no SDK types),
// with the compiler options `tsc` uses for the plugin. It fails on a member of the app's document or window outside a
// short allow-list (listeners, `on*` handlers, `body`/`head`/`documentElement`/`querySelector*`…), on the window's
// bare globals (`addEventListener(…)`, `setInterval(…)`), on prototype listeners, `getRootNode()`, listeners on loosely
// typed targets and capture-phase listeners. The receiver is found by its type, so aliases, chains, bracket access,
// destructuring, `self.`/`globalThis.` and line breaks resolve to the same check (the 14 forms of V03-F4 below).
// Use `ctx.addEventListener` / `ctx.setInterval` (removed on unload, reload and disable) or a handler on the plugin's
// own element. A plugin <style> goes through lib/style.ts or components/sheet.ts: the only two EXCEPTIONS, each with
// its reason; an exception with no hit left fails the guard (stale).
import { beforeAll, describe, expect, it } from 'vitest'
import { type DomHit, RULE, scanRepoFiles, scanSnippets } from './dom-scope.mjs'
import { listRepoFiles } from './repo.mjs'

interface Exception {
  file: string
  rule: string
  /** The hit's code must contain this. */
  text: string
  reason: string
}

export const EXCEPTIONS: readonly Exception[] = [
  {
    file: 'desktop-src/components/sheet.ts',
    rule: RULE.markup,
    text: 'doc',
    reason: "mounts the plugin's own extra <style> sheets in the document head; ref-counted, removed with the last user and on unload"
  },
  {
    file: 'desktop-src/lib/style.ts',
    rule: RULE.markup,
    text: 'doc',
    reason: "mounts the plugin's one prefixed <style> in the document head; replaced on reload and removed on unload"
  }
]

/** The forms the V03 review fed to the old line regexes, which missed all 14. Each must hit. */
export const V03_FORMS: readonly string[] = [
  "const d = document; d.addEventListener('keydown', f)",
  "document['addEventListener']('keydown', f)",
  'el.ownerDocument.body.appendChild(x)',
  "el.getRootNode().addEventListener('keydown', f)",
  "self.addEventListener('keydown', f)",
  'window.onkeydown = f',
  "document.documentElement.style.setProperty('--x', '1')",
  "document.getElementById('app')",
  "EventTarget.prototype.addEventListener.call(window, 'keydown', f)",
  'addEventListener(t, f, { capture: !0 })',
  "document\n  .addEventListener('keydown', f)",
  'const { body } = document',
  "window . addEventListener('keydown', f)",
  '(0, window.setInterval)(() => {}, 5)'
]

/** More forms of the same class (must hit with that rule), and the sanctioned ways (must stay clean). */
const MORE_FORMS: ReadonlyArray<[string, string]> = [
  ["globalThis.addEventListener('keydown', f)", RULE.listener],
  ["const w = el.ownerDocument.defaultView; w?.addEventListener('resize', f)", RULE.listener],
  ["document.querySelectorAll('x')", RULE.markup],
  ['document.head.appendChild(x)', RULE.markup],
  ['const id = setInterval(() => {}, 5)', RULE.interval],
  ['globalThis.setInterval(() => {}, 5)', RULE.interval],
  ['const k = "body"; void document[k as "body"]', RULE.computed],
  ['onkeydown = f', RULE.handler],
  ["el.addEventListener('scroll', f, { capture: true, passive: true })", RULE.capture],
  ["el.addEventListener('keydown', f, true)", RULE.capture],
  ["ctx.addEventListener(document, 'keydown', f, { capture: true })", RULE.capture],
  ["const n: Node = el; n.addEventListener('keydown', f)", RULE.loose]
]
const CLEAN: readonly string[] = [
  "ctx.addEventListener(window, 'focus', f)",
  "maybePluginContext()?.addEventListener(document, 'visibilitychange', f)",
  'ctx.setInterval(() => {}, 5)',
  'maybePluginContext()?.setInterval(() => {}, 5)',
  "el.addEventListener('scroll', f, { passive: true })",
  "el.addEventListener('x', f, { capture: false })",
  'const a = document.activeElement; const n = document.createElement("a"); void [a, n, window.innerHeight]',
  "if (typeof document !== 'undefined' && document.visibilityState === 'visible') void 0",
  'const top = 3; const parent = top + 1; const frames = parent * 2; void frames',
  "// document.body and setInterval( in a comment\nconst s = 'document.addEventListener(\"x\", f, true)'; void s",
  '/* window.onkeydown = f */ const y = 1; void y'
]

const SOURCES = listRepoFiles('desktop-src', ['.ts', '.tsx']).filter(
  (f) =>
    !f.startsWith('desktop-src/test/') &&
    !f.startsWith('desktop-src/preview/') &&
    !f.startsWith('desktop-src/types/') &&
    !/\.test\.tsx?$/.test(f) &&
    !/(^|\/)preview\.scenarios\.tsx?$/.test(f)
)

const matches = (h: DomHit, e: Exception) => h.file === e.file && h.rule === e.rule && h.text.includes(e.text)

describe('guard: Desktop code stays inside its own scope', () => {
  let tree: DomHit[] = []
  let fixtures: DomHit[][] = []
  beforeAll(() => {
    tree = scanRepoFiles(SOURCES)
    fixtures = scanSnippets([...V03_FORMS, ...MORE_FORMS.map(([code]) => code), ...CLEAN])
  }, 180_000)

  it('scans the plugin sources', () => {
    expect(SOURCES.length).toBeGreaterThan(50)
    expect(SOURCES).toContain('desktop-src/pages/manage/Table.tsx')
  })

  it('catches_aliases: each of the 14 V03-F4 forms is a hit', () => {
    expect(V03_FORMS.filter((_, i) => fixtures[i].length === 0)).toEqual([])
  })

  it('more forms of the class hit with the right rule', () => {
    const wrong = MORE_FORMS.flatMap(([code, rule], i) => {
      const hits = fixtures[V03_FORMS.length + i]
      return hits.some((h) => h.rule === rule) ? [] : [`${code} → ${hits.map((h) => h.rule).join(', ') || 'no hit'}`]
    })
    expect(wrong).toEqual([])
  })

  it('the sanctioned ways, comments and strings stay clean', () => {
    const base = V03_FORMS.length + MORE_FORMS.length
    expect(CLEAN.flatMap((code, i) => fixtures[base + i].map((h) => `${code} → [${h.rule}] ${h.text}`))).toEqual([])
  })

  it('no hit in the tree outside EXCEPTIONS', () => {
    const bad = tree.filter((h) => !EXCEPTIONS.some((e) => matches(h, e))).map((h) => `${h.file}:${h.line} [${h.rule}] ${h.text}`)
    expect(bad).toEqual([])
  })

  it('every exception has a reason and still matches a hit (a fixed file leaves the list)', () => {
    expect(EXCEPTIONS.every((e) => e.reason.length > 20)).toBe(true)
    expect(EXCEPTIONS.filter((e) => !tree.some((h) => matches(h, e))).map((e) => e.file)).toEqual([])
  })
})
