// Plan B6 (Desktop part): no unreachable placeholder screen ships. The Extras page and the create-tab and list-import
// dialogs were "Coming soon" stubs that nothing opened (EXTRAS_PAGE_READY is false; no openDialog('create-tab') or
// openDialog('list-import') caller); they leave the registry and the tree, their empty text namespaces go with them,
// and the ⌘K keywords stop naming features that are not there (HackerTube, HN, lists).
import { describe, expect, it } from 'vitest'
import { DIALOG_IDS } from '../../shared/ids'
import enChrome from '../locales/en/chrome.json'
import ptChrome from '../locales/pt-BR/chrome.json'
import type { UnbuiltDialogId } from '../lib/dialogs'
import { NAMESPACES, NAMESPACE_OWNERS } from '../lib/i18n'
import { DIALOGS } from '../main'
import { listRepoFiles, readRepoFile, repoFileExists } from './repo.mjs'

const SOURCES = listRepoFiles('desktop-src', ['.ts', '.tsx']).filter((f) => !f.startsWith('desktop-src/test/') && !/\.test\.tsx?$/.test(f))

describe('no stub screens (B6)', () => {
  it('the dialog registry has no create-tab or list-import stub; every other dialog id is registered', () => {
    const unbuilt: UnbuiltDialogId[] = ['create-tab', 'list-import']
    expect(Object.keys(DIALOGS)).not.toContain('create-tab')
    expect(Object.keys(DIALOGS)).not.toContain('list-import')
    expect(Object.keys(DIALOGS).sort()).toEqual(Object.values(DIALOG_IDS).filter((id) => !(unbuilt as string[]).includes(id)).sort())
  })

  it('the stub files and every reference to them are gone', () => {
    expect(repoFileExists('desktop-src/pages/extras/index.tsx')).toBe(false)
    expect(repoFileExists('desktop-src/pages/manage/create-tab/index.tsx')).toBe(false)
    expect(repoFileExists('desktop-src/dialogs/list-import/index.tsx')).toBe(false)
    const refs = SOURCES.filter((f) =>
      /\b(?:ExtrasPage|CreateTabDialog|ListImportDialog)\b|from '[^']*(?:pages\/extras|manage\/create-tab|dialogs\/list-import)'/.test(readRepoFile(f))
    )
    expect(refs).toEqual([])
  })

  it('no text namespace is owned by a deleted area', () => {
    expect(NAMESPACES).not.toContain('extras')
    expect(NAMESPACES).not.toContain('list-import')
    const gone = Object.entries(NAMESPACE_OWNERS).filter(([, owner]) => /^(?:pages\/extras|dialogs\/list-import)$/.test(owner))
    expect(gone).toEqual([])
    for (const ns of ['extras', 'list-import']) {
      expect(repoFileExists(`desktop-src/locales/en/${ns}.json`)).toBe(false)
      expect(repoFileExists(`desktop-src/locales/pt-BR/${ns}.json`)).toBe(false)
    }
  })

  it('⌘K keywords do not name the unbuilt extras (hackertube, hn, lists)', () => {
    for (const bundle of [enChrome, ptChrome]) {
      const words = Object.values(bundle.palette as Record<string, { keywords: string }>).flatMap((c) => c.keywords.split(/\s+/))
      expect(words.filter((w) => /^(hackertube|hn|lists|listas)$/i.test(w))).toEqual([])
    }
  })
})

// V03-F11: the B6 residue. No gated-off Extras page code (EXTRAS_PAGE_READY and its branches, the 'extras' section),
// no text left for what it gated, and no contract-example skeleton (with the stub Extras flags) in the extension
// source: the examples are test fixtures. The shared contract ids stay (shared/ids.ts is additions only, main.tsx);
// the ones with no screen are listed once, in UnbuiltDialogId and below.
describe('no B6 residue (V03-F11)', () => {
  it('no EXTRAS_PAGE_READY gate and no extras section', () => {
    expect(SOURCES.filter((f) => /\bEXTRAS_PAGE_READY\b/.test(readRepoFile(f)))).toEqual([])
    expect(SOURCES.filter((f) => /['"]extras['"]|\bopenExtras\b|DESKTOP_ROUTES\.extras/.test(readRepoFile(f)))).toEqual([])
  })

  it('no text for the gated Extras entry points', () => {
    for (const lang of ['en', 'pt-BR']) {
      for (const ns of ['common', 'chrome', 'home']) {
        const raw = readRepoFile(`desktop-src/locales/${lang}/${ns}.json`)
        expect([lang, ns, raw.match(/"(?:open-)?extras"\s*:/g)]).toEqual([lang, ns, null])
      }
    }
  })

  it('the extension source has no contract-example skeleton nor stub Extras flags', () => {
    expect(repoFileExists('extension/src/lib/stubs.ts')).toBe(false)
    const ext = listRepoFiles('extension/src', ['.ts', '.tsx'])
    expect(ext.filter((f) => /extras_hn_|_EXAMPLE\b|\blib\/stubs\b|from '\.\/stubs'/.test(readRepoFile(f)))).toEqual([])
  })
})
