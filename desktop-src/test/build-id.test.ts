// @vitest-environment node
// The build identity a built plugin.js carries (desktop-src/esbuild.config.mjs): `tube-build:<sha256>`, the hash of the
// bundle as built with the placeholder in its place, and the plugin version of plugin/plugin.yaml. The plugin reads the
// same mark from the file on disk (plugin/adapters/desktop_build.py, pattern `tube-build:([0-9a-f]{64})`; checked
// against a real build in tests/test_desktop_build.py): the screen and `GET /status` must agree on it.
import { beforeAll, describe, expect, it } from 'vitest'
import { type DesktopBundle, buildDesktopBundle, readRepoFile } from './repo.mjs'

const PLACEHOLDER = `tube-build:${'0'.repeat(64)}`

let bundle: DesktopBundle
let again: DesktopBundle

beforeAll(() => {
  bundle = buildDesktopBundle()
  again = buildDesktopBundle()
}, 120_000)

const marks = (code: string) => [...code.matchAll(/tube-build:([0-9a-f]{64})/g)].map((m) => m[1])

async function sha256(text: string): Promise<string> {
  const digest = await globalThis.crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

describe('build identity', () => {
  it('the bundle carries one stamped fingerprint: the SHA-256 of the bundle with the placeholder in its place', async () => {
    const found = [...new Set(marks(bundle.code))]
    expect(found).toHaveLength(1)
    const [hash] = found
    expect(hash).not.toMatch(/^0+$/)
    expect(bundle.code).not.toContain(PLACEHOLDER)
    const unstamped = bundle.code.split(`tube-build:${hash}`).join(PLACEHOLDER)
    expect(await sha256(unstamped)).toBe(hash)
  })

  it('the same sources give the same fingerprint (the artifact check compares rebuilds)', () => {
    expect(marks(again.code)).toEqual(marks(bundle.code))
  })

  it('carries the version of plugin.yaml', () => {
    const version = /^version:\s*(\S+)/m.exec(readRepoFile('plugin/plugin.yaml'))?.[1]
    expect(version).toBeTruthy()
    expect(bundle.code).toContain(`version: true ? ${JSON.stringify(version)}`)
  })
})
