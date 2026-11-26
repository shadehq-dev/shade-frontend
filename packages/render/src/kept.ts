/*
 * A copy of `@shadestack/client/kept`, which `@shadestack/render` cannot import (the client depends on it for its own entries): `test/scripts/copies.test.ts` holds the two equal.
 *
 * What a browser keeps for a visitor between pages, shared by the islands' runtime (`@shadestack/render/island`) and the
 * plugins' client packages, so a cart started in one is the other's. A value lives in local storage (or session storage,
 * for what is personal) under `shade.kept.<name>` as JSON, and a change is told to the page with the `shade:kept` event.
 * The keys and the event are a contract: renaming one breaks carts. The browser's storage and window are touched only
 * when asked and guarded, so this runs on a server (and in a private window) without a word.
 */

/** The event a change of kept state is told to the page with. */
export const KEPT_EVENT = 'shade:kept'

const PREFIX = 'shade.kept.'

/** The storage key of a kept name. */
export const keptKey = (name: string): string => `${PREFIX}${name}`

/** What the bridge needs of a storage. */
export type KeptStorage = Pick<Storage, 'getItem' | 'setItem'>

/** What is told with `shade:kept`: which state, its type, the value, and who changed it (not told back to it). */
export interface KeptChange {
  name: string
  type: string
  value: unknown
  from: string
}

/** The browser's local storage (session storage for `session`), or null where there is none or it refuses. */
export function keptStorage(session = false): KeptStorage | null {
  try {
    return (session ? globalThis.sessionStorage : globalThis.localStorage) ?? null
  } catch {
    return null
  }
}

/** What `storage` kept under `name`; null when nothing, nothing readable, or no storage. */
export function readKept(storage: KeptStorage | null, name: string): { value: unknown } | null {
  try {
    const raw = storage?.getItem(keptKey(name))
    if (raw === null || raw === undefined) return null
    return { value: JSON.parse(raw) as unknown }
  } catch {
    return null
  }
}

/** Keeps `value` under `name`; false when it could not (full, turned off): it then lives as long as the page. */
export function writeKept(storage: KeptStorage | null, name: string, value: unknown): boolean {
  try {
    if (!storage) return false
    storage.setItem(keptKey(name), JSON.stringify(value))
    return true
  } catch {
    return false
  }
}

/** Tells the page's other listeners about a change. */
export function announceKept(change: KeptChange): void {
  if (typeof globalThis.dispatchEvent !== 'function' || typeof CustomEvent === 'undefined') return
  globalThis.dispatchEvent(new CustomEvent(KEPT_EVENT, { detail: change }))
}

function isChange(detail: unknown): detail is KeptChange {
  const change = detail as Partial<KeptChange> | null
  return !!change && typeof change === 'object' && typeof change.name === 'string' && typeof change.type === 'string' && typeof change.from === 'string'
}

/**
 * Hears the page's changes of kept state, from this implementation and the islands' runtime alike. With `tabs`, also
 * what other tabs keep (the `storage` event), told with `from: 'storage'` and a type read off the value (`text`, `number`, `boolean`: the islands' names). Returns the
 * function that stops listening.
 */
export function listenKept(heard: (change: KeptChange) => void, options: { tabs?: boolean } = {}): () => void {
  if (typeof globalThis.addEventListener !== 'function') return () => {}
  const onKept = (event: Event) => {
    const detail = (event as CustomEvent<unknown>).detail
    if (isChange(detail)) heard(detail)
  }
  const onStorage = (event: Event) => {
    const { key, newValue } = event as Event & { key: string | null, newValue: string | null }
    if (!key?.startsWith(PREFIX) || newValue === null) return
    try {
      const value: unknown = JSON.parse(newValue)
      heard({ name: key.slice(PREFIX.length), type: typeof value === 'string' ? 'text' : typeof value, value, from: 'storage' })
    } catch {
      // Not ours to read.
    }
  }
  globalThis.addEventListener(KEPT_EVENT, onKept)
  if (options.tabs) globalThis.addEventListener('storage', onStorage)
  return () => {
    globalThis.removeEventListener?.(KEPT_EVENT, onKept)
    globalThis.removeEventListener?.('storage', onStorage)
  }
}
