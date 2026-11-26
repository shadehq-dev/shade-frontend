import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ConsentBannerData } from '../../src/consent/banner.ts'
import { CONSENT_STORAGE_KEY } from '../../src/consent/store.ts'
import { startConsent } from '../../src/consent/runtime.ts'

const V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/
const RECEIPTS = { url: 'https://shop.example/api/v1/account/consent-receipt', configuration: 'config-1' }
const CATEGORIES: ConsentBannerData['categories'] = [
  { key: 'analytics.statistics', version: '1', cookies: [], hosts: [] },
  { key: 'maps.embed', version: '1', cookies: [], hosts: [] }
]

type Listener = (event: unknown) => void

/** The little of a page the runtime touches: no DOM library is needed for what `decide` does. */
function page(data: ConsentBannerData) {
  const bannerClicks: Listener[] = []
  const press = (action: string) => ({ closest: (selector: string) => selector === '[data-consent-action]' ? { dataset: { consentAction: action } } : null })
  const banner = {
    dataset: { shadeConsentData: JSON.stringify(data) } as Record<string, string | undefined>,
    hidden: true,
    addEventListener: (type: string, listener: Listener) => {
      if (type === 'click') bannerClicks.push(listener)
    },
    querySelectorAll: () => [],
    querySelector: () => null
  }
  const reopen = { hidden: true, addEventListener: () => {}, focus: vi.fn() }
  const events: { type: string, detail: unknown }[] = []
  const doc = {
    body: {},
    cookie: '',
    location: { hostname: 'shop.example', reload: vi.fn() },
    querySelector: (selector: string) => selector === '[data-shade-consent-data]' ? banner : selector === '[data-consent-reopen]' ? reopen : null,
    querySelectorAll: () => [],
    addEventListener: () => {},
    dispatchEvent: (event: CustomEvent) => {
      events.push({ type: event.type, detail: event.detail })
      return true
    }
  }
  const click = (action: string) => {
    for (const listener of bannerClicks) listener({ target: press(action) })
  }
  return { doc: doc as unknown as Document, events, banner, click }
}

describe('the consent runtime’s decision', () => {
  const store = new Map<string, string>()
  const fetched: { url: string, body: { receiptId: string, configuration: string, choices: unknown[] } }[] = []
  const stored = () => JSON.parse(store.get(CONSENT_STORAGE_KEY) ?? 'null') as { granted: string[], receiptId?: string } | null

  beforeEach(() => {
    store.clear()
    fetched.length = 0
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => store.set(key, value)
    })
    vi.stubGlobal('window', {})
    vi.stubGlobal('MutationObserver', class {
      observe() {}
    })
    vi.stubGlobal('fetch', (url: string, init: { body: string }) => {
      fetched.push({ url, body: JSON.parse(init.body) })
      return Promise.resolve(new Response(null, { status: 204 }))
    })
  })
  afterEach(() => vi.unstubAllGlobals())

  it('stores the choice, tells the page and opens the banner no more', () => {
    const { doc, events, banner, click } = page({ categories: CATEGORIES, receipts: null })
    startConsent(doc)
    expect(banner.hidden).toBe(false)
    click('all')
    expect(stored()).toMatchObject({ granted: ['analytics.statistics', 'maps.embed'] })
    expect(events).toEqual([{ type: 'shade:consent', detail: { granted: ['analytics.statistics', 'maps.embed'] } }])
    expect(banner.hidden).toBe(true)
    click('necessary')
    expect(stored()?.granted).toEqual([])
  })

  it('makes a receipt id when receipts are on, sends it, and keeps it for the next choice', () => {
    const { doc, click } = page({ categories: CATEGORIES, receipts: RECEIPTS })
    startConsent(doc)
    click('necessary')
    const first = stored()!.receiptId!
    expect(first).toMatch(V4)
    expect(fetched).toHaveLength(1)
    expect(fetched[0]).toMatchObject({ url: RECEIPTS.url, body: { receiptId: first, configuration: 'config-1' } })
    window.shadeConsent!.grant('maps.embed')
    expect(stored()).toMatchObject({ granted: ['maps.embed'], receiptId: first })
    expect(fetched[1]!.body.receiptId).toBe(first)
  })

  it('keeps the receipt id of a choice made on an earlier visit', () => {
    const { doc, click } = page({ categories: CATEGORIES, receipts: RECEIPTS })
    const earlier = '11111111-2222-4333-8444-555555555555'
    store.set(CONSENT_STORAGE_KEY, JSON.stringify({ asked: { 'analytics.statistics': '1', 'maps.embed': '1' }, granted: [], at: '2026-01-01T00:00:00.000Z', receiptId: earlier }))
    startConsent(doc)
    click('all')
    expect(stored()!.receiptId).toBe(earlier)
  })

  it('makes no receipt id and sends nothing when receipts are off', () => {
    const { doc, click } = page({ categories: CATEGORIES, receipts: null })
    startConsent(doc)
    click('all')
    expect(stored()).not.toHaveProperty('receiptId')
    expect(fetched).toHaveLength(0)
  })

  it('makes the receipt id where crypto.randomUUID is missing (a page over plain HTTP)', () => {
    const real = globalThis.crypto
    vi.stubGlobal('crypto', { getRandomValues: (array: Uint8Array<ArrayBuffer>) => real.getRandomValues(array) })
    expect((globalThis.crypto as { randomUUID?: unknown }).randomUUID).toBeUndefined()
    const { doc, click } = page({ categories: CATEGORIES, receipts: RECEIPTS })
    startConsent(doc)
    click('all')
    expect(stored()!.receiptId).toMatch(V4)
    expect(fetched[0]!.body.receiptId).toBe(stored()!.receiptId)
  })
})
