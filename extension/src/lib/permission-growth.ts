// What a new manifest would let the extension reach beyond the running one (plan B21, V03-F5). The self-update writes
// the folder and reloads; Chrome shows no prompt for an unpacked extension that widens its own reach, so the update
// itself refuses any growth:
//  - the sets `permissions`, `optional_permissions`, `host_permissions`, `optional_host_permissions` and the content
//    scripts' `matches`: a new entry is growth;
//  - each content script as a whole: it must fit inside one running script, with the same `world` (`MAIN` only where a
//    running one already is), no new `all_frames`, `match_about_blank` or `match_origin_as_fallback`, no fewer
//    `exclude_matches`/`exclude_globs`, and the same `include_globs`;
//  - `web_accessible_resources`: a new (resource, page) or (resource, extension id) pair; `externally_connectable`: a
//    new match, a new id, `accepts_tls_channel_id` turned on. Both count even when the running manifest has some;
//  - `content_security_policy`, `sandbox` and `key`: any change at all (added, removed or edited).
// Fewer or equal entries pass. A set missing from the running manifest counts as empty: nothing of it may appear.

/** One content script's reach (what it may run on, and where), without its files. */
export interface ScriptReach {
  matches: readonly string[]
  excludeMatches: readonly string[]
  includeGlobs: readonly string[]
  excludeGlobs: readonly string[]
  allFrames: boolean
  matchAboutBlank: boolean
  matchOriginAsFallback: boolean
  world: string
}

/** The permission sets of the running manifest (`self-update` `Running`). Missing lists are empty. */
export interface PermissionSets {
  permissions?: readonly string[]
  optionalPermissions?: readonly string[]
  hostPermissions?: readonly string[]
  optionalHostPermissions?: readonly string[]
  contentMatches?: readonly string[]
  contentScripts?: readonly ScriptReach[]
  /** `matches <m>` · `ids <id>` · `accepts_tls_channel_id` */
  externallyConnectable?: readonly string[]
  /** `<resource> for <match>` · `<resource> for extension <id>` */
  webAccessibleResources?: readonly string[]
  /** canonical JSON of the field; `null` when absent */
  contentSecurityPolicy?: string | null
  sandbox?: string | null
  key?: string | null
}

const strings = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [])
const record = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {})

/** JSON with sorted keys (the same policy written in another order is the same policy); `null` when absent. */
function canonical(v: unknown): string | null {
  if (v === undefined || v === null) return null
  const sort = (x: unknown): unknown =>
    Array.isArray(x) ? x.map(sort) : x && typeof x === 'object' ? Object.fromEntries(Object.keys(x).sort().map((k) => [k, sort((x as Record<string, unknown>)[k])])) : x
  return JSON.stringify(sort(v))
}

function reachOf(s: unknown): ScriptReach {
  const r = record(s)
  return {
    matches: strings(r.matches),
    excludeMatches: strings(r.exclude_matches),
    includeGlobs: strings(r.include_globs),
    excludeGlobs: strings(r.exclude_globs),
    allFrames: r.all_frames === true,
    matchAboutBlank: r.match_about_blank === true,
    matchOriginAsFallback: r.match_origin_as_fallback === true,
    world: typeof r.world === 'string' ? r.world.toUpperCase() : 'ISOLATED'
  }
}

function connectableOf(v: unknown): string[] {
  if (v === undefined || v === null) return []
  const r = record(v)
  const out = [...strings(r.matches).map((m) => `matches ${m}`), ...strings(r.ids).map((id) => `ids ${id}`)]
  if (r.accepts_tls_channel_id === true) out.push('accepts_tls_channel_id')
  // present in a shape this check does not know: it counts as a reach of its own
  return out.length || Object.keys(r).length === 0 ? out : [`entry ${canonical(v)}`]
}

function resourcesOf(v: unknown): string[] {
  const out = new Set<string>()
  for (const e of Array.isArray(v) ? v : []) {
    const r = record(e)
    for (const res of strings(r.resources)) {
      for (const m of strings(r.matches)) out.add(`${res} for ${m}`)
      for (const id of strings(r.extension_ids)) out.add(`${res} for extension ${id}`)
    }
  }
  return [...out]
}

