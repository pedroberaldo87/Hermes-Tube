// The stored pairing as the service worker reads it (plan B23): chrome.storage.local keeps only the non-secret fields
// and the token's id; the token is joined from the extension origin's own store. Tests that check what was stored read
// it here, and check separately that storage.local never holds the token.
import { STORAGE_KEYS } from '../../shared/ext-messages'
import { chromeConnectionStore, type StoredConnection } from '../src/lib/client'
import { chromeFake } from './setup-chrome'

export async function storedPairing(): Promise<StoredConnection | null> {
  return chromeConnectionStore().load()
}

/** `STORAGE_KEYS.connection` in chrome.storage.local, as it is (what a content script could read). */
export function rawConnection(): Record<string, unknown> | undefined {
  return chromeFake().storage.get(STORAGE_KEYS.connection) as Record<string, unknown> | undefined
}
