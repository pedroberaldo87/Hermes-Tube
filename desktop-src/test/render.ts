// Minimal render for component tests (no @testing-library): createRoot + React 19 act.
import { act, type ReactElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { vi } from 'vitest'

import { UNTIL_MS } from './timeout'

interface Mounted {
  root: Root
  container: HTMLElement
}

const mounted = new Set<Mounted>()

// Which test a helper call belongs to. A test that times out keeps running after Vitest has moved on: its pending
// `await` (a cold page import, an `until` loop) resumes during the next test. If that leftover work renders or calls
// `act()` while the next test is inside its own `act()`, React reports "overlapping act() calls" and stops flushing
// updates, so every later mount in the file renders nothing ("until: not ready"). Each test runs in an async context
// tagged with its number (`beginTest`, from setup.ts); a helper called from an older context throws instead of acting,
// so only the test that timed out fails. Node's AsyncLocalStorage, read through `process.getBuiltinModule` (the
// desktop tsconfig has no Node types; Vitest runs these tests in Node).
interface TestRunStore {
  enterWith(run: number): void
  getStore(): number | undefined
}
const { AsyncLocalStorage } = (
  globalThis as unknown as { process: { getBuiltinModule(id: 'node:async_hooks'): { AsyncLocalStorage: new () => TestRunStore } } }
).process.getBuiltinModule('node:async_hooks')
const testRun = new AsyncLocalStorage()
let currentRun = 0

/** Starts a test: the helpers called from now on, in this async context, belong to it. Called by setup.ts. */
export function beginTest(): void {
  currentRun += 1
  testRun.enterWith(currentRun)
}

function assertCurrentTest(): void {
  const run = testRun.getStore()
  if (run !== undefined && run !== currentRun) {
    throw new Error('render helper called for a test that already ended (it timed out): its leftover work stops here')
  }
}

export interface RenderResult {
  container: HTMLElement
  rerender(ui: ReactElement): void
  unmount(): void
  /** Visible text of the container (normalized spaces). */
  text(): string
}

export function render(ui: ReactElement): RenderResult {
  assertCurrentTest()
  const container = document.createElement('div')
  document.body.appendChild(container)
  const root = createRoot(container)
  const entry = { root, container }
  mounted.add(entry)
  act(() => {
    root.render(ui)
  })
  return {
    container,
    rerender(next) {
      act(() => {
        root.render(next)
      })
    },
    unmount() {
      act(() => {
        root.unmount()
      })
      container.remove()
      mounted.delete(entry)
    },
    text: () => (container.textContent ?? '').replace(/\s+/g, ' ').trim()
  }
}

export function cleanupRendered(): void {
  for (const m of [...mounted]) {
    act(() => {
      m.root.unmount()
    })
    m.container.remove()
    mounted.delete(m)
  }
}

/** Lets pending promises (mock fetch, effects) settle inside act. */
export async function flush(rounds = 5): Promise<void> {
  for (let i = 0; i < rounds; i++) {
    assertCurrentTest()
    await act(async () => {
      await Promise.resolve()
    })
  }
}

/** Advances the fake clock (vi.useFakeTimers) inside act and settles the promises. */
export async function advance(ms: number): Promise<void> {
  assertCurrentTest()
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms)
  })
  await flush()
}

// Captured before any test installs fake timers: `until` needs the real clock and a real macrotask.
const realNow = Date.now.bind(Date)
const realSetTimeout = globalThis.setTimeout.bind(globalThis)

/**
 * Waits for `ready` with the fake clock standing still: each turn settles React and the promises, then
 * yields one real macrotask so work that does not ride the microtask queue (dynamic imports, module
 * loading) can land. Bounded by real time, not by a number of turns, so a loaded machine waits longer
 * instead of failing. On timeout it throws its own error (before the test's timeout), so the failure says that a
 * wait never held instead of leaving the next assertion to guess.
 */
export async function until(ready: () => unknown, ms = UNTIL_MS): Promise<void> {
  const end = realNow() + ms
  while (!ready() && realNow() < end) {
    assertCurrentTest()
    if (vi.isFakeTimers()) await advance(0)
    else await flush()
    if (ready()) return
    await new Promise<void>((resolve) => realSetTimeout(resolve, 5))
  }
  if (!ready()) throw new Error(`until: not ready after ${ms} ms`)
}

export function click(el: Element | null): void {
  assertCurrentTest()
  if (!el) throw new Error('click: elemento ausente')
  act(() => {
    ;(el as HTMLElement).click()
  })
}
