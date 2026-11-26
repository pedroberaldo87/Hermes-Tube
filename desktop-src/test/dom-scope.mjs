// The DOM-scope rule (plans A11/A12, V03-F4) as a real parse: the TypeScript compiler API and its type checker, not
// line regexes. Desktop code must stay inside its own scope. A hit is any of:
//  - a member of the app's document or window outside a short allow-list (`ALLOWED`): `document.body`, `.head`,
//    `.documentElement`, `.querySelector*`, `.getElementById`, `window.onkeydown = …`, `document.addEventListener`…
//    The receiver is found by its TYPE (Document, Window, `typeof globalThis`), so aliases (`const d = document`),
//    chains (`el.ownerDocument.body`, `x.defaultView.addEventListener`), `self.`/`globalThis.`, bracket access with a
//    string (`document["addEventListener"]`), line breaks and spaces (`window . addEventListener`), the comma form
//    (`(0, window.setInterval)`) and destructuring (`const { body } = document`) all resolve to the same check. A
//    computed key on the document or window (`document[k]`) is a hit too;
//  - a bare global from lib.dom that is really the window's: `addEventListener(…)`, `setInterval(…)`, `onkeydown = …`,
//    `top`, `parent`, `frames`, `opener` (a local of the same name is not, the checker tells them apart);
//  - `X.prototype.addEventListener` (`EventTarget.prototype.addEventListener.call(window, …)`), and `getRootNode()`
//    (the document or a host shadow root);
//  - an `addEventListener` on a target typed only `EventTarget`/`Node`/`any`/`unknown` (what `getRootNode()` and
//    loose aliases give): it may be the document;
//  - a capture-phase listener on any target, `ctx` included: `true`, `!0`, a boolean variable, `{ capture: … }` unless
//    the value is plainly false.
// The sanctioned ways stay clean: `ctx.addEventListener(window, …)`, `maybePluginContext()?.setInterval(…)`, handlers
// on the plugin's own elements, `document.activeElement`, `document.createElement`, `typeof document`.
// Comments and strings are never code to the parser, so they never hit.
import { dirname, join } from 'node:path'
import ts from 'typescript'
import { REPO_ROOT } from './repo.mjs'

/** Members of the document or window the plugin may read or call. Everything else is a hit. */
export const ALLOWED = {
  document: new Set(['activeElement', 'createElement', 'createTextNode', 'createDocumentFragment', 'hasFocus', 'visibilityState', 'hidden']),
  window: new Set([
    'document',
    'navigator',
    'innerHeight',
    'innerWidth',
    'devicePixelRatio',
    'matchMedia',
    'getComputedStyle',
    'requestAnimationFrame',
    'cancelAnimationFrame',
    'setTimeout',
    'clearTimeout',
    'clearInterval',
    'Event',
    'CustomEvent',
    'KeyboardEvent',
    'MouseEvent',
    'URL',
    'Blob'
  ])
}

const HOST_TYPES = { Document: 'document', HTMLDocument: 'document', Window: 'window', WindowProxy: 'window', globalThis: 'window' }
const BARE_GLOBALS = new Set(['addEventListener', 'removeEventListener', 'dispatchEvent', 'setInterval', 'top', 'parent', 'frames', 'opener'])
const MARKUP = /^(?:body|head|documentElement|querySelector|querySelectorAll|getElementById|getElementsBy\w+|elementFromPoint|elementsFromPoint|styleSheets|adoptedStyleSheets|forms|images|links|scripts|all)$/
const LOOSE_TARGETS = new Set(['EventTarget', 'Node'])

export const RULE = {
  listener: 'document/window listener',
  handler: 'document/window event handler',
  markup: 'app markup (document.body/head/querySelector…)',
  interval: 'bare setInterval',
  member: 'other document/window member',
  computed: 'computed access on the document/window',
  prototype: 'prototype listener',
  root: 'getRootNode (reaches outside the plugin)',
  loose: 'listener on an untyped target',
  capture: 'capture-phase listener'
}

function ruleFor(name) {
  if (/^(?:add|remove)EventListener$|^dispatchEvent$/.test(name)) return RULE.listener
  if (/^on[a-z]+$/.test(name)) return RULE.handler
  if (name === 'setInterval') return RULE.interval
  if (MARKUP.test(name)) return RULE.markup
  return RULE.member
}

