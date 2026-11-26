import { afterEach, describe, expect, it, vi } from 'vitest'
import { announceKept, KEPT_EVENT, keptKey, keptStorage, listenKept, readKept, writeKept } from '../src/kept.ts'

function memory() {
  const kept = new Map<string, string>()
  return { kept, storage: { getItem: (key: string) => kept.get(key) ?? null, setItem: (key: string, value: string) => void kept.set(key, value) } }
}

afterEach(() => vi.unstubAllGlobals())

describe('the kept keys and event', () => {
  it('are the island runtime\'s: shade.kept.<name> and shade:kept', () => {
    expect(keptKey('cart')).toBe('shade.kept.cart')
    expect(KEPT_EVENT).toBe('shade:kept')
  })
})

describe('readKept and writeKept', () => {
  it('write JSON under the key and read it back, whatever its type', () => {
    const { kept, storage } = memory()
    expect(writeKept(storage, 'cart', 'c-1')).toBe(true)
    expect(writeKept(storage, 'count', 3)).toBe(true)
    expect(kept).toEqual(new Map([['shade.kept.cart', '"c-1"'], ['shade.kept.count', '3']]))
    expect(readKept(storage, 'cart')).toEqual({ value: 'c-1' })
    expect(readKept(storage, 'count')).toEqual({ value: 3 })
  })

  it('read nothing for a missing, unreadable or absent store, and do not throw', () => {
    const { kept, storage } = memory()
    expect(readKept(storage, 'cart')).toBeNull()
    kept.set('shade.kept.cart', '{broken')
    expect(readKept(storage, 'cart')).toBeNull()
    expect(readKept(null, 'cart')).toBeNull()
    const refuse = (): never => {
      throw new Error('denied')
    }
    const throwing = { getItem: refuse, setItem: refuse }
    expect(readKept(throwing, 'cart')).toBeNull()
    expect(writeKept(throwing, 'cart', 'c-1')).toBe(false)
    expect(writeKept(null, 'cart', 'c-1')).toBe(false)
  })
})

describe('keptStorage', () => {
  it('gives the browser\'s local or session storage, and null where there is none or it throws', () => {
    expect(keptStorage()).toBeNull()
    const local = memory().storage
    const session = memory().storage
    vi.stubGlobal('localStorage', local)
    vi.stubGlobal('sessionStorage', session)
    expect(keptStorage()).toBe(local)
    expect(keptStorage(true)).toBe(session)
    vi.stubGlobal('localStorage', undefined)
    expect(keptStorage()).toBeNull()
    vi.unstubAllGlobals()
    const denied = (): never => {
      throw new Error('denied')
    }
    Object.defineProperty(globalThis, 'localStorage', { configurable: true, get: denied })
    try {
      expect(keptStorage()).toBeNull()
    } finally {
      delete (globalThis as { localStorage?: unknown }).localStorage
    }
  })
})

describe('announceKept and listenKept', () => {
  /** A window as far as the bridge needs one. */
  function fakeWindow() {
    const target = new EventTarget()
    vi.stubGlobal('addEventListener', target.addEventListener.bind(target))
    vi.stubGlobal('removeEventListener', target.removeEventListener.bind(target))
    vi.stubGlobal('dispatchEvent', target.dispatchEvent.bind(target))
    return target
  }

  it('tell the page what was kept, as the island runtime does, and stop when asked', () => {
    fakeWindow()
    const heard = vi.fn()
    const stop = listenKept(heard)
    announceKept({ name: 'cart', type: 'text', value: 'c-1', from: 'one' })
    expect(heard).toHaveBeenCalledWith({ name: 'cart', type: 'text', value: 'c-1', from: 'one' })
    stop()
    announceKept({ name: 'cart', type: 'text', value: 'c-2', from: 'one' })
    expect(heard).toHaveBeenCalledTimes(1)
  })

  it('hear an event another implementation dispatched, and ignore a malformed one', () => {
    const target = fakeWindow()
    const heard = vi.fn()
    listenKept(heard)
    target.dispatchEvent(new CustomEvent(KEPT_EVENT, { detail: { name: 'order', type: 'text', value: 'o-1', from: 'island-7' } }))
    target.dispatchEvent(new CustomEvent(KEPT_EVENT, { detail: null }))
    target.dispatchEvent(new CustomEvent(KEPT_EVENT, { detail: { value: 1 } }))
    expect(heard).toHaveBeenCalledTimes(1)
    expect(heard).toHaveBeenCalledWith({ name: 'order', type: 'text', value: 'o-1', from: 'island-7' })
  })

  it('can also hear other tabs through the storage event, for keys of this contract only', () => {
    const target = fakeWindow()
    const heard = vi.fn()
    listenKept(heard, { tabs: true })
    target.dispatchEvent(Object.assign(new Event('storage'), { key: 'shade.kept.cart', newValue: '"c-9"' }))
    target.dispatchEvent(Object.assign(new Event('storage'), { key: 'other', newValue: '"x"' }))
    target.dispatchEvent(Object.assign(new Event('storage'), { key: 'shade.kept.cart', newValue: '{broken' }))
    target.dispatchEvent(Object.assign(new Event('storage'), { key: 'shade.kept.cart', newValue: null }))
    expect(heard).toHaveBeenCalledTimes(1)
    expect(heard).toHaveBeenCalledWith({ name: 'cart', type: 'text', value: 'c-9', from: 'storage' })
  })

  it('do nothing on a server', () => {
    expect(() => announceKept({ name: 'cart', type: 'text', value: 'c-1', from: 'one' })).not.toThrow()
    const stop = listenKept(vi.fn(), { tabs: true })
    expect(() => stop()).not.toThrow()
  })
})
