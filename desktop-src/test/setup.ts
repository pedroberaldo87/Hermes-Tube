// Setup of the vitest `desktop` project (loaded by vitest.config.ts when present).
import { afterEach, beforeEach, vi } from 'vitest'
import { resetShellState } from '../lib/lifecycle'
import { beginTest, cleanupRendered } from './render'
import { resetSdkMock } from './sdk-mock'

// React 19: enables `act` outside a test renderer
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

// each test in its own async context: a test that timed out cannot act during the next one (render.ts)
beforeEach(() => {
  beginTest()
})

afterEach(() => {
  cleanupRendered()
  resetShellState()
  resetSdkMock()
  vi.useRealTimers()
})
