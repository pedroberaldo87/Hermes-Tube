// Backup of the library, from the page itself (no backend change, only the public SDK surface):
//   export   GET /export (longer wait) → a JSON file built in the page and downloaded with Blob + <a download>
//            (the browser's / the Desktop's own download flow; works with a gateway on another computer too)
//   import   <input type="file"> → size checked BEFORE reading → JSON read here → POST /import {data} (longer wait)
// `POST /import` merges with dedup and never creates a queue item; the file's content goes in the body (a path would
// only work when the gateway runs on this computer).
import type { DataReport } from '../../../shared/api-types'
import { PLUGIN_ID } from '../../../shared/ids'
import { restCallTimed } from '../../lib/rest'

/**
 * Newest backup format this plugin reads (`SCHEMA_VERSION` of the plugin's core types; a test keeps both equal). A
 * file from a newer HermesTube is refused here, before anything is sent: the backend would refuse it anyway.
 */
export const BACKUP_SCHEMA_VERSION = 5

/** What a backup carries: at least one of these (the flat layout the plugin writes, or the older nested `tables`). */
const SECTIONS = ['channels', 'folders', 'tags', 'tabs', 'themes', 'video_state'] as const

/** Largest file read (the same limit the backend applies to a file it opens itself). */
export const MAX_IMPORT_BYTES = 50 * 1024 * 1024

/** Wait for an export or an import (the Desktop's default is 30 s; a large library takes longer). */
export const BACKUP_TIMEOUT_MS = 120_000

/** How long the downloaded file's object URL lives (the download has started long before). */
const REVOKE_AFTER_MS = 60_000

/** `hermestube-backup-YYYY-MM-DD.json` (local day). */
export function backupFileName(date: Date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0')
  return `hermestube-backup-${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}.json`
}

/** Exports and downloads; returns the file name. Throws `TubeApiError` when the read fails. */
export async function exportBackup(now: Date = new Date()): Promise<string> {
  const data = await restCallTimed('GET /export', BACKUP_TIMEOUT_MS)
  const name = backupFileName(now)
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  // a detached link of our own: nothing is added to (or read from) the app's document
  const link = document.createElement('a')
  link.href = url
  link.download = name
  link.rel = 'noopener'
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), REVOKE_AFTER_MS)
  return name
}

export interface BackupCounts {
  channels: number
  folders: number
  tags: number
  tabs: number
}

export interface BackupFile {
  name: string
  size: number
  data: Record<string, unknown>
  counts: BackupCounts
}

export type BackupProblem = 'too_big' | 'unreadable' | 'not_backup' | 'newer'

export type BackupRead = { ok: true; backup: BackupFile } | { ok: false; error: BackupProblem }

function fileText(file: File): Promise<string> {
  if (typeof file.text === 'function') return file.text()
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result ?? ''))
    reader.onerror = () => reject(reader.error)
    reader.readAsText(file)
  })
}

const countOf = (value: unknown) => (Array.isArray(value) ? value.length : 0)

/**
 * Reads a chosen file: refuses a file too big before reading it; then a JSON object with an integer `schema_version`
 * from 1 up to the one this plugin reads (`newer` above it), no other app's name in `app`, and some library in it.
 */
export async function readBackup(file: File): Promise<BackupRead> {
  if (file.size > MAX_IMPORT_BYTES) return { ok: false, error: 'too_big' }
  let parsed: unknown
  try {
    parsed = JSON.parse(await fileText(file))
  } catch {
    return { ok: false, error: 'unreadable' }
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return { ok: false, error: 'not_backup' }
  const data = parsed as Record<string, unknown>
  const version = data.schema_version
  if (typeof version !== 'number' || !Number.isInteger(version) || version < 1) return { ok: false, error: 'not_backup' }
  if (typeof data.app === 'string' && data.app !== PLUGIN_ID) return { ok: false, error: 'not_backup' }
  const tables = data.tables && typeof data.tables === 'object' && !Array.isArray(data.tables) ? (data.tables as Record<string, unknown>) : data
  if (!SECTIONS.some((k) => Array.isArray(tables[k]))) return { ok: false, error: 'not_backup' }
  if (version > BACKUP_SCHEMA_VERSION) return { ok: false, error: 'newer' }
  return {
    ok: true,
    backup: {
      name: file.name,
      size: file.size,
      data,
      counts: { channels: countOf(tables.channels), folders: countOf(tables.folders), tags: countOf(tables.tags), tabs: countOf(tables.tabs) }
    }
  }
}

/** Sends the file's content (`{data}`) with the longer wait. */
export function importBackup(data: Record<string, unknown>): Promise<DataReport> {
  return restCallTimed('POST /import', BACKUP_TIMEOUT_MS, { body: { data } })
}

/** File size for people (KB / MB, one decimal at most). */
export function formatBytes(bytes: number, locale: string): string {
  const fmt = (n: number) => new Intl.NumberFormat(locale, { maximumFractionDigits: 1 }).format(n)
  if (bytes < 1024) return `${fmt(bytes)} B`
  if (bytes < 1024 * 1024) return `${fmt(bytes / 1024)} KB`
  return `${fmt(bytes / (1024 * 1024))} MB`
}
