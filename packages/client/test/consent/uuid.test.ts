import { afterEach, describe, expect, it, vi } from 'vitest'
import { randomUuid } from '../../src/consent/uuid.ts'

const V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/

describe('randomUuid', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('is a v4 UUID, also where crypto.randomUUID is missing (a page over plain HTTP)', () => {
    const real = globalThis.crypto
    vi.stubGlobal('crypto', { getRandomValues: (array: Uint8Array<ArrayBuffer>) => real.getRandomValues(array) })
    expect((globalThis.crypto as { randomUUID?: unknown }).randomUUID).toBeUndefined()
    const seen = new Set(Array.from({ length: 50 }, () => randomUuid()))
    expect(seen.size).toBe(50)
    for (const id of seen) expect(id).toMatch(V4)
  })

  it('uses crypto.randomUUID when it exists', () => {
    vi.stubGlobal('crypto', { randomUUID: () => 'from-the-platform' })
    expect(randomUuid()).toBe('from-the-platform')
  })
})
