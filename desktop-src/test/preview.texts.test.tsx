/// <reference types="vite/client" />
// Every screen preview (each `**/preview.scenarios.tsx` scenario, in English and in Portuguese) loads its texts the
// way the plugin does — `GET /texts` through the scenario's fake ctx — and shows no technical key (`onboarding.pair…`)
// in its text or in the attributes a person reads (title, aria-label, placeholder, alt).
import { act } from 'react'
import { afterEach, describe, expect, it } from 'vitest'
import { PLUGIN_ID } from '../../shared/ids'
import { textsState } from '../lib/texts'
import { ScenarioView } from '../preview/ScenarioView'
import { type Scenario, type ScenarioRuntime, installScenario } from '../preview/scenario'
import { technicalKeys } from './locales'
import { cleanupRendered, render } from './render'
import { sdkMock } from './sdk-mock'

const FILES = import.meta.glob<{ scenarios?: Scenario[] }>(['../**/preview.scenarios.tsx', '!../preview/**'], { eager: true })

const SCENARIOS: Array<[string, Scenario]> = Object.entries(FILES).flatMap(([file, mod]) =>
  (mod.scenarios ?? []).map((s) => [`${file.replace(/^\.\.\//, '')} › ${s.id}`, s] as [string, Scenario])
)

const tick = () =>
  act(async () => {
    await new Promise((r) => setTimeout(r, 0))
  })

async function until(ready: () => boolean, ms = 3000): Promise<void> {
  const end = Date.now() + ms
  while (!ready()) {
    if (Date.now() > end) throw new Error('until: timed out')
    await tick()
  }
}

let runtime: ScenarioRuntime | null = null
afterEach(() => {
  cleanupRendered()
  runtime?.dispose()
  runtime = null
})

describe('screen previews show no technical key', () => {
  it('the collector found the scenarios', () => {
    expect(SCENARIOS.length).toBeGreaterThan(50)
  })

  for (const [lang, folder] of [
    ['en', 'en'],
    ['pt-br', 'pt-BR']
  ] as const) {
    it.each(SCENARIOS)(`${lang}: %s`, async (_name, scenario) => {
      sdkMock.locale.set(lang)
      runtime = installScenario(scenario, PLUGIN_ID)
      const view = render(<ScenarioView scenario={scenario} runtime={runtime} />)
      await until(() => textsState(folder).status === 'ready')
      // the texts came through the route, like in the plugin
      expect(sdkMock.restCalls.some((c) => c.path === `/texts?locale=${folder}`)).toBe(true)
      expect(technicalKeys(document.body)).toEqual([])
      // and once the scenario's own data has landed
      for (let i = 0; i < 2; i++) await tick()
      expect(technicalKeys(document.body)).toEqual([])
      view.unmount()
    })
  }
})
