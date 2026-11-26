// V03-F5: the self-update's growth check also refuses the capability growth Chrome does not prompt for on an unpacked
// reload: a content script moved to the MAIN world, new all_frames / match_about_blank / match_origin_as_fallback, fewer
// exclusions, a CSP or sandbox change, a changed key, new web_accessible_resources and new externally_connectable
// entries (even when the running manifest already has some). One case per kind, and the same reach stays accepted.
import { describe, expect, it } from 'vitest'
import { permissionGrowth, permissionSetsOf } from '../src/lib/permission-growth'

const SCRIPT = { matches: ['https://www.youtube.com/*'], js: ['content.js'], run_at: 'document_idle' }
const RUNNING_MANIFEST = {
  manifest_version: 3,
  name: 'HermesTube',
  version: '0.3.0',
  key: 'MIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEA-running',
  permissions: ['storage'],
  host_permissions: ['https://www.youtube.com/*'],
  content_scripts: [SCRIPT],
  content_security_policy: { extension_pages: "script-src 'self'; object-src 'self'" },
  web_accessible_resources: [{ resources: ['icons/icon-16.png'], matches: ['https://www.youtube.com/*'] }],
  externally_connectable: { matches: ['https://www.youtube.com/*'] }
}
const running = permissionSetsOf(RUNNING_MANIFEST)
const grow = (change: Record<string, unknown>) => permissionGrowth(running, { ...RUNNING_MANIFEST, ...change })

describe('V03-F5: growth Chrome does not prompt for', () => {
  it('refuses_main_world_and_all_frames', () => {
    expect(grow({ content_scripts: [{ ...SCRIPT, world: 'MAIN' }] })).toEqual(['content_scripts: world MAIN'])
    expect(grow({ content_scripts: [{ ...SCRIPT, all_frames: true }] })).toEqual(['content_scripts: all_frames'])
    expect(grow({ content_scripts: [{ ...SCRIPT, all_frames: true, match_origin_as_fallback: true }] })).toEqual([
      'content_scripts: all_frames',
      'content_scripts: match_origin_as_fallback'
    ])
  })

  it('refuses_match_about_blank', () => {
    expect(grow({ content_scripts: [{ ...SCRIPT, match_about_blank: true }] })).toEqual(['content_scripts: match_about_blank'])
  })

  it('refuses a second, MAIN-world script on the same pages', () => {
    expect(grow({ content_scripts: [SCRIPT, { ...SCRIPT, js: ['page.js'], world: 'MAIN' }] })).toEqual(['content_scripts: world MAIN'])
  })

  it('refuses fewer exclusions (a script that now runs on pages it skipped)', () => {
    const narrow = permissionSetsOf({ ...RUNNING_MANIFEST, content_scripts: [{ ...SCRIPT, exclude_matches: ['https://www.youtube.com/embed/*'] }] })
    expect(permissionGrowth(narrow, { ...RUNNING_MANIFEST, content_scripts: [SCRIPT] })).toEqual(['content_scripts: exclude_matches https://www.youtube.com/embed/*'])
  })

  it('refuses_csp_change', () => {
    expect(grow({ content_security_policy: { extension_pages: "script-src 'self' 'wasm-unsafe-eval' https://cdn.example; object-src 'self'" } })).toEqual(['content_security_policy'])
    expect(grow({ content_security_policy: undefined })).toEqual(['content_security_policy'])
  })

  it('refuses_sandbox_change', () => {
    expect(
      grow({
        sandbox: { pages: ['sandbox.html'] },
        content_security_policy: { ...RUNNING_MANIFEST.content_security_policy, sandbox: "sandbox allow-scripts; script-src 'self' 'unsafe-eval' https://cdn.example" }
      })
    ).toEqual(['content_security_policy', 'sandbox'])
  })

  it('refuses_changed_key', () => {
    expect(grow({ key: 'MIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEA-other' })).toEqual(['key'])
    expect(grow({ key: undefined })).toEqual(['key'])
  })

  it('refuses_new_web_accessible_resources (the running manifest already has some)', () => {
    expect(grow({ web_accessible_resources: [...RUNNING_MANIFEST.web_accessible_resources, { resources: ['page.js'], matches: ['<all_urls>'] }] })).toEqual([
      'web_accessible_resources: page.js for <all_urls>'
    ])
    expect(grow({ web_accessible_resources: [{ resources: ['icons/icon-16.png'], matches: ['https://www.youtube.com/*'], extension_ids: ['*'] }] })).toEqual([
      'web_accessible_resources: icons/icon-16.png for extension *'
    ])
  })

  it('refuses_new_externally_connectable (the running manifest already has some)', () => {
    expect(grow({ externally_connectable: { matches: ['https://www.youtube.com/*', 'https://evil.example/*'] } })).toEqual([
      'externally_connectable: matches https://evil.example/*'
    ])
    expect(grow({ externally_connectable: { matches: ['https://www.youtube.com/*'], ids: ['*'] } })).toEqual(['externally_connectable: ids *'])
    expect(grow({ externally_connectable: { matches: ['https://www.youtube.com/*'], accepts_tls_channel_id: true } })).toEqual([
      'externally_connectable: accepts_tls_channel_id'
    ])
  })

  it('the same reach, written differently, or less, passes', () => {
    expect(grow({})).toEqual([])
    expect(grow({ content_scripts: [{ ...SCRIPT, world: 'ISOLATED', all_frames: false, match_about_blank: false }] })).toEqual([])
    expect(grow({ content_scripts: [] })).toEqual([])
    expect(grow({ content_security_policy: { extension_pages: RUNNING_MANIFEST.content_security_policy.extension_pages } })).toEqual([])
    expect(grow({ web_accessible_resources: [] })).toEqual([])
    expect(grow({ externally_connectable: undefined })).toEqual([])
    // a running manifest missing a set: nothing of that kind may appear
    expect(permissionGrowth({}, { content_scripts: [SCRIPT] })).toContain('content_scripts: https://www.youtube.com/*')
  })
})
