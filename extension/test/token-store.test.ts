// The token store (lib/token-store) ends every operation: an IndexedDB that never answers (no success, no error) makes
// the operation fail after a bound instead of waiting forever, and the connection store's shared queue of reads and
// writes (lib/client) moves on to the next operation.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { STORAGE_KEYS } from '../../shared/ext-messages'
import { EXT_PORTS } from '../../shared/ids'
import { chromeConnectionStore } from '../src/lib/client'
import { indexedDbTokenStore } from '../src/lib/token-store'
import { fakeIndexedDb } from './fake-idb'

const PORT = EXT_PORTS[0]
const TOKEN = 'tok_token_store_never_waits_forever_0123456789'

let extensionIdb: ReturnType<typeof fakeIndexedDb>
beforeEach(() => {
  extensionIdb = fakeIndexedDb()
})
afterEach(() => {
  vi.useRealTimers()
})

describe('the token store ends every operation', () => {
  /** an origin's IndexedDB whose `open` never answers (no success, no error) */
  const silent = () =>
    ({ open: () => ({ result: undefined, error: null, onsuccess: null, onerror: null, onupgradeneeded: null }) }) as unknown as IDBFactory

  it('an IndexedDB that never answers: get, set and clear end with an error, not a wait forever', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    try {
      const store = indexedDbTokenStore(silent())
      const settled: string[] = ['still waiting', 'still waiting', 'still waiting']
      ;[store.get(), store.set({ cred: 'c', token: TOKEN }), store.clear()].forEach((p, i) =>
        p.then(
          () => (settled[i] = 'resolved'),
          (e: unknown) => (settled[i] = `rejected ${(e as { name?: string }).name}`)
        )
      )
      // well within the time Chrome gives one extension event
      await vi.advanceTimersByTimeAsync(60_000)
      expect(settled).toEqual(['rejected TimeoutError', 'rejected TimeoutError', 'rejected TimeoutError'])
    } finally {
      vi.useRealTimers()
    }
  })

  it('a store that never answers does not hold the next reads of the connection forever', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    try {
      await chrome.storage.local.set({ [STORAGE_KEYS.connection]: { port: PORT, token: TOKEN, device_id: 'dev_1', paired_at: 1 } })
      const stuck = chromeConnectionStore(indexedDbTokenStore(silent()))
      const first = stuck.load().then(
        () => 'resolved',
        () => 'rejected'
      )
      await vi.advanceTimersByTimeAsync(60_000)
      expect(await Promise.race([first, Promise.resolve('still waiting')])).toBe('rejected')
      // the next operation of the shared queue runs (unpaired meanwhile: nothing is stored)
      await chrome.storage.local.clear()
      const next = chromeConnectionStore(indexedDbTokenStore(extensionIdb)).load()
      await vi.advanceTimersByTimeAsync(1_000)
      expect(await Promise.race([next, Promise.resolve('still waiting')])).toBeNull()
    } finally {
      vi.useRealTimers()
    }
  })
})
