// @vitest-environment node
// V03-F7 (C14, C15): the plugin's SDK typings come from the floor it declares, hermes-agent v0.23.1 (regenerated with
// scripts/gen-sdk-dts.mjs from `git archive v0.23.1`), and no code casts the typed host to reach a member: `tsc` checks
// every SDK use against what v0.23.1 really ships. A member newer than the floor is feature-detected, never cast.
import { describe, expect, it } from 'vitest'
import { listRepoFiles, readRepoFile } from './repo.mjs'

const TYPES = 'desktop-src/types/hermes-plugin-sdk.d.ts'

const SOURCES = listRepoFiles('desktop-src', ['.ts', '.tsx']).filter(
  (f) => !f.startsWith('desktop-src/test/') && !f.startsWith('desktop-src/types/') && !/\.test\.tsx?$/.test(f)
)

describe('SDK at the floor (V03-F7)', () => {
  it('the typings are generated from v0.23.1', () => {
    const head = readRepoFile(TYPES).split('\n', 3).join('\n')
    expect(head).toMatch(/Source: hermes-agent v0\.23\.1\b/)
  })

  it('no cast over the typed host or plugin context', () => {
    const casts = /\b(?:host|ctx|getPluginContext\(\)|maybePluginContext\(\))\s*\)?\s*as\s+unknown\s+as\b/
    const found = SOURCES.flatMap((f) =>
      readRepoFile(f)
        .split('\n')
        .flatMap((line, i) => (casts.test(line) ? [`${f}:${i + 1} ${line.trim()}`] : []))
    )
    expect(found).toEqual([])
  })
})