/** The sets of a parsed `manifest.json` (or `chrome.runtime.getManifest()`). */
export function permissionSetsOf(manifest: Record<string, unknown> | null | undefined): Required<PermissionSets> {
  const m = manifest ?? {}
  const scripts = (Array.isArray(m.content_scripts) ? m.content_scripts : []).map(reachOf)
  return {
    permissions: strings(m.permissions),
    optionalPermissions: strings(m.optional_permissions),
    hostPermissions: strings(m.host_permissions),
    optionalHostPermissions: strings(m.optional_host_permissions),
    contentMatches: [...new Set(scripts.flatMap((s) => s.matches))],
    contentScripts: scripts,
    externallyConnectable: connectableOf(m.externally_connectable),
    webAccessibleResources: resourcesOf(m.web_accessible_resources),
    contentSecurityPolicy: canonical(m.content_security_policy),
    sandbox: canonical(m.sandbox),
    key: typeof m.key === 'string' ? m.key : canonical(m.key)
  }
}

const SETS: ReadonlyArray<[keyof PermissionSets, string]> = [
  ['permissions', 'permissions'],
  ['optionalPermissions', 'optional_permissions'],
  ['hostPermissions', 'host_permissions'],
  ['optionalHostPermissions', 'optional_host_permissions'],
  ['contentMatches', 'content_scripts'],
  ['externallyConnectable', 'externally_connectable'],
  ['webAccessibleResources', 'web_accessible_resources']
]

const sameSet = (a: readonly string[], b: readonly string[]) => a.every((x) => b.includes(x)) && b.every((x) => a.includes(x))

/** What script *s* may do that the running script *r* may not (empty = it fits). New matches are the set check's. */
function scriptGrowth(s: ScriptReach, r: ScriptReach): string[] {
  const out: string[] = []
  if (s.world !== r.world) out.push(`world ${s.world}`)
  if (s.allFrames && !r.allFrames) out.push('all_frames')
  if (s.matchAboutBlank && !r.matchAboutBlank) out.push('match_about_blank')
  if (s.matchOriginAsFallback && !r.matchOriginAsFallback) out.push('match_origin_as_fallback')
  for (const x of r.excludeMatches) if (!s.excludeMatches.includes(x)) out.push(`exclude_matches ${x}`)
  for (const x of r.excludeGlobs) if (!s.excludeGlobs.includes(x)) out.push(`exclude_globs ${x}`)
  if (!sameSet(s.includeGlobs, r.includeGlobs)) out.push('include_globs')
  return out
}

function scriptsGrowth(running: readonly ScriptReach[], next: readonly ScriptReach[]): string[] {
  const out: string[] = []
  for (const s of next) {
    // compared with the running scripts on the same pages first; the one it fits best decides
    const near = running.filter((r) => s.matches.some((m) => r.matches.includes(m)))
    const pool = near.length ? near : running
    const best = pool.map((r) => scriptGrowth(s, r)).sort((a, b) => a.length - b.length)[0] ?? scriptGrowth(s, reachOf({}))
    for (const g of best) if (!out.includes(`content_scripts: ${g}`)) out.push(`content_scripts: ${g}`)
  }
  return out
}

/** `["permissions: cookies", "content_scripts: world MAIN", "key"]`; empty = no growth. */
export function permissionGrowth(running: PermissionSets, next: Record<string, unknown> | null | undefined): string[] {
  const n = permissionSetsOf(next)
  const out: string[] = []
  for (const [key, field] of SETS) {
    const have = new Set((running[key] as readonly string[] | undefined) ?? [])
    for (const entry of n[key] as string[]) if (!have.has(entry)) out.push(`${field}: ${entry}`)
  }
  out.push(...scriptsGrowth(running.contentScripts ?? [], n.contentScripts))
  if (n.contentSecurityPolicy !== (running.contentSecurityPolicy ?? null)) out.push('content_security_policy')
  if (n.sandbox !== (running.sandbox ?? null)) out.push('sandbox')
  if (n.key !== (running.key ?? null)) out.push('key')
  return out
}
