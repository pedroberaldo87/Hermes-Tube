// V03-F10: useSheet registers one plugin-unload disposer per context, not one per mount cycle (the SDK's onDispose
// has no unregister, so the old per-sheet registration grew the host's list on every open after a last close).
import { afterEach, describe, expect, it } from 'vitest'
import { useSheet } from '../components/sheet'
import { setPluginContext } from '../lib/ctx'
import { render } from './render'
import { createMockCtx } from './sdk-mock'

const ATTR = 'data-v3fix-sheet'
const OTHER = 'data-v3fix-sheet-b'
function Sheet({ attr = ATTR }: { attr?: string }) {
  useSheet(attr, '.PFX_x { color: red }')
  return null
}
const styles = (attr = ATTR) => document.head.querySelectorAll(`style[${attr}]`)

afterEach(() => setPluginContext(null))

describe('useSheet disposers (V03-F10)', () => {
  it('one host disposer however many mount cycles and sheets', () => {
    const handle = createMockCtx()
    setPluginContext(handle.ctx)
    const before = handle.disposers.length
    for (let i = 0; i < 10; i++) {
      const a = render(<Sheet />)
      const b = render(<Sheet attr={OTHER} />)
      expect(styles()).toHaveLength(1)
      a.unmount()
      b.unmount()
      expect(styles()).toHaveLength(0)
    }
    expect(handle.disposers.length - before).toBeLessThanOrEqual(1)
  })

  it('the plugin unload still removes every mounted sheet, and a new context gets its own disposer', () => {
    const first = createMockCtx()
    setPluginContext(first.ctx)
    render(<Sheet />)
    render(<Sheet attr={OTHER} />)
    expect(styles()).toHaveLength(1)
    expect(styles(OTHER)).toHaveLength(1)
    first.dispose()
    expect(styles()).toHaveLength(0)
    expect(styles(OTHER)).toHaveLength(0)

    const second = createMockCtx()
    setPluginContext(second.ctx)
    const before = second.disposers.length
    const view = render(<Sheet />)
    expect(styles()).toHaveLength(1)
    expect(second.disposers.length - before).toBe(1)
    second.dispose()
    expect(styles()).toHaveLength(0)
    view.unmount()
  })
})
