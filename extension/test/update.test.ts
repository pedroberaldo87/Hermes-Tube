// Plan B21: the self-update never widens what the extension may reach. A new manifest whose permissions,
// host_permissions, optional_host_permissions (or optional_permissions, content-script matches, externally_connectable,
// web_accessible_resources) grow beyond the running manifest's is refused before anything is written.
import { describe, expect, it } from 'vitest'
import type { ExtPackageFiles } from '../../shared/api-types'
import { PLUGIN_ID } from '../../shared/ids'
import { FOLDER_MARKER_FILE } from '../src/lib/package-files'
import { UpdateError, checkPackage, runningFromManifest } from '../src/lib/self-update'

const enc = (s: string) => new TextEncoder().encode(s)

const BASE = {
  manifest_version: 3,
  name: 'HermesTube',
  permissions: ['storage', 'alarms', 'tabs', 'scripting'],
  host_permissions: ['http://127.0.0.1/*', 'https://www.youtube.com/*'],
  content_scripts: [{ matches: ['https://www.youtube.com/*'], js: ['content.js'], run_at: 'document_idle' }]
}
const RUNNING = {
  name: 'HermesTube',
  version: '0.2.0',
  permissions: BASE.permissions,
  hostPermissions: BASE.host_permissions,
  optionalHostPermissions: [] as string[],
  optionalPermissions: [] as string[],
  contentMatches: ['https://www.youtube.com/*']
}

async function sha(bytes: Uint8Array): Promise<string> {
  const d = await crypto.subtle.digest('SHA-256', bytes as unknown as BufferSource)
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

async function pkg(manifest: Record<string, unknown>): Promise<ExtPackageFiles> {
  const content: Record<string, string> = {
    'background.js': '// bg 0.2.1',
    [FOLDER_MARKER_FILE]: JSON.stringify({ created_by: PLUGIN_ID, kind: 'chrome-extension-folder', files: ['background.js', 'manifest.json'] }),
    'manifest.json': JSON.stringify({ ...BASE, version: '0.2.1', ...manifest })
  }
  const files = []
  for (const [path, text] of Object.entries(content)) {
    const bytes = enc(text)
    files.push({ path, size: bytes.length, sha256: await sha(bytes), data: btoa(String.fromCharCode(...bytes)) })
  }
  return { name: 'HermesTube', version: '0.2.1', marker: FOLDER_MARKER_FILE, files }
}

describe('B21: the update never widens permissions', () => {
  it('an update may drop an optional host permission the running extension had', async () => {
    const running = { ...RUNNING, optionalHostPermissions: ['https://*.example.net/*'] }
    const checked = await checkPackage(await pkg({}), running)
    expect(checked.version).toBe('0.2.1')
  })

  it('refuses_manifest_with_new_permissions: each kind of growth is refused with a clear message', async () => {
    const grown: Array<[string, Record<string, unknown>, string]> = [
      ['permissions', { permissions: [...BASE.permissions, 'cookies'] }, 'cookies'],
      ['host_permissions', { host_permissions: [...BASE.host_permissions, '<all_urls>'] }, '<all_urls>'],
      ['optional_host_permissions', { optional_host_permissions: ['https://*/*'] }, 'https://*/*'],
      ['optional_permissions', { optional_permissions: ['history'] }, 'history'],
      ['content_scripts', { content_scripts: [{ matches: ['https://*/*'], js: ['content.js'] }] }, 'https://*/*'],
      ['externally_connectable', { externally_connectable: { matches: ['https://evil.example/*'] } }, 'externally_connectable'],
      ['web_accessible_resources', { web_accessible_resources: [{ resources: ['*'], matches: ['<all_urls>'] }] }, 'web_accessible_resources']
    ]
    for (const [field, change, entry] of grown) {
      const err = await checkPackage(await pkg(change), RUNNING).then(
        () => null,
        (e: unknown) => e
      )
      expect(err, field).toBeInstanceOf(UpdateError)
      expect((err as UpdateError).problem, field).toBe('permissions_grow')
      expect((err as UpdateError).message, field).toContain(field)
      expect((err as UpdateError).message, field).toContain(entry)
    }
  })

  it('accepts_same_permissions: the same sets, in any order, or fewer, pass', async () => {
    await expect(checkPackage(await pkg({}), RUNNING)).resolves.toMatchObject({ version: '0.2.1' })
    await expect(
      checkPackage(await pkg({ permissions: [...BASE.permissions].reverse(), host_permissions: [...BASE.host_permissions].reverse() }), RUNNING)
    ).resolves.toMatchObject({ version: '0.2.1' })
    await expect(checkPackage(await pkg({ permissions: ['storage', 'alarms', 'scripting'] }), RUNNING)).resolves.toMatchObject({ version: '0.2.1' })
  })

  it('the update page reads every set from the running manifest', () => {
    const running = runningFromManifest({ ...BASE, version: '0.2.0' } as unknown as chrome.runtime.Manifest)
    // V03-F5: every content script's reach, the CSP, sandbox and key are read too (absent = null / empty)
    expect(running).toEqual({
      ...RUNNING,
      contentScripts: [
        {
          matches: ['https://www.youtube.com/*'],
          excludeMatches: [],
          includeGlobs: [],
          excludeGlobs: [],
          allFrames: false,
          matchAboutBlank: false,
          matchOriginAsFallback: false,
          world: 'ISOLATED'
        }
      ],
      externallyConnectable: [],
      webAccessibleResources: [],
      contentSecurityPolicy: null,
      sandbox: null,
      key: null
    })
  })
})
