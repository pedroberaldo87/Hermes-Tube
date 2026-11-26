#!/usr/bin/env node
// The extension's build stamp: one value that says which built files a browser runs.
//
//   node extension/build-stamp.mjs [--dir <built folder>]
//
// Runs last in `npm run build:ext`, after every bundle is built. Folder: --dir > env EXT_DIST_DIR >
// <tmp>/tube-ext-dist (the same default as extension/vite.config.ts).
//
// The stamp is the SHA-256 of the built folder: for every file, sorted by its relative path, the line
// `<path>\0<sha256 of the file>\n`, with the stamp's place in background.js holding the placeholder
// (`tube-ext-build:` + 64 zeros). It is written over that placeholder as `tube-ext-build:<sha256>`, so the service
// worker reports which files it was loaded from (lib/build-stamp.ts). The plugin reads the same mark from the copy it
// ships (plugin/core/extension_setup.py `bundled_build`).
//
// A folder that is already stamped is stamped again (its mark goes back to the placeholder before hashing), so the
// same files always give the same stamp. Fails when background.js carries no placeholder or mark, or when any other
// file carries one: a page of the extension is loaded fresh from the folder and must never report a stamp of its own.
import { createHash } from 'node:crypto'
import { readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

const BUILD_PREFIX = 'tube-ext-build:'
const BUILD_PLACEHOLDER = `${BUILD_PREFIX}${'0'.repeat(64)}`
const STAMPED_FILE = 'background.js'
const MARK = /tube-ext-build:[0-9a-f]{64}/g

function argOf(name) {
  const args = process.argv.slice(2)
  const i = args.indexOf(name)
  if (i >= 0 && args[i + 1]) return args[i + 1]
  const eq = args.find((a) => a.startsWith(`${name}=`))
  return eq ? eq.slice(name.length + 1) : undefined
}

/** Every regular file under `root`, as relative POSIX paths, sorted. Finder litter (`.DS_Store`, AppleDouble
 * `._*`) is skipped: it appears when someone opens the folder in the Finder and must never enter the stamp. */
function listFiles(root, rel = '') {
  const out = []
  for (const entry of readdirSync(join(root, rel), { withFileTypes: true })) {
    if (entry.name === '.DS_Store' || entry.name.startsWith('._')) continue
    const path = rel ? `${rel}/${entry.name}` : entry.name
    if (entry.isDirectory()) out.push(...listFiles(root, path))
    else if (entry.isFile()) out.push(path)
  }
  return out.sort((a, b) => (a < b ? -1 : a > b ? 1 : 0))
}

/** Stamps the built folder `dir`; returns the stamp (64 hex). */
function stampFolder(dir) {
  const files = listFiles(dir)
  if (!files.includes(STAMPED_FILE)) throw new Error(`${dir} has no ${STAMPED_FILE}`)
  const digest = createHash('sha256')
  let worker = null
  for (const rel of files) {
    let data = readFileSync(join(dir, rel))
    if (rel === STAMPED_FILE) {
      const text = data.toString('utf8').replace(MARK, BUILD_PLACEHOLDER)
      if (!text.includes(BUILD_PLACEHOLDER)) throw new Error(`${rel} has no build stamp place (${BUILD_PLACEHOLDER})`)
      worker = text
      data = Buffer.from(text, 'utf8')
    } else if (data.includes(BUILD_PREFIX)) {
      throw new Error(`${rel} carries a build stamp: only ${STAMPED_FILE} may`)
    }
    digest.update(`${rel}\0${createHash('sha256').update(data).digest('hex')}\n`)
  }
  const stamp = digest.digest('hex')
  writeFileSync(join(dir, STAMPED_FILE), worker.split(BUILD_PLACEHOLDER).join(`${BUILD_PREFIX}${stamp}`))
  return stamp
}

const dir = resolve(argOf('--dir') || process.env.EXT_DIST_DIR || join(tmpdir(), 'tube-ext-dist'))
try {
  const stamp = stampFolder(dir)
  console.log(`OK build:ext stamp ${stamp.slice(0, 12)} (${dir})`)
} catch (e) {
  console.error(`FAIL build:ext stamp: ${e instanceof Error ? e.message : String(e)}`)
  process.exit(1)
}
