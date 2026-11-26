// A small fake backend for component tests: `'METHOD /route/{param}'` → handler, answered with the contract envelope
// over the sdk-mock's `ctx.rest`. A handler that throws `{code, message}` becomes an error envelope; a route with no
// handler answers `not_found` (and is listed in `missing`). Every request lands in `calls` (with the options, so a
// test can read `timeoutMs`).
import { sdkMock } from './sdk-mock'

export interface FakeRequest {
  method: string
  path: string
  params: Record<string, string>
  query: Record<string, string>
  body: unknown
  opts: Record<string, unknown> | undefined
}

export type FakeRoute = (req: FakeRequest) => unknown

export interface FakeRest {
  routes: Record<string, FakeRoute>
  calls: FakeRequest[]
  missing: string[]
  callsTo(method: string, path: string): FakeRequest[]
}

export function installFakeRest(routes: Record<string, FakeRoute>): FakeRest {
  const fake: FakeRest = {
    routes,
    calls: [],
    missing: [],
    callsTo: (method, path) => fake.calls.filter((c) => c.method === method && c.path === path)
  }
  sdkMock.restHandler = (rawPath, opts) => {
    const [path, qs = ''] = rawPath.split('?')
    const method = String(opts?.method ?? 'GET').toUpperCase()
    for (const [key, handler] of Object.entries(fake.routes)) {
      const [m, tmpl] = key.split(' ')
      if (m !== method) continue
      const names: string[] = []
      const re = new RegExp(`^${tmpl.replace(/\{(\w+)\}/g, (_x, n: string) => (names.push(n), '([^/]+)'))}$`)
      const hit = path.match(re)
      if (!hit) continue
      const params = Object.fromEntries(names.map((n, i) => [n, decodeURIComponent(hit[i + 1])]))
      const req: FakeRequest = { method, path, params, query: Object.fromEntries(new URLSearchParams(qs)), body: opts?.body, opts }
      fake.calls.push(req)
      return Promise.resolve()
        .then(() => handler(req))
        .then(
          (data) => ({ ok: true, data }),
          (error: unknown) => {
            if (error instanceof Error) throw error
            return { ok: false, error }
          }
        )
    }
    fake.missing.push(`${method} ${path}`)
    fake.calls.push({ method, path, params: {}, query: Object.fromEntries(new URLSearchParams(qs)), body: opts?.body, opts })
    return { ok: false, error: { code: 'not_found', message: `no route ${method} ${path}` } }
  }
  return fake
}

export function deferred<T = unknown>() {
  let resolve!: (v: T) => void
  let reject!: (e: unknown) => void
  const promise = new Promise<T>((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

type Tree = { [k: string]: Tree | string }

/** Text of a locale key (fails when the key does not exist), with `{name}` replaced. */
export function textOf(bundle: unknown, key: string, vars: Record<string, string | number> = {}): string {
  let node: Tree | string | undefined = bundle as Tree
  for (const part of key.split('.')) node = typeof node === 'object' ? node[part] : undefined
  if (typeof node !== 'string') throw new Error(`missing locale key: ${key}`)
  return node.replace(/\{(\w+)\}/g, (m, n: string) => (n in vars ? String(vars[n]) : m))
}

/** Every leaf key of a locale tree (`a.b.c`). */
export function leafKeys(tree: unknown, prefix = ''): string[] {
  return Object.entries(tree as Tree).flatMap(([k, v]) => (typeof v === 'string' ? [`${prefix}${k}`] : leafKeys(v, `${prefix}${k}.`)))
}

export const $ = <T extends Element = HTMLElement>(root: ParentNode, sel: string) => root.querySelector<T & HTMLElement>(sel)
export const $$ = <T extends Element = HTMLElement>(root: ParentNode, sel: string) => [...root.querySelectorAll<T & HTMLElement>(sel)]

/** A button by its visible text or its aria-label. */
export function buttonBy(root: ParentNode, label: string): HTMLButtonElement | null {
  return (
    [...root.querySelectorAll<HTMLButtonElement>('button')].find(
      (b) => (b.textContent ?? '').replace(/\s+/g, ' ').trim() === label || b.getAttribute('aria-label') === label
    ) ?? null
  )
}
