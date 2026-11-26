// Leftovers in the shipped bundle: locale strings that no screen reads are gone from both languages, and nothing in the
// source asks for them.
import { describe, expect, it } from 'vitest'
import enCommon from '../locales/en/common.json'
import ptCommon from '../locales/pt-BR/common.json'
import { listRepoFiles, readRepoFile } from './repo.mjs'

type Tree = { [k: string]: Tree | string }

function has(tree: Tree, key: string): boolean {
  let node: Tree | string | undefined = tree
  for (const part of key.split('.')) node = typeof node === 'object' ? node[part] : undefined
  return node !== undefined
}

const DEAD = ['video.why', 'kit.actions.open', 'kit.approval.cancel', 'kit.dialog.more_above', 'kit.dialog.more_below', 'kit.dialog']

describe('dead common strings', () => {
  it.each(DEAD)('%s is not in en nor pt-BR', (key) => {
    expect(has(enCommon as unknown as Tree, key)).toBe(false)
    expect(has(ptCommon as unknown as Tree, key)).toBe(false)
  })

  it('no source file reads them', () => {
    const files = listRepoFiles('desktop-src', ['.ts', '.tsx']).filter((f) => !f.startsWith('desktop-src/test/') && !f.startsWith('desktop-src/types/'))
    const bad: string[] = []
    for (const f of files) {
      const code = readRepoFile(f)
      for (const k of ['video.why.', 'kit.actions.open\'', 'kit.approval.cancel\'', 'kit.dialog.']) if (code.includes(k)) bad.push(`${f}: ${k}`)
    }
    expect(bad).toEqual([])
  })
})
