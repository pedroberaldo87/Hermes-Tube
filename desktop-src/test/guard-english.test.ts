// Plan B26/C16 (V03-F9): desktop-src speaks English outside locales/pt-BR, the preview demo included (it mirrors
// the English demo catalog: Technology, Science, Cooking, Music, News, Games; All new, Favorites). Literals are read
// with the TypeScript parser (english-sources.mjs), so comments and identifiers do not count and quotes, templates and
// JSX text all do.
import { describe, expect, it } from 'vitest'
import { channelNames, scanRepo, scanSnippet } from './english-sources.mjs'

describe('English sources (B26, C16)', () => {
  it('no Portuguese literal in desktop-src (preview scenarios included)', () => {
    expect(scanRepo()).toEqual([])
  })

  it('sees the shapes it must: quotes, templates, JSX text; not comments or identifiers', () => {
    const hits = (code: string) => scanSnippet('fixture.tsx', code)
    expect(hits("const a = 'Tecnologia'")).toHaveLength(1)
    expect(hits('const a = "Tudo novo"')).toHaveLength(1)
    expect(hits('const a = `Sem vídeo novo há ${n} dias`')).toHaveLength(1)
    expect(hits('const a = <p>Nenhum vídeo assistido</p>')).toHaveLength(1)
    expect(hits("const a = { title: 'Panel · search \"ciência\"' }")).toHaveLength(1)
    expect(hits("const a = 'Agentes de IA'")).toHaveLength(1)
    expect(hits("const a = 'Hardware de PC e reviews'")).toHaveLength(1)
    expect(hits("const a = 'https://www.youtube.com/channel/'")).toEqual([])
    expect(hits('// Tecnologia, Ciência\nconst favoritos = 1')).toEqual([])
    expect(hits("const a = 'Technology'; const b = <p>No new video</p>")).toEqual([])
  })

  it('a real channel title is data, not copy', () => {
    const names = channelNames()
    expect(names.has('Ciência Todo Dia')).toBe(true)
    expect(scanSnippet('fixture.ts', "const t = 'Ciência Todo Dia'", names)).toEqual([])
  })
})
