// Which build this screen is, and whether the code on disk is a newer one.
//
// Hermes Desktop runs its own copy of plugin.js (`<hermes home>/desktop-plugins/<id>/`), made by Hermes when the app
// opens. A plugin updated with the Desktop open (`hermes plugins update`) leaves that copy, and this screen, as they
// were, while Hermes already runs the new code. The screen tells it and offers a reload:
//  - the build embeds its identity: `__TUBE_BUILD__` = `tube-build:<sha256 of the bundle>` and `__TUBE_BUILD_VERSION__`
//    = the plugin version (both written by desktop-src/esbuild.config.mjs);
//  - `GET /status` says the build of the Desktop half on disk (`desktop_build`), read on every status answer
//    (`noteStatus`: the leader's poll and the texts' `/status` detour);
//  - a screen older than that (`isStaleBuild`) shows a notice (components/stale-screen.tsx) and never an error or the
//    "Restart Hermes" line (a restart does not renew the Desktop's copy);
//  - the notice never reloads the window (plan B18): that would reload every chat, terminal and pane of the app. The
//    plugin SDK at v0.23.1 has no plugin reload a plugin can call (`ctx.runAction` takes only view/nav ids), so the text
//    names the app's own "Reload desktop plugins" command and the button (`reloadScreen`) opens the command palette;
//  - a plugin reload that brought back the same screen (the copy is not one Hermes manages, e.g. put there by hand)
//    does not offer the notice again for that same pair of builds.
import { atom, useValue } from '@hermes/plugin-sdk'
import { maybePluginContext } from './ctx'
import { onShellReset } from './lifecycle'

export interface BuildId {
  version: string
  build: string
}

declare const __TUBE_BUILD__: string | undefined
declare const __TUBE_BUILD_VERSION__: string | undefined

const MARK = /^tube-build:([0-9a-f]{64})$/
const UNSTAMPED = /^0+$/

/** `ctx.storage` key: the pair of builds a reload was already tried for. */
export const RELOAD_TRIED_KEY = 'stale-screen-reload'

function embedded(): BuildId | null {
  const raw = typeof __TUBE_BUILD__ === 'string' ? __TUBE_BUILD__ : ''
  const m = MARK.exec(raw)
  if (!m || UNSTAMPED.test(m[1])) return null
  return { version: typeof __TUBE_BUILD_VERSION__ === 'string' ? __TUBE_BUILD_VERSION__ : '', build: m[1] }
}

let screenOverride: BuildId | null | undefined

/** This screen's build (`null`: a build without an identity, e.g. a preview). */
export function screenBuild(): BuildId | null {
  return screenOverride !== undefined ? screenOverride : embedded()
}

/** Tests: pretend this screen is `build` (`undefined` = back to the embedded one). */
export function setScreenBuild(build: BuildId | null | undefined): void {
  screenOverride = build
}

/** Build of the Desktop half on disk, from the last `GET /status` answer (`null`: not said). */
export const $diskBuild = atom<BuildId | null>(null)

onShellReset(() => $diskBuild.set(null))

function asBuild(value: unknown): BuildId | null {
  if (!value || typeof value !== 'object') return null
  const { version, build } = value as Record<string, unknown>
  return typeof build === 'string' && /^[0-9a-f]{64}$/.test(build) ? { version: typeof version === 'string' ? version : '', build } : null
}

/** Takes `desktop_build` from a `GET /status` answer (any answer; `null` clears it, e.g. a connection switch). */
export function noteStatus(data: unknown): void {
  const next = data && typeof data === 'object' ? asBuild((data as Record<string, unknown>).desktop_build) : null
  const prev = $diskBuild.get()
  if (prev?.build === next?.build && prev?.version === next?.version) return
  $diskBuild.set(next)
}

function parts(version: string): number[] {
  return version.split(/[.+-]/).map((p) => (/^\d+$/.test(p) ? Number(p) : 0))
}

/** -1, 0, 1: dotted numeric versions (`0.10.0` > `0.9.0`); anything else counts as 0. */
export function compareVersions(a: string, b: string): number {
  const x = parts(a)
  const y = parts(b)
  for (let i = 0; i < Math.max(x.length, y.length); i++) {
    const d = (x[i] ?? 0) - (y[i] ?? 0)
    if (d) return d < 0 ? -1 : 1
  }
  return 0
}

/** The screen is older than the code on disk: another build of the same or a newer version. */
export function isStaleBuild(screen: BuildId | null, disk: BuildId | null): boolean {
  if (!screen || !disk) return false
  if (screen.build === disk.build) return false
  return compareVersions(screen.version, disk.version) <= 0
}

interface Tried {
  from: string
  to: string
}

function tried(screen: BuildId, disk: BuildId): boolean {
  const ctx = maybePluginContext()
  const got = ctx?.storage?.get<Tried | null>(RELOAD_TRIED_KEY, null)
  return !!got && got.from === screen.build && got.to === disk.build
}

/** The notice's button was clicked in this loaded screen: the notice stays until the plugin reloads. */
let clicked = false

onShellReset(() => {
  clicked = false
})

/** Should the reload notice show now (outside React: error texts). */
export function staleScreenNow(): boolean {
  const screen = screenBuild()
  const disk = $diskBuild.get()
  return isStaleBuild(screen, disk) && (clicked || !tried(screen!, disk!))
}

/** Should the reload notice show (React). */
export function useStaleScreen(): boolean {
  const disk = useValue($diskBuild)
  const screen = screenBuild()
  return isStaleBuild(screen, disk) && (clicked || !tried(screen!, disk!))
}

/**
 * The notice's button: remembers the pair of builds it was tried for (so a plugin reload that brings back the same
 * screen does not offer it again) and opens the command palette, where the person runs "Reload desktop plugins".
 * Never reloads the window.
 */
export function reloadScreen(): void {
  clicked = true
  const ctx = maybePluginContext()
  const screen = screenBuild()
  const disk = $diskBuild.get()
  if (screen && disk) ctx?.storage?.set(RELOAD_TRIED_KEY, { from: screen.build, to: disk.build } satisfies Tried)
  ctx?.runAction?.('nav.commandPalette')
}