/** The compiler options of tsconfig.desktop.json (what `tsc` checks the plugin with). */
function desktopOptions() {
  const file = join(REPO_ROOT, 'tsconfig.desktop.json')
  const read = ts.readConfigFile(file, ts.sys.readFile)
  if (read.error) throw new Error(ts.flattenDiagnosticMessageText(read.error.messageText, '\n'))
  const parsed = ts.parseJsonConfigFileContent(read.config, ts.sys, dirname(file))
  return { ...parsed.options, noEmit: true }
}

/** 'document' | 'window' | null: which host object a type is (unions and intersections included). */
function hostKind(type) {
  if (!type) return null
  if (type.isUnionOrIntersection()) {
    for (const t of type.types) {
      const k = hostKind(t)
      if (k) return k
    }
    return null
  }
  const name = (type.aliasSymbol ?? type.getSymbol())?.getName()
  return (name && HOST_TYPES[name]) || null
}

function looseTarget(checker, type) {
  if (!type) return true
  if (type.flags & (ts.TypeFlags.Any | ts.TypeFlags.Unknown)) return true
  if (type.isUnion()) return type.types.some((t) => looseTarget(checker, t) && !(t.flags & (ts.TypeFlags.Null | ts.TypeFlags.Undefined)))
  const name = type.getSymbol()?.getName()
  return !!name && LOOSE_TARGETS.has(name)
}

const isFalse = (n) =>
  n.kind === ts.SyntaxKind.FalseKeyword ||
  (ts.isPrefixUnaryExpression(n) && n.operator === ts.SyntaxKind.ExclamationToken && ts.isNumericLiteral(n.operand) && n.operand.text !== '0')

function captures(checker, arg) {
  if (arg.kind === ts.SyntaxKind.TrueKeyword) return true
  if (ts.isPrefixUnaryExpression(arg) && arg.operator === ts.SyntaxKind.ExclamationToken && ts.isNumericLiteral(arg.operand) && arg.operand.text === '0') return true
  if (ts.isObjectLiteralExpression(arg)) {
    return arg.properties.some((p) => {
      const name = p.name && (ts.isIdentifier(p.name) || ts.isStringLiteral(p.name)) ? p.name.text : null
      if (name !== 'capture') return false
      if (ts.isShorthandPropertyAssignment(p)) return true
      return ts.isPropertyAssignment(p) && !isFalse(p.initializer)
    })
  }
  if (ts.isFunctionLike(arg) || ts.isArrowFunction(arg)) return false
  const type = checker.getTypeAtLocation(arg)
  if (type.flags & ts.TypeFlags.BooleanLike) return !(type.flags & ts.TypeFlags.BooleanLiteral) || checker.typeToString(type) === 'true'
  if (type.isUnion() && type.types.some((t) => t.flags & ts.TypeFlags.BooleanLike && checker.typeToString(t) === 'true')) return true
  const cap = type.getProperty?.('capture')
  if (cap && !ts.isIdentifier(arg)) return false
  if (cap) {
    const ct = checker.getTypeOfSymbolAtLocation(cap, arg)
    return checker.typeToString(ct) !== 'false' && checker.typeToString(ct) !== 'undefined'
  }
  return false
}

/** The name of a property access, or of an element access with a string key; `undefined` for a computed key. */
function memberName(node) {
  if (ts.isPropertyAccessExpression(node)) return node.name.text
  const arg = node.argumentExpression
  if (ts.isStringLiteralLike(arg)) return arg.text
  return undefined
}

function fromLib(program, symbol) {
  const decls = symbol?.declarations ?? []
  return decls.length > 0 && decls.every((d) => program.isSourceFileDefaultLibrary(d.getSourceFile()))
}

