// MV3: Chrome only delivers an event to a service worker that woke up for it (an alarm, a message, onInstalled after
// a reload or update of the extension) when the listener was added during the first evaluation of the script. A
// listener added after an `await` misses the event that woke the worker: after a reload, `onInstalled` would never
// reach the code that puts the content script back in the open YouTube tabs.
//
// The real entry (background/index.ts, every module) is evaluated with every chrome API promise left pending: what is
// registered then was registered before any await.
import { describe, expect, it, vi } from 'vitest'
import { chromeFake, installChromeFake, type FakeTab } from './setup-chrome'

type Fs = { readFileSync(p: string, enc: 'utf8'): string }
const fs = (): Promise<Fs> => import('node:fs' as string) as Promise<Fs>
const EXT = (import.meta as unknown as { dirname: string }).dirname.replace(/\/test$/, '')

const never = () => new Promise<never>(() => undefined)

async function bootWithEveryChromeCallPending(): Promise<void> {
  const manifest = JSON.parse((await fs()).readFileSync(`${EXT}/manifest.json`, 'utf8')) as Record<string, unknown>
  installChromeFake(manifest)
  const tab: FakeTab = { id: 7, url: 'https://www.youtube.com/', active: false, status: 'complete' }
  chromeFake().tabs.set(7, tab)
  const c = chrome as unknown as Record<string, Record<string, Record<string, unknown>>>
  for (const fn of ['get', 'set', 'remove', 'clear']) {
    c.storage.local[fn] = never
    if (c.storage.session) c.storage.session[fn] = never
  }
  for (const fn of ['get', 'getAll', 'create', 'clear', 'clearAll']) (c.alarms as Record<string, unknown>)[fn] = never
  vi.resetModules()
  await import('../src/background/index')
}

describe('service worker listeners are registered before any await', () => {
  it('alarm, message, storage, startup and installed listeners exist while every chrome call is still pending', async () => {
    await bootWithEveryChromeCallPending()
    const ev = chromeFake().events
    expect(ev.alarm.listeners.length).toBeGreaterThan(0)
    expect(ev.message.listeners.length).toBeGreaterThan(0)
    expect(ev.storageChanged.listeners.length).toBeGreaterThan(0)
    expect(ev.startup.listeners.length).toBeGreaterThan(0)
    expect(ev.installed.listeners.length).toBeGreaterThan(0)
  })

  it('a reload of the extension (onInstalled `update`) reaches the re-injection even then', async () => {
    await bootWithEveryChromeCallPending()
    chromeFake().events.installed.emit({ reason: 'update', previousVersion: '0.1.0' } as chrome.runtime.InstalledDetails)
    await chromeFake().flush()
    expect(chromeFake().scriptingCalls).toStrictEqual([{ target: { tabId: 7 }, files: ['content.js'] }])
  })
})
