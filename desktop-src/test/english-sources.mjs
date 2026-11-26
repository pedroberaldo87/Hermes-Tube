// Plan B26/C16 for desktop-src: the code is in English; Portuguese lives only in locales/pt-BR. Every string literal,
// template piece and JSX text of the non-test sources (the preview scenarios included: their demo is English, like
// the English demo catalog) is parsed with the TypeScript compiler and checked against a list of Portuguese words and
// the letters ã/õ/ç. Real YouTube channel titles (plugin/data/demo_channels.json) are data, not copy, and pass.
import ts from 'typescript'
import { listRepoFiles, readRepoFile } from './repo.mjs'

/** test_guard_english.PT_WORDS (the Python side of B26) plus the words of the Portuguese demo and its descriptions. */
export const PT_WORDS = new Set(
  (
    'não nenhum nenhuma nada vídeo vídeos canal canais pasta pastas aba abas faxina triar triagem rotina rotinas ' +
    'instalar instalada instaladas cancelar remover removidas novos novo próximo extensão fila resumo ajuda assunto ' +
    'parar pular depois salvar agora você modelo horário entregar perfil inscrição inscrições buscas aprovado ' +
    'aprovados conectada desconectada sem para está já até mais outro outros uso erro descrição favorito favoritos ' +
    'tudo marcados parados ignorados manutenção cada quando só nunca dia mês arquivar visto confirmar varredura ' +
    'prévia tema exemplos sementes mensal ' +
    'tecnologia ciência culinária música notícias receitas física matemática cozinha sobre explicados explicada ' +
    'animações caseiras caseira pratos técnica história teoria ao vivo sessões bandas programação aulas artigos ' +
    'pesquisadores celulares jogos curtos minutos espaço biologia alimentos filmes séries também ' +
    // the terms of the topic-tab demo
    'agentes inteligência funcionam como semana fim entre laboratórios mercado contexto sólida ' +
    'xilogravura marfim'
  ).split(/\s+/)
)

const PT_LETTERS = /[ãõç]/i
/** Portuguese function words, counted only between spaces (`.com` in a URL is not one). */
const PT_STANDALONE = /(?:^|\s)(de|da|dos|das|com|uma)(?=\s|$)/gi
const WORD = /[\p{L}]+/gu

/** Real channel titles and handles of the demo data (proper names). */
export function channelNames() {
  const data = JSON.parse(readRepoFile('plugin/data/demo_channels.json'))
  return new Set(data.channels.flatMap((c) => [c.title, c.handle].filter((x) => typeof x === 'string')))
}

export function portugueseWords(text) {
  const words = (text.match(WORD) ?? []).map((w) => w.toLowerCase()).filter((w) => PT_WORDS.has(w) || PT_LETTERS.test(w))
  const standalone = [...text.matchAll(PT_STANDALONE)].map((m) => m[1].toLowerCase())
  return [...new Set([...words, ...standalone])]
}

/** Every literal text piece of `code` (no comments, no identifiers). */
export function literalsOf(fileName, code) {
  const kind = fileName.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS
  const sf = ts.createSourceFile(fileName, code, ts.ScriptTarget.Latest, true, kind)
  const out = []
  const visit = (n) => {
    if (ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n)) out.push([n, n.text])
    else if (ts.isTemplateHead(n) || ts.isTemplateMiddle(n) || ts.isTemplateTail(n)) out.push([n, n.text])
    else if (ts.isJsxText(n) && n.text.trim()) out.push([n, n.text])
    ts.forEachChild(n, visit)
  }
  visit(sf)
  return out.map(([n, text]) => ({ line: sf.getLineAndCharacterOfPosition(n.getStart(sf)).line + 1, text }))
}

/** `file:line [words] text` for every Portuguese literal; `names` are exempt when the literal is exactly one. */
export function scanSnippet(fileName, code, names = new Set()) {
  return literalsOf(fileName, code)
    .filter(({ text }) => !names.has(text))
    .map(({ line, text }) => ({ line, text, words: portugueseWords(text) }))
    .filter((h) => h.words.length)
    .map((h) => `${fileName}:${h.line} [${h.words.join(' ')}] ${h.text.slice(0, 80)}`)
}

export const SOURCES = () =>
  listRepoFiles('desktop-src', ['.ts', '.tsx']).filter(
    (f) => !f.startsWith('desktop-src/test/') && !f.startsWith('desktop-src/types/') && !/\.test\.tsx?$/.test(f)
  )

export function scanRepo() {
  const names = channelNames()
  return SOURCES().flatMap((f) => scanSnippet(f, readRepoFile(f), names))
}
