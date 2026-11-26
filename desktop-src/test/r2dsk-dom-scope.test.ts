// Unit R2DSK: the DOM-scope rule on the files this unit owns (the repo-wide guard is R2DOM's
// guard-dom-scope.test.ts). No `document`/`window` listener and no bare timer: listeners and timers go through the
// plugin's scoped `ctx` (`ctx.addEventListener`, `ctx.setTimeout`, `ctx.setInterval`, cleared on unload/reload/disable)
// or are element handlers. And nothing reloads the whole window (plan B18).
import { describe, expect, it } from 'vitest'
import { listRepoFiles, readRepoFile } from './repo.mjs'

const OWNED = [/^desktop-src\/pages\/cleanup\//, /^desktop-src\/dialogs\/theme\//, /^desktop-src\/lib\/build\.ts$/, /^desktop-src\/components\/ext-update\.tsx$/]

const RULES: Array<[string, RegExp]> = [
  ['document/window listener', /\b(?:document|window|globalThis)\s*\.\s*(?:add|remove)EventListener\s*\(/],
  ['bare timer', /(?<![.\w])(?:setTimeout|setInterval|clearTimeout|clearInterval|requestAnimationFrame)\s*\(/],
  ['window reload', /\blocation\s*\.\s*reload\s*\(/]
]

function code(text: string): string {
  // comments say what the rule forbids; only code counts
  return text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`])\/\/.*$/gm, '$1')
}

describe('R2DSK owned files follow the DOM-scope rule', () => {
  const files = (listRepoFiles('desktop-src') as string[]).filter((f) => /\.(ts|tsx)$/.test(f) && !/\.test\./.test(f) && OWNED.some((re) => re.test(f)))

  it('finds the owned files', () => {
    expect(files.length).toBeGreaterThanOrEqual(10)
  })

  it('no document/window listener, no bare timer, no window reload', () => {
    const found: string[] = []
    for (const f of files) {
      const lines = code(readRepoFile(f) as string).split('\n')
      lines.forEach((line, i) => {
        for (const [name, re] of RULES) if (re.test(line)) found.push(`${f}:${i + 1} ${name}: ${line.trim()}`)
      })
    }
    expect(found).toEqual([])
  })
})
