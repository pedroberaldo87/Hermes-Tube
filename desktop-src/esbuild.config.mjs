#!/usr/bin/env node
// Desktop build: desktop-src/main.tsx → <out>/plugin.js, a single readable ESM whose
// only imports are the three specifiers the Hermes Desktop resolves at runtime.
//
//   node desktop-src/esbuild.config.mjs [--outdir <dir>] [--locales-out <dir>]
//   node desktop-src/esbuild.config.mjs --locales-only --locales-out plugin/locales
//
// Output: --outdir > env DESKTOP_OUT > <tmp>/tube-desktop-build. Never writes to plugin/desktop/
// by default (the artifact only lands there through an explicit --outdir).
// --locales-out <dir>: also copies the interface texts (desktop-src/locales/<locale>/<ns>.json) byte for byte to
// <dir>/<locale>/<ns>.json — the plugin serves them through `GET /texts`; plugin.js does not carry them. The committed
// copy is plugin/locales (regenerate with the --locales-only line above; scripts/check compares it).
// Without desktop-src/main.tsx → SKIP warning and exit code 0. Fails if plugin.js exceeds 1 MB or if
// an import outside the allowed list is left over (e.g. bundled React or an unresolved package).
// Build identity (desktop-src/lib/build.ts): the bundle carries `tube-build:<sha256>`, the SHA-256 of the bundle as
// built with a placeholder in its place, and the plugin version of plugin/plugin.yaml. The plugin reads the same
// mark from the plugin.js on disk (plugin/adapters/desktop_build.py) and the screen compares the two.
import { createHash } from 'node:crypto'
import { build } from 'esbuild'
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { rawCssPlugin } from './styles/esbuild-raw-css.mjs'

export const EXTERNALS = ['@hermes/plugin-sdk', 'react', 'react/jsx-runtime']
export const MAX_BYTES = 1024 * 1024
export const BUILD_PREFIX = 'tube-build:'
export const BUILD_PLACEHOLDER = `${BUILD_PREFIX}${'0'.repeat(64)}`

const here = dirname(fileURLToPath(import.meta.url))
const root = resolve(here, '..')
const entry = join(here, 'main.tsx')
const localesSrc = join(here, 'locales')

function argOf(name) {
  const args = process.argv.slice(2)
  const i = args.indexOf(name)
  if (i >= 0 && args[i + 1]) return args[i + 1]
  const eq = args.find((a) => a.startsWith(`${name}=`))
  return eq ? eq.slice(name.length + 1) : undefined
}

/** Copies every `<locale>/<ns>.json` of desktop-src/locales to `dest`, replacing each locale folder there. */
function copyLocales(dest) {
  let files = 0
  for (const loc of readdirSync(localesSrc, { withFileTypes: true })) {
    if (!loc.isDirectory()) continue
    const to = join(dest, loc.name)
    rmSync(to, { recursive: true, force: true })
    mkdirSync(to, { recursive: true })
    for (const f of readdirSync(join(localesSrc, loc.name), { withFileTypes: true })) {
      if (!f.isFile() || !f.name.endsWith('.json')) continue
      copyFileSync(join(localesSrc, loc.name, f.name), join(to, f.name))
      files++
    }
  }
  console.log(`OK build:desktop texts → ${dest} (${files} files)`)
}

const localesOut = argOf('--locales-out')
if (process.argv.includes('--locales-only')) {
  if (!localesOut) {
    console.error('FAIL build:desktop: --locales-only needs --locales-out <dir>')
    process.exit(1)
  }
  copyLocales(resolve(localesOut))
  process.exit(0)
}

if (!existsSync(entry)) {
  console.log('SKIP build:desktop (desktop-src/main.tsx missing)')
  process.exit(0)
}

const outdir = resolve(argOf('--outdir') || process.env.DESKTOP_OUT || join(tmpdir(), 'tube-desktop-build'))
const outfile = join(outdir, 'plugin.js')
mkdirSync(outdir, { recursive: true })

const { version } = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'))
// the version the plugin answers in `desktop_build` (plugin.yaml), so the screen compares like with like
const pluginVersion = (/^version:\s*["']?([^"'\s]+)/m.exec(readFileSync(join(root, 'plugin', 'plugin.yaml'), 'utf8')) ?? [])[1] ?? ''

const result = await build({
  absWorkingDir: root,
  entryPoints: [entry],
  outfile,
  bundle: true,
  format: 'esm',
  platform: 'browser',
  target: 'es2022',
  jsx: 'automatic',
  jsxImportSource: 'react',
  // no `/* @__PURE__ */` before every JSX call (about 2,000 of them, 30+ KB of the 1 MB budget); they only let an
  // unused element be dropped, and the screens build no element they do not render. The output stays readable.
  jsxSideEffects: true,
  minify: false,
  sourcemap: false,
  legalComments: 'inline',
  charset: 'utf8',
  external: EXTERNALS,
  alias: { '@shared': join(root, 'shared') },
  loader: { '.json': 'json', '.svg': 'text', '.css': 'text' },
  // plugin stylesheets (`*.css?raw`) are inlined as readable text, line by line
  plugins: [rawCssPlugin()],
  define: {
    'process.env.NODE_ENV': '"production"',
    __TUBE_BUILD__: JSON.stringify(BUILD_PLACEHOLDER),
    __TUBE_BUILD_VERSION__: JSON.stringify(pluginVersion)
  },
  banner: { js: `// HermesTube v${version}. Built from desktop-src/ by desktop-src/esbuild.config.mjs. Do not edit by hand.` },
  metafile: true,
  logLevel: 'warning'
})

// imports left in the bundle: only the three externals are accepted
const leftovers = new Set()
for (const out of Object.values(result.metafile.outputs)) {
  for (const imp of out.imports || []) {
    if (imp.external && !EXTERNALS.includes(imp.path)) leftovers.add(imp.path)
  }
}
// bundled React/ReactDOM breaks the app (two copies of React): only through the external import
const embedded = Object.keys(result.metafile.inputs).filter((p) =>
  /(^|\/)node_modules\/(react|react-dom|scheduler)\//.test(p)
)
if (embedded.length) {
  console.error(`FAIL build:desktop: embedded React in the bundle: ${embedded.slice(0, 5).join(', ')}`)
  process.exit(1)
}
if (leftovers.size) {
  console.error(`FAIL build:desktop: imports outside the list ${JSON.stringify(EXTERNALS)}: ${[...leftovers].join(', ')}`)
  process.exit(1)
}

// the build identity: the hash of the bundle as built (placeholder in place), written over the placeholder
const built = readFileSync(outfile, 'utf8')
if (!built.includes(BUILD_PLACEHOLDER)) {
  console.error(`FAIL build:desktop: ${outfile} has no build identity (${BUILD_PLACEHOLDER})`)
  process.exit(1)
}
const buildHash = createHash('sha256').update(built, 'utf8').digest('hex')
writeFileSync(outfile, built.split(BUILD_PLACEHOLDER).join(`${BUILD_PREFIX}${buildHash}`))

const size = statSync(outfile).size
if (size > MAX_BYTES) {
  console.error(`FAIL build:desktop: ${outfile} has ${size} bytes (> ${MAX_BYTES})`)
  process.exit(1)
}
console.log(`OK build:desktop ${outfile} (${(size / 1024).toFixed(1)} KiB, build ${buildHash.slice(0, 12)})`)
if (localesOut) copyLocales(resolve(localesOut))
