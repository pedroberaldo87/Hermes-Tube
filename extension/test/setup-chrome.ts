// In-memory fake of the `chrome` API used by the extension. Installed on `globalThis.chrome` before each
// test by extension/test/setup.ts; any extension test can get the current fake with `chromeFake()`.
//
// Covers: storage.local (get/set/remove/clear + onChanged), runtime (id, onMessage, sendMessage, getManifest,
// getURL, onInstalled/onStartup, setUninstallURL), alarms (create/get/getAll/clear/clearAll + onAlarm, `fire(name)`),
// tabs (sendMessage with a configurable responder, create/remove/query/get/update + onUpdated/onRemoved),
// scripting.executeScript (records calls), commands (onCommand, getAll with `commandShortcuts`), tabs.onActivated and
// windows.onFocusChanged. No network.

type Listener<A extends unknown[]> = (...args: A) => unknown

export class FakeEvent<A extends unknown[]> {
  listeners: Listener<A>[] = []
  addListener = (fn: Listener<A>): void => {
    this.listeners.push(fn)
  }
  removeListener = (fn: Listener<A>): void => {
    this.listeners = this.listeners.filter((l) => l !== fn)
  }
  hasListener = (fn: Listener<A>): boolean => this.listeners.includes(fn)
  hasListeners = (): boolean => this.listeners.length > 0
  emit(...args: A): unknown[] {
    return [...this.listeners].map((l) => l(...args))
  }
}

export interface FakeAlarm {
  name: string
  periodInMinutes?: number
  delayInMinutes?: number
  scheduledTime: number
}

export interface FakeTab {
  id: number
  url: string
  active: boolean
  status: 'loading' | 'complete'
}

export type TabResponder = (tabId: number, message: unknown) => unknown | Promise<unknown>

export interface ChromeFake {
  chrome: typeof chrome
  storage: Map<string, unknown>
  /** chrome.storage.session (only extension pages and the service worker can reach it) */
  session: Map<string, unknown>
  /** every `storage.session.setAccessLevel` call (the extension must never open it to content scripts) */
  sessionAccessLevels: string[]
  /** `chrome.action` badge */
  badge: { text: string; color: string | null }
  alarms: Map<string, FakeAlarm>
  tabs: Map<number, FakeTab>
  /** messages sent to tabs: `[tabId, msg]` */
  tabMessages: Array<[number, unknown]>
  /** answers `chrome.tabs.sendMessage` (default: rejects like "Receiving end does not exist") */
  tabResponder: TabResponder | null
  scriptingCalls: unknown[]
  /** keyboard shortcut of each manifest command, as `chrome.commands.getAll` reports it ('' = none set) */
  commandShortcuts: Record<string, string>
  /** every `chrome.runtime.setUninstallURL` call, in order (the last one is what the browser would open) */
  uninstallUrls: string[]
  /** origins granted through `chrome.permissions` (optional host permissions) */
  grantedOrigins: Set<string>
  /** every `chrome.permissions.request` call (its `origins`), in order */
  permissionRequests: string[][]
  /** what the person answers to the next permission prompts (default: allow) */
  permissionAnswer: boolean
  /** fires the `name` alarm (as Chrome would) and waits for the async listeners */
  fire(name: string): Promise<void>
  /** waits for pending promises of the microtask/macrotask queue */
  flush(): Promise<void>
  events: {
    storageChanged: FakeEvent<[Record<string, chrome.storage.StorageChange>, string]>
    message: FakeEvent<[unknown, chrome.runtime.MessageSender, (r?: unknown) => void]>
    alarm: FakeEvent<[chrome.alarms.Alarm]>
    installed: FakeEvent<[chrome.runtime.InstalledDetails]>
    startup: FakeEvent<[]>
    tabUpdated: FakeEvent<[number, chrome.tabs.OnUpdatedInfo, chrome.tabs.Tab]>
    tabRemoved: FakeEvent<[number, chrome.tabs.OnRemovedInfo]>
    command: FakeEvent<[string, chrome.tabs.Tab | undefined]>
    tabActivated: FakeEvent<[chrome.tabs.OnActivatedInfo]>
    windowFocus: FakeEvent<[number]>
    permissionsAdded: FakeEvent<[chrome.permissions.Permissions]>
    permissionsRemoved: FakeEvent<[chrome.permissions.Permissions]>
  }
}

