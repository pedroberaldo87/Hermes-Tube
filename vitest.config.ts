// Vitest: two projects, both in jsdom.
//  - desktop:   desktop-src/**/*.test.ts(x), the app's React; `@hermes/plugin-sdk` → the SDK mock
//               (desktop-src/test/sdk-mock.ts; the alias points at it even before it exists).
//  - extension: extension/test/**/*.test.ts(x), Preact; optional setup (extension/test/setup.ts).
// No tests → passes (passWithNoTests). Playwright scenarios stay out (npm run e2e).
import { existsSync } from 'node:fs'
import { availableParallelism } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import preact from '@preact/preset-vite'
import { defineConfig } from 'vitest/config'
import { TEST_TIMEOUT_MS } from './desktop-src/test/timeout'

const ROOT = dirname(fileURLToPath(import.meta.url))
const at = (...p: string[]) => join(ROOT, ...p)
const optional = (p: string) => (existsSync(p) ? [p] : [])

export default defineConfig({
  test: {
    passWithNoTests: true,
    // Half the cores, not all but one (Vitest's default). With one jsdom worker per core, a busy machine starved the
    // tests that mount whole pages (they rendered nothing within their wait): three full runs at once failed every
    // time with the default, and passed every time with 3 workers each (9 on 10 cores).
    maxWorkers: Math.max(1, Math.floor(availableParallelism() / 2)),
    // a project does not inherit the options here: the timeout is repeated in each one (TEST_TIMEOUT_MS)
    testTimeout: TEST_TIMEOUT_MS,
    projects: [
      {
        root: ROOT,
        resolve: {
          alias: [
            { find: /^@hermes\/plugin-sdk$/, replacement: at('desktop-src', 'test', 'sdk-mock.ts') },
            { find: /^@shared\//, replacement: `${at('shared')}/` }
          ]
        },
        test: {
          name: 'desktop',
          environment: 'jsdom',
          testTimeout: TEST_TIMEOUT_MS,
          include: ['desktop-src/**/*.test.ts', 'desktop-src/**/*.test.tsx'],
          setupFiles: optional(at('desktop-src', 'test', 'setup.ts'))
        }
      },
      {
        root: ROOT,
        plugins: [preact()],
        resolve: { alias: [{ find: /^@shared\//, replacement: `${at('shared')}/` }] },
        test: {
          name: 'extension',
          environment: 'jsdom',
          testTimeout: TEST_TIMEOUT_MS,
          include: ['extension/test/**/*.test.ts', 'extension/test/**/*.test.tsx'],
          setupFiles: optional(at('extension', 'test', 'setup.ts'))
        }
      }
    ]
  }
})
