import { describe, expect, it, vi } from 'vitest'
import { ShadeApiError } from '@shadestack/core/sdk'
import type { PublishedPage } from '@shadestack/render'
import type { PublishedEntry } from '@shadestack/core/schema'
import { isPreviewPath, previewHeaders, previewPolicyFromEnv, previewTheme, readContentPreview, readPreview } from '../src/preview.ts'

const page = { id: 'p1', title: 'About' } as unknown as PublishedPage

describe('a frontend\'s preview route (decision 0017)', () => {
  it('reads the draft for a token, as SHADE\'s own site does', async () => {
    const preview = vi.fn(async () => page)
    expect(await readPreview({ preview }, 'signed')).toEqual({ page })
    expect(preview).toHaveBeenCalledWith('signed')
  })

  it('answers 400 without a token, never asking SHADE', async () => {
    const preview = vi.fn(async () => page)
    for (const token of [null, undefined, '', ['a', 'b']]) {
      expect(await readPreview({ preview }, token)).toEqual({ status: 400, message: 'Missing preview token' })
    }
    expect(preview).not.toHaveBeenCalled()
  })

  it('turns a token SHADE refuses (401) or a page that is gone (404) into the expiry message, with its status', async () => {
    for (const status of [401, 404]) {
      const preview = vi.fn(async () => {
        throw new ShadeApiError(status, 'no', 'UNAUTHORIZED')
      })
      expect(await readPreview({ preview }, 'old')).toEqual({ status, message: 'This preview link has expired. Open the preview again from the editor.' })
    }
  })

  it('lets any other failure through: SHADE away is not an expired link', async () => {
    const preview = vi.fn(async () => {
      throw new ShadeApiError(503, 'maintenance', 'UNAVAILABLE')
    })
    await expect(readPreview({ preview }, 'signed')).rejects.toThrow('maintenance')
  })

  it('reads a core preview (C14) the same way: 400 without a token, the expiry message for 401 and 404, other failures thrown', async () => {
    const shown = { kind: 'entry' as const, locale: null, entry: { id: 'e1' } as never }
    const preview = vi.fn(async () => shown)
    expect(await readContentPreview({ contentPreview: preview }, 'signed')).toEqual({ preview: shown })
    expect(await readContentPreview({ contentPreview: preview }, ['a'])).toEqual({ status: 400, message: 'Missing preview token' })
    expect(preview).toHaveBeenCalledTimes(1)
    for (const status of [401, 404]) {
      const refused = vi.fn(async () => {
        throw new ShadeApiError(status, 'no', 'UNAUTHORIZED')
      })
      expect(await readContentPreview({ contentPreview: refused }, 'old')).toEqual({ status, message: 'This preview link has expired. Open the preview again from the editor.' })
    }
    const away = vi.fn(async () => {
      throw new ShadeApiError(503, 'maintenance', 'UNAVAILABLE')
    })
    await expect(readContentPreview({ contentPreview: away }, 'signed')).rejects.toThrow('maintenance')
  })

  describe('the theme a core preview shows', () => {
    const colours = { primary: '#112233', primaryContrast: '#ffffff', secondary: '#223344', accent: '#334455', background: '#ffffff', surface: '#f5f5f5', text: '#111111', muted: '#666666', border: '#dddddd' }
    const tokens = { colors: colours, fonts: { heading: 'Inter, sans-serif', body: 'Inter, sans-serif', mono: 'monospace' }, typeScale: { base: 16, ratio: 1.25 }, spacingUnit: 4, radius: 8, containerWidth: 1120, webFonts: [{ family: 'Inter', mediaId: 'm1', weight: 'variable', style: 'normal' }, { family: 'Gone', mediaId: 'm2', weight: 'normal', style: 'normal' }] }
    const themeEntry = { id: '1', collection: 'website-theme', data: { tokens }, media: { m1: { id: 'm1', url: 'https://admin.example/uploads/inter.woff2', mime: 'font/woff2' } }, links: {}, publishedAt: '', updatedAt: '' } as unknown as PublishedEntry
    const pageEntry = { id: 'p1', collection: 'website-pages', data: {}, media: {}, links: {}, publishedAt: '', updatedAt: '' } as PublishedEntry

    it('is the theme version among a release\'s entries, with the faces of the fonts whose files it carries', () => {
      const set = { kind: 'set' as const, locale: null, name: 'Sale look', entries: [pageEntry, themeEntry], removed: [] }
      expect(previewTheme(set)).toEqual({ theme: tokens, fontFaces: [{ family: 'Inter', url: 'https://admin.example/uploads/inter.woff2', weight: 'variable', style: 'normal' }] })
      expect(previewTheme({ kind: 'entry', locale: null, entry: themeEntry })).toMatchObject({ theme: tokens })
    })

    it('is nothing for a preview without the theme, or one whose tokens are not a theme: the published theme stands', () => {
      expect(previewTheme({ kind: 'set', locale: null, name: 'Pages', entries: [pageEntry], removed: [] })).toBeUndefined()
      expect(previewTheme({ kind: 'entry', locale: null, entry: pageEntry })).toBeUndefined()
      expect(previewTheme({ kind: 'entry', locale: null, entry: { ...themeEntry, data: { tokens: 'dark' } } })).toBeUndefined()
      expect(previewTheme({ kind: 'entry', locale: null, entry: { ...themeEntry, data: { tokens: { colors: {} } } } })).toBeUndefined()
    })
  })

  it('keeps the draft out of caches and search engines, and its address (with the token) from other sites', () => {
    expect(previewHeaders()).toEqual({ 'cache-control': 'no-store', 'x-robots-tag': 'noindex, nofollow', 'referrer-policy': 'no-referrer' })
  })

  it('gives the site\'s policy with the given scripts and styles, framed only by the admin', () => {
    const policy = previewPolicyFromEnv({ SHADE_API_URL: 'https://admin.example/api', SHADE_ACCOUNT_URL: 'https://example.org' }, { scripts: ['\'nonce-n\''], styles: ['\'nonce-n\''] })
    expect(policy).toContain('script-src \'self\' \'wasm-unsafe-eval\' \'nonce-n\';')
    expect(policy).toContain('style-src \'self\' \'nonce-n\';')
    expect(policy).toContain('connect-src \'self\' https://example.org;')
    expect(policy).toContain('img-src \'self\' data: https://admin.example;')
    expect(policy.endsWith('; frame-ancestors \'self\' https://admin.example')).toBe(true)
    expect(policy).not.toContain('unsafe-inline')
    expect(previewPolicyFromEnv({ SHADE_API_URL: 'https://admin.example', SHADE_MEDIA_BASE_URL: 'https://cdn.example/m' }, { scripts: [], styles: [] })).toContain('img-src \'self\' data: https://cdn.example;')
  })

  it('refuses to make a policy without SHADE\'s address', () => {
    expect(() => previewPolicyFromEnv({}, { scripts: [], styles: [] })).toThrow(/SHADE_API_URL/)
  })

  it('knows the preview route at /preview, with or without a trailing slash, under the site\'s base path', () => {
    expect(isPreviewPath('/preview')).toBe(true)
    expect(isPreviewPath('/preview/')).toBe(true)
    expect(isPreviewPath('/docs/preview', '/docs/')).toBe(true)
    expect(isPreviewPath('/preview', '/docs')).toBe(false)
    expect(isPreviewPath('/preview/canvas')).toBe(false)
    expect(isPreviewPath('/previews')).toBe(false)
  })
})
