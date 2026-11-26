/*
 * The contract every store of a plugin's client package implements, framework-free: the snapshot is replaced, never
 * mutated, and `subscribe` tells a new listener the snapshot at once, so Svelte's `$store` works as it is, and React's
 * `useSyncExternalStore(store.subscribe, store.getSnapshot, store.getServerSnapshot)` too. Vue wraps it in a
 * `shallowRef`. Nothing here is module state: a store is made per use, so one visitor's state never reaches another's page
 * on a server.
 */

/** What a store gives to read. */
export interface Store<T> {
  /** Tells `listener` the snapshot now and after each change; returns the function that stops it. */
  subscribe: (listener: (snapshot: T) => void) => () => void
  /** The current snapshot: the very same value until the store replaces it. */
  getSnapshot: () => T
  /** What a server renders: the snapshot (a store stays at its start on a server). */
  getServerSnapshot: () => T
}

/** A store with the hands that change it, kept by whoever made the store. */
export interface StoreHandle<T> {
  store: Store<T>
  /** Replaces the snapshot; listeners hear it only when it is another value. */
  set: (next: T) => void
  update: (change: (current: T) => T) => void
}

/** Where a store's work stands. */
export type StoreStatus = 'idle' | 'loading' | 'saving' | 'error'

/** The state shape of the plugin clients' stores: replaced on every change, never mutated. */
export interface StoreState<T, E = unknown> {
  status: StoreStatus
  data: T
  error: E | null
}

export function createStore<T>(initial: T): StoreHandle<T> {
  let snapshot = initial
  const listeners = new Set<(snapshot: T) => void>()
  const set = (next: T) => {
    if (Object.is(next, snapshot)) return
    snapshot = next
    for (const listener of [...listeners]) listener(snapshot)
  }
  return {
    store: {
      subscribe: (listener) => {
        // The same function subscribed twice is two listeners, each stopped by its own call.
        const own = (value: T) => listener(value)
        listeners.add(own)
        own(snapshot)
        return () => void listeners.delete(own)
      },
      getSnapshot: () => snapshot,
      getServerSnapshot: () => snapshot
    },
    set,
    update: change => set(change(snapshot))
  }
}
