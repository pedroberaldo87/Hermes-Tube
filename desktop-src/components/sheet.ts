// Extra stylesheets, one per surface (Manage, Watch, chat cards, tab editor, Welcome dialog, extension drawings), next to
// the plugin sheet that lib/style.ts mounts at register. Plan C12: a sheet is in the document only while a surface that
// needs it is mounted (ref-counted per sheet) and leaves when the last one closes, or when the plugin unloads
// (ctx.onDispose). Each module copy creates its own <style>, so a hot reload never removes the new copy's sheet.
// V03-F10: the SDK's onDispose has no unregister, so the unload hook is registered once per plugin context (one
// disposer that removes every sheet), not once per sheet created; a sheet is created again on every open after a
// last close.
import { useInsertionEffect } from 'react'
import { maybePluginContext } from '../lib/ctx'
import { resolveCss } from '../lib/style'

const sheets = new Map<string, { users: number; el: HTMLStyleElement }>()
/** Contexts that already have the unload hook. */
const hooked = new WeakSet<object>()

function removeAll(): void {
  for (const sheet of sheets.values()) sheet.el.remove()
  sheets.clear()
}

/** Mounts `css` (source with the PFX_ marker) in a <style attr> while the calling component is mounted. */
export function useSheet(attr: string, css: string): void {
  useInsertionEffect(() => {
    const doc = globalThis.document
    if (!doc?.head) return undefined
    let sheet = sheets.get(attr)
    if (!sheet?.el.isConnected) {
      const el = doc.createElement('style')
      el.setAttribute(attr, '')
      el.textContent = resolveCss(css)
      doc.head.appendChild(el)
      sheet = { users: 0, el }
      sheets.set(attr, sheet)
      const ctx = maybePluginContext()
      if (ctx && !hooked.has(ctx)) {
        hooked.add(ctx)
        ctx.onDispose(removeAll)
      }
    }
    const mine = sheet
    mine.users++
    return () => {
      if (--mine.users > 0) return
      mine.el.remove()
      if (sheets.get(attr) === mine) sheets.delete(attr)
    }
  }, [attr, css])
}
