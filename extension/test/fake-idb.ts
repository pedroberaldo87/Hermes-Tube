// Minimal in-memory IndexedDB for the extension tests (jsdom has none): `open` (with `onupgradeneeded`),
// `createObjectStore`, `transaction(store, mode).objectStore(store).get/put/delete`, request `onsuccess`/`onerror`
// and transaction `oncomplete`. One factory = one origin's databases: the extension's own pages and service worker
// share one; a content script on youtube.com sees the page origin's, a different factory. Values are kept by
// reference (a FileSystemHandle is cloneable in Chrome; a test's in-memory folder is not).

type Handler = ((this: unknown, ev: Event) => unknown) | null

class FakeRequest<T = unknown> {
  result: T | undefined = undefined
  error: DOMException | null = null
  onsuccess: Handler = null
  onerror: Handler = null
  onupgradeneeded: Handler = null
  succeed(value: T): void {
    this.result = value
    this.onsuccess?.call(this, new Event('success'))
  }
}

class FakeStore {
  constructor(
    private readonly data: Map<IDBValidKey, unknown>,
    private readonly tx: FakeTransaction
  ) {}
  get(key: IDBValidKey): FakeRequest {
    return this.tx.run(() => this.data.get(key))
  }
  put(value: unknown, key: IDBValidKey): FakeRequest {
    return this.tx.run(() => {
      this.data.set(key, value)
      return key
    })
  }
  delete(key: IDBValidKey): FakeRequest {
    return this.tx.run(() => {
      this.data.delete(key)
      return undefined
    })
  }
}

class FakeTransaction {
  oncomplete: Handler = null
  onerror: Handler = null
  error: DOMException | null = null
  private pending = 0
  constructor(private readonly stores: Map<string, Map<IDBValidKey, unknown>>) {
    // an empty transaction completes too
    setTimeout(() => this.maybeComplete(), 0)
  }
  objectStore(name: string): FakeStore {
    const data = this.stores.get(name)
    if (!data) throw new DOMException(`no object store ${name}`, 'NotFoundError')
    return new FakeStore(data, this)
  }
  run(op: () => unknown): FakeRequest {
    const req = new FakeRequest()
    this.pending++
    setTimeout(() => {
      req.succeed(op())
      this.pending--
      this.maybeComplete()
    }, 0)
    return req
  }
  private done = false
  private maybeComplete(): void {
    if (this.done || this.pending > 0) return
    this.done = true
    setTimeout(() => this.oncomplete?.call(this, new Event('complete')), 0)
  }
}

class FakeDatabase {
  constructor(readonly stores: Map<string, Map<IDBValidKey, unknown>>) {}
  get objectStoreNames() {
    return { contains: (n: string) => this.stores.has(n) }
  }
  createObjectStore(name: string): void {
    if (!this.stores.has(name)) this.stores.set(name, new Map())
  }
  transaction(names: string | string[], _mode?: IDBTransactionMode): FakeTransaction {
    for (const n of Array.isArray(names) ? names : [names]) {
      if (!this.stores.has(n)) throw new DOMException(`no object store ${n}`, 'NotFoundError')
    }
    return new FakeTransaction(this.stores)
  }
  close(): void {}
}

export class FakeIDBFactory {
  readonly databases = new Map<string, { version: number; stores: Map<string, Map<IDBValidKey, unknown>> }>()
  open(name: string, version = 1): FakeRequest<FakeDatabase> {
    const req = new FakeRequest<FakeDatabase>()
    setTimeout(() => {
      let entry = this.databases.get(name)
      const upgrade = !entry || entry.version < version
      if (!entry) {
        entry = { version, stores: new Map() }
        this.databases.set(name, entry)
      }
      entry.version = Math.max(entry.version, version)
      const db = new FakeDatabase(entry.stores)
      req.result = db
      if (upgrade) req.onupgradeneeded?.call(req, new Event('upgradeneeded'))
      req.succeed(db)
    }, 0)
    return req
  }
  /** every value kept by every database of this origin (what a reader of this origin could get) */
  dump(): unknown[] {
    return [...this.databases.values()].flatMap((d) => [...d.stores.values()].flatMap((s) => [...s.values()]))
  }
}

/** A fresh origin's IndexedDB, as `IDBFactory`. */
export function fakeIndexedDb(): IDBFactory & FakeIDBFactory {
  return new FakeIDBFactory() as unknown as IDBFactory & FakeIDBFactory
}
