import { describe, expect, it, vi } from 'vitest'
import { createStore } from '../src/store.ts'

describe('createStore', () => {
  it('tells a new listener the snapshot at once and returns the same snapshot until it is replaced', () => {
    const { store } = createStore({ status: 'idle', data: null })
    const listener = vi.fn()
    store.subscribe(listener)
    expect(listener).toHaveBeenCalledTimes(1)
    expect(listener).toHaveBeenCalledWith({ status: 'idle', data: null })
    expect(store.getSnapshot()).toBe(store.getSnapshot())
  })

  it('replaces the snapshot, never mutating it, and tells the listeners of each change', () => {
    const { store, set, update } = createStore({ status: 'idle', count: 0 })
    const before = store.getSnapshot()
    const listener = vi.fn()
    store.subscribe(listener)
    set({ status: 'loading', count: 0 })
    update(current => ({ ...current, count: current.count + 1 }))
    expect(before).toEqual({ status: 'idle', count: 0 })
    expect(store.getSnapshot()).toEqual({ status: 'loading', count: 1 })
    expect(listener.mock.calls.map(call => call[0])).toEqual([{ status: 'idle', count: 0 }, { status: 'loading', count: 0 }, { status: 'loading', count: 1 }])
  })

  it('stays quiet when the snapshot is the very same value', () => {
    const initial = { n: 1 }
    const { store, set } = createStore(initial)
    const listener = vi.fn()
    store.subscribe(listener)
    set(initial)
    expect(listener).toHaveBeenCalledTimes(1)
  })

  it('stops telling a listener that unsubscribed, and unsubscribing twice is harmless', () => {
    const { store, set } = createStore(0)
    const listener = vi.fn()
    const stop = store.subscribe(listener)
    stop()
    stop()
    set(1)
    expect(listener).toHaveBeenCalledTimes(1)
  })

  it('keeps no state between stores: two stores of the same shape are independent', () => {
    const first = createStore('a')
    const second = createStore('a')
    first.set('b')
    expect(second.store.getSnapshot()).toBe('a')
  })

  it('lets a listener unsubscribe itself while being told, and tells the others', () => {
    const { store, set } = createStore(0)
    const other = vi.fn()
    const stops: (() => void)[] = []
    stops.push(store.subscribe(() => stops[0]?.()))
    store.subscribe(other)
    set(1)
    expect(other).toHaveBeenLastCalledWith(1)
  })

  it('gives the server snapshot the same as the snapshot, for `useSyncExternalStore`', () => {
    const { store } = createStore(7)
    expect(store.getServerSnapshot()).toBe(7)
  })
})
