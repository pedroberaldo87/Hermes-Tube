// Closed Shadow roots for what the content script draws into a YouTube page (plan C18): `host.shadowRoot` is
// null, so a page script cannot select, read or click inside. The content script keeps its own reference here (the
// page cannot reach this module: it lives in the isolated world), and tests read the root through `closedRootOf`.

const roots = new WeakMap<Element, ShadowRoot>()

export function attachClosedShadow(host: HTMLElement): ShadowRoot {
  const root = host.attachShadow({ mode: 'closed' })
  roots.set(host, root)
  return root
}

/** The closed root `attachClosedShadow` made for `host` (null for anything else). */
export function closedRootOf(host: Element | null | undefined): ShadowRoot | null {
  return (host && roots.get(host)) ?? null
}
