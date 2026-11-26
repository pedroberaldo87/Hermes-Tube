// A test that times out keeps running: Vitest reports it and starts the next test, but the timed-out test's
// pending `await` still resumes later. If that leftover work then renders or calls `act()` while the next test is
// in its own `act()`, React reports "overlapping act() calls" and stops flushing updates: every later mount in the
// file renders nothing and fails with "until: not ready". One slow test (a cold page import on a busy machine)
// became a cascade of failures in extension-update-dialog.test.tsx. The helpers below must refuse to act for a test
// that already ended, so only the test that timed out fails.
import { describe, expect, it } from 'vitest'
import { beginTest, click, flush, render, until } from './render'

/** Starts `work` in the context of the current test, then begins the next test (what Vitest does after a timeout). */
async function leftover(work: () => unknown): Promise<unknown> {
  let resume!: () => void
  const gate = new Promise<void>((resolve) => {
    resume = resolve
  })
  const pending = (async () => {
    await gate
    return work()
  })()
  beginTest()
  resume()
  return pending
}

describe('helpers called by a test that already ended', () => {
  it('render, flush, until and click throw instead of acting for the ended test', async () => {
    await expect(leftover(() => render(<p>late</p>))).rejects.toThrow(/test that already ended/)
    await expect(leftover(() => flush(1))).rejects.toThrow(/test that already ended/)
    await expect(leftover(() => until(() => false, 50))).rejects.toThrow(/test that already ended/)
    const button = document.createElement('button')
    await expect(leftover(() => click(button))).rejects.toThrow(/test that already ended/)
    expect(document.body.textContent).not.toContain('late')
  })

  it('the current test keeps working after an earlier one was left behind', async () => {
    await leftover(() => undefined).catch(() => undefined)
    const view = render(<p>now</p>)
    await flush(1)
    await until(() => view.text() === 'now', 1000)
    expect(view.text()).toBe('now')
  })
})