export const FAKE_EXTENSION_ID = 'abcdefghijklmnopabcdefghijklmnop'

const clone = <T>(v: T): T => (v === undefined ? v : (JSON.parse(JSON.stringify(v)) as T))

export function createChromeFake(manifest: Record<string, unknown> = { manifest_version: 3, version: '0.0.0' }): ChromeFake {
  const storage = new Map<string, unknown>()
  const sessionStore = new Map<string, unknown>()
  const sessionAccessLevels: string[] = []
  const badge: { text: string; color: string | null } = { text: '', color: null }
  const alarms = new Map<string, FakeAlarm>()
  const tabs = new Map<number, FakeTab>()
  const tabMessages: Array<[number, unknown]> = []
  const scriptingCalls: unknown[] = []
  const uninstallUrls: string[] = []
  let nextTabId = 100

  const events: ChromeFake['events'] = {
    storageChanged: new FakeEvent(),
    message: new FakeEvent(),
    alarm: new FakeEvent(),
    installed: new FakeEvent(),
    startup: new FakeEvent(),
    tabUpdated: new FakeEvent(),
    tabRemoved: new FakeEvent(),
    command: new FakeEvent(),
    tabActivated: new FakeEvent(),
    windowFocus: new FakeEvent(),
    permissionsAdded: new FakeEvent(),
    permissionsRemoved: new FakeEvent()
  }
  const grantedOrigins = new Set<string>()
  const permissionRequests: string[][] = []
  const commandShortcuts: Record<string, string> = {}

  const pending = new Set<Promise<unknown>>()
  const track = <T>(p: Promise<T>): Promise<T> => {
    pending.add(p)
    p.finally(() => pending.delete(p)).catch(() => undefined)
    return p
  }

  function storageGet(keys?: string | string[] | Record<string, unknown> | null): Record<string, unknown> {
    const out: Record<string, unknown> = {}
    if (keys == null) {
      for (const [k, v] of storage) out[k] = clone(v)
    } else if (typeof keys === 'string') {
      if (storage.has(keys)) out[keys] = clone(storage.get(keys))
    } else if (Array.isArray(keys)) {
      for (const k of keys) if (storage.has(k)) out[k] = clone(storage.get(k))
    } else {
      for (const [k, def] of Object.entries(keys)) out[k] = storage.has(k) ? clone(storage.get(k)) : def
    }
    return out
  }

  function emitChanges(changes: Record<string, chrome.storage.StorageChange>): void {
    if (Object.keys(changes).length) events.storageChanged.emit(changes, 'local')
  }

  const local = {
    get: async (keys?: string | string[] | Record<string, unknown> | null) => storageGet(keys),
    set: async (items: Record<string, unknown>) => {
      const changes: Record<string, chrome.storage.StorageChange> = {}
      for (const [k, v] of Object.entries(items)) {
        changes[k] = { oldValue: clone(storage.get(k)), newValue: clone(v) }
        storage.set(k, clone(v))
      }
      emitChanges(changes)
    },
    remove: async (keys: string | string[]) => {
      const changes: Record<string, chrome.storage.StorageChange> = {}
      for (const k of Array.isArray(keys) ? keys : [keys]) {
        if (!storage.has(k)) continue
        changes[k] = { oldValue: clone(storage.get(k)) }
        storage.delete(k)
      }
      emitChanges(changes)
    },
    clear: async () => {
      const changes: Record<string, chrome.storage.StorageChange> = {}
      for (const [k, v] of storage) changes[k] = { oldValue: clone(v) }
      storage.clear()
      emitChanges(changes)
    }
  }

  const runtime = {
    id: FAKE_EXTENSION_ID,
    lastError: undefined,
    getManifest: () => clone(manifest),
    getURL: (p: string) => `chrome-extension://${FAKE_EXTENSION_ID}/${p.replace(/^\//, '')}`,
    onMessage: events.message,
    onInstalled: events.installed,
    onStartup: events.startup,
    setUninstallURL: async (url: string) => {
      uninstallUrls.push(url)
    },
    /**
     * delivers the message to the onMessage listeners (as popup/content → background). Without a `sender`, the message
     * comes from the extension's own popup page, as `chrome.runtime.sendMessage` from the popup does in Chrome.
     */
    sendMessage: (message: unknown, sender?: Partial<chrome.runtime.MessageSender>) =>
      track(
        new Promise<unknown>((resolve) => {
          let answered = false
          const sendResponse = (r?: unknown) => {
            if (answered) return
            answered = true
            resolve(r)
          }
          const from = sender ?? { url: `chrome-extension://${FAKE_EXTENSION_ID}/popup/index.html`, origin: `chrome-extension://${FAKE_EXTENSION_ID}` }
          const fullSender = { id: FAKE_EXTENSION_ID, ...from } as chrome.runtime.MessageSender
          const results = events.message.emit(clone(message), fullSender, sendResponse)
          // no listener that returns `true` (async response) and no sync response → undefined
          if (!answered && !results.some((r) => r === true)) resolve(undefined)
        })
      )
  }

  const alarmsApi = {
    create: async (name: string, info: chrome.alarms.AlarmCreateInfo = {}) => {
      const delay = info.delayInMinutes ?? info.periodInMinutes ?? 0
      alarms.set(name, {
        name,
        periodInMinutes: info.periodInMinutes,
        delayInMinutes: info.delayInMinutes,
        scheduledTime: info.when ?? Date.now() + delay * 60_000
      })
    },
    get: async (name: string) => clone(alarms.get(name)),
    getAll: async () => [...alarms.values()].map(clone),
    clear: async (name: string) => alarms.delete(name),
    clearAll: async () => {
      const had = alarms.size > 0
      alarms.clear()
      return had
    },
    onAlarm: events.alarm
  }

  const tabsApi = {
    sendMessage: (tabId: number, message: unknown) => {
      tabMessages.push([tabId, clone(message)])
      if (!fake.tabResponder) return Promise.reject(new Error('Could not establish connection. Receiving end does not exist.'))
      return track(Promise.resolve(fake.tabResponder(tabId, clone(message))))
    },
    create: async (props: chrome.tabs.CreateProperties) => {
      const tab: FakeTab = { id: nextTabId++, url: props.url ?? 'about:blank', active: props.active ?? true, status: 'complete' }
      tabs.set(tab.id, tab)
      return clone(tab) as unknown as chrome.tabs.Tab
    },
    remove: async (ids: number | number[]) => {
      for (const id of Array.isArray(ids) ? ids : [ids]) tabs.delete(id)
    },
    get: async (id: number) => clone(tabs.get(id)) as unknown as chrome.tabs.Tab,
    query: async () => [...tabs.values()].map(clone) as unknown as chrome.tabs.Tab[],
    update: async (id: number, props: chrome.tabs.UpdateProperties) => {
      const t = tabs.get(id)
      if (t && props.url) t.url = props.url
      return clone(t) as unknown as chrome.tabs.Tab
    },
    onUpdated: events.tabUpdated,
    onRemoved: events.tabRemoved,
    onActivated: events.tabActivated
  }

  const scripting = {
    executeScript: async (inj: unknown) => {
      scriptingCalls.push(clone(inj))
      return []
    }
  }

  // storage.session: same shape, its own map and area name (cleared when the browser closes or the extension reloads)
  const sessionGet = (keys?: string | string[] | null): Record<string, unknown> => {
    const out: Record<string, unknown> = {}
    const wanted = keys == null ? [...sessionStore.keys()] : Array.isArray(keys) ? keys : [keys]
    for (const k of wanted) if (sessionStore.has(k)) out[k] = clone(sessionStore.get(k))
    return out
  }
  const session = {
    get: async (keys?: string | string[] | null) => sessionGet(keys),
    set: async (items: Record<string, unknown>) => {
      const changes: Record<string, chrome.storage.StorageChange> = {}
      for (const [k, v] of Object.entries(items)) {
        changes[k] = { oldValue: clone(sessionStore.get(k)), newValue: clone(v) }
        sessionStore.set(k, clone(v))
      }
      if (Object.keys(changes).length) events.storageChanged.emit(changes, 'session')
    },
    remove: async (keys: string | string[]) => {
      const changes: Record<string, chrome.storage.StorageChange> = {}
      for (const k of Array.isArray(keys) ? keys : [keys]) {
        if (!sessionStore.has(k)) continue
        changes[k] = { oldValue: clone(sessionStore.get(k)) }
        sessionStore.delete(k)
      }
      if (Object.keys(changes).length) events.storageChanged.emit(changes, 'session')
    },
    clear: async () => {
      sessionStore.clear()
    },
    setAccessLevel: async (opts: { accessLevel: string }) => {
      sessionAccessLevels.push(opts.accessLevel)
    }
  }

  const action = {
    setBadgeText: async (d: { text: string }) => {
      badge.text = d.text
    },
    setBadgeBackgroundColor: async (d: { color: string }) => {
      badge.color = d.color
    }
  }

  const commands = {
    onCommand: events.command,
    getAll: async () => {
      const declared = Object.keys(((manifest.commands as Record<string, unknown> | undefined) ?? {}) as Record<string, unknown>)
      const names = [...new Set([...declared, ...Object.keys(commandShortcuts)])]
      return names.map((name) => ({ name, shortcut: commandShortcuts[name] ?? '' })) as chrome.commands.Command[]
    }
  }

  const permissions = {
    request: async (p: chrome.permissions.Permissions) => {
      const origins = [...(p.origins ?? [])]
      permissionRequests.push(origins)
      if (!fake.permissionAnswer) return false
      const added = origins.filter((o) => !grantedOrigins.has(o))
      for (const o of added) grantedOrigins.add(o)
      if (added.length) events.permissionsAdded.emit({ origins: added })
      return true
    },
    // the manifest's own host_permissions are granted when the extension loads, as Chrome does; a pattern with no
    // port (`https://host/*`) covers every port of that host (`https://host:8443/*`)
    contains: async (p: chrome.permissions.Permissions) => {
      const declared = Array.isArray(manifest.host_permissions) ? (manifest.host_permissions as string[]) : []
      const held = [...grantedOrigins, ...declared]
      const covers = (have: string, want: string) => have === want || have === want.replace(/^(https?:\/\/[^/:]+):\d+\//, '$1/')
      return (p.origins ?? []).every((o) => held.some((h) => covers(h, o)))
    },
    remove: async (p: chrome.permissions.Permissions) => {
      const gone = (p.origins ?? []).filter((o) => grantedOrigins.delete(o))
      if (gone.length) events.permissionsRemoved.emit({ origins: gone })
      return gone.length > 0
    },
    onAdded: events.permissionsAdded,
    onRemoved: events.permissionsRemoved
  }

  const fake: ChromeFake = {
    chrome: {
      storage: { local, session, onChanged: events.storageChanged },
      permissions,
      action,
      commands,
      windows: { WINDOW_ID_NONE: -1, onFocusChanged: events.windowFocus },
      runtime,
      alarms: alarmsApi,
      tabs: tabsApi,
      scripting
    } as unknown as typeof chrome,
    storage,
    session: sessionStore,
    sessionAccessLevels,
    badge,
    alarms,
    tabs,
    tabMessages,
    tabResponder: null,
    scriptingCalls,
    commandShortcuts,
    uninstallUrls,
    grantedOrigins,
    permissionRequests,
    permissionAnswer: true,
    events,
    async fire(name: string) {
      const a = alarms.get(name)
      const alarm = { name, scheduledTime: Date.now(), periodInMinutes: a?.periodInMinutes } as chrome.alarms.Alarm
      await Promise.all(events.alarm.emit(alarm).map((r) => Promise.resolve(r)))
      await fake.flush()
    },
    async flush() {
      for (let i = 0; i < 20; i++) {
        await new Promise((r) => setTimeout(r, 0))
        if (pending.size === 0) {
          await new Promise((r) => setTimeout(r, 0))
          if (pending.size === 0) return
        }
        await Promise.allSettled([...pending])
      }
    }
  }
  return fake
}

let current: ChromeFake | null = null

/** Replaces `globalThis.chrome` with a new fake (setup.ts calls it before each test). */
export function installChromeFake(manifest?: Record<string, unknown>): ChromeFake {
  current = createChromeFake(manifest)
  ;(globalThis as unknown as { chrome: typeof chrome }).chrome = current.chrome
  return current
}

/** Fake installed for the current test. */
export function chromeFake(): ChromeFake {
  if (!current) return installChromeFake()
  return current
}
