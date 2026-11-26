// Popup section "On YouTube": where the HermesTube bar goes (YouTube's menu, a dock on the right, hidden) and "only
// favorites". The same options as the gear in the bar; both write the plugin's preferences through the background
// (`prefs.set`), so Hermes Desktop and every open tab see the change. Also shows the keyboard shortcut Chrome has for
// the bar and where to change it.
import type { BarPosition, BrowserPrefs, BrowserPrefsPatch } from '../../../shared/api-types'
import { BAR_POSITIONS } from '../lib/bar'
import { p } from './text'

export interface BarSettingsProps {
  /** null = no state yet (not paired): nothing to show */
  prefs: BrowserPrefs | null
  /** a save in flight */
  busy: boolean
  error: string | null
  /** the shortcut Chrome reports ('' = none set; null = unknown) */
  shortcut: string | null
  onChange(patch: BrowserPrefsPatch): void
  onShortcut(): void
}

const LABEL: Readonly<Record<BarPosition, string>> = { left: 'bar_left', right: 'bar_right', off: 'bar_off' }

export function BarSettings({ prefs, busy, error, shortcut, onChange, onShortcut }: BarSettingsProps) {
  if (!prefs) return null
  return (
    <section class="card bar-settings" data-testid="bar-settings" aria-labelledby="bar-title">
      <h2 id="bar-title" class="label">
        {p('bar_title')}
      </h2>
      <fieldset class="choices" disabled={busy}>
        <legend class="body">{p('bar_position')}</legend>
        {BAR_POSITIONS.map((pos) => (
          <label class="choice" key={pos}>
            <input type="radio" name="bar-position" value={pos} checked={prefs.bar_position === pos} onChange={() => onChange({ bar_position: pos })} />
            <span>{p(LABEL[pos])}</span>
          </label>
        ))}
      </fieldset>
      <label class="choice choice-check">
        <input
          type="checkbox"
          checked={prefs.only_favorites}
          disabled={busy}
          aria-describedby="bar-fav-hint"
          onChange={(e) => onChange({ only_favorites: (e.currentTarget as HTMLInputElement).checked })}
        />
        <span>{p('bar_only_favorites')}</span>
      </label>
      <p id="bar-fav-hint" class="meta choice-hint">
        {p('bar_only_favorites_hint')}
      </p>
      <p class="error" data-testid="bar-error" aria-live="assertive">
        {error ?? ''}
      </p>
      {shortcut !== null ? (
        <p class="meta bar-shortcut">
          <span data-testid="bar-shortcut">{shortcut ? p('bar_shortcut', { keys: shortcut }) : p('bar_shortcut_none')}</span>{' '}
          <button type="button" class="link" data-testid="bar-shortcut-change" onClick={onShortcut}>
            {p('bar_shortcut_change')}
          </button>
        </p>
      ) : null}
    </section>
  )
}