function scanFile(program, checker, sf, label) {
  const hits = []
  const hit = (node, rule) => {
    const { line } = sf.getLineAndCharacterOfPosition(node.getStart(sf))
    hits.push({ file: label, line: line + 1, rule, text: node.getText(sf).replace(/\s+/g, ' ').slice(0, 100) })
  }
  const visit = (node) => {
    if (ts.isPropertyAccessExpression(node) || ts.isElementAccessExpression(node)) {
      const name = memberName(node)
      const kind = hostKind(checker.getTypeAtLocation(node.expression))
      if (kind) {
        if (name === undefined) hit(node, RULE.computed)
        else if (!ALLOWED[kind].has(name)) hit(node, ruleFor(name))
      }
      if (name === 'addEventListener' && ts.isPropertyAccessExpression(node.expression) && node.expression.name.text === 'prototype') hit(node, RULE.prototype)
      if (name === 'getRootNode') hit(node, RULE.root)
    } else if (ts.isIdentifier(node) && (BARE_GLOBALS.has(node.text) || /^on[a-z]+$/.test(node.text))) {
      const p = node.parent
      const named = (ts.isPropertyAccessExpression(p) && p.name === node) || (p && 'name' in p && p.name === node && !ts.isShorthandPropertyAssignment(p))
      if (!named && fromLib(program, checker.getSymbolAtLocation(node))) hit(node, ruleFor(node.text))
    } else if (ts.isVariableDeclaration(node) && ts.isObjectBindingPattern(node.name) && node.initializer) {
      const kind = hostKind(checker.getTypeAtLocation(node.initializer))
      if (kind) {
        for (const el of node.name.elements) {
          const key = el.propertyName ?? el.name
          const name = ts.isIdentifier(key) || ts.isStringLiteral(key) ? key.text : undefined
          if (name === undefined) hit(el, RULE.computed)
          else if (!ALLOWED[kind].has(name)) hit(el, ruleFor(name))
        }
      }
    }
    if (ts.isCallExpression(node)) {
      const callee = node.expression
      const name = ts.isPropertyAccessExpression(callee) || ts.isElementAccessExpression(callee) ? memberName(callee) : ts.isIdentifier(callee) ? callee.text : undefined
      if (name === 'addEventListener') {
        if (node.arguments.slice(2).some((a) => captures(checker, a))) hit(node, RULE.capture)
        if (ts.isPropertyAccessExpression(callee) || ts.isElementAccessExpression(callee)) {
          const target = checker.getTypeAtLocation(callee.expression)
          if (!hostKind(target) && looseTarget(checker, target)) hit(node, RULE.loose)
        }
      }
    }
    ts.forEachChild(node, visit)
  }
  visit(sf)
  return hits
}

/** Hits in the repository files `rels` (root-relative paths), type-checked with tsconfig.desktop.json. */
export function scanRepoFiles(rels) {
  const options = desktopOptions()
  const abs = rels.map((r) => join(REPO_ROOT, r))
  const program = ts.createProgram({ rootNames: abs, options })
  const checker = program.getTypeChecker()
  return rels.flatMap((rel, i) => {
    const sf = program.getSourceFile(abs[i])
    if (!sf) throw new Error(`not parsed: ${rel}`)
    return scanFile(program, checker, sf, rel)
  })
}

/** The declarations a fixture snippet may use: an element, a listener, a ctx like the plugin's. */
export const FIXTURE_PRELUDE = `
declare const el: HTMLElement
declare const x: HTMLElement
declare const f: (e: Event) => void
declare const t: string
declare const ctx: {
  addEventListener(target: EventTarget, type: string, listener: (e: Event) => void, options?: boolean | AddEventListenerOptions): void
  setInterval(fn: () => void, ms: number): number
}
declare function maybePluginContext(): typeof ctx | null
export {}
`

/** Hits per snippet (same rules, same compiler options; each snippet is its own module with FIXTURE_PRELUDE). */
export function scanSnippets(snippets) {
  const options = desktopOptions()
  const dir = join(REPO_ROOT, 'desktop-src', 'test', '__dom_scope_fixtures__')
  const files = new Map(snippets.map((code, i) => [join(dir, `f${i}.ts`), `${FIXTURE_PRELUDE}\n${code}\n`]))
  const host = ts.createCompilerHost(options)
  const base = { getSourceFile: host.getSourceFile, fileExists: host.fileExists, readFile: host.readFile }
  host.getSourceFile = (name, lang, ...rest) => (files.has(name) ? ts.createSourceFile(name, files.get(name), lang, true) : base.getSourceFile(name, lang, ...rest))
  host.fileExists = (name) => files.has(name) || base.fileExists(name)
  host.readFile = (name) => files.get(name) ?? base.readFile(name)
  const program = ts.createProgram({ rootNames: [...files.keys()], options, host })
  const checker = program.getTypeChecker()
  const prelude = FIXTURE_PRELUDE.split('\n').length
  return [...files.keys()].map((name, i) => {
    const sf = program.getSourceFile(name)
    return scanFile(program, checker, sf, `snippet ${i}`)
      .filter((h) => h.line > prelude)
      .map((h) => ({ ...h, line: h.line - prelude }))
  })
}
