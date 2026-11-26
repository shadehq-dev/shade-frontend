import { afterEach, describe, expect, it, vi } from 'vitest'
import { searchPagefind } from '../src/island.ts'

describe('searchPagefind', () => {
  afterEach(() => {
    vi.doUnmock('/pagefind/pagefind.js')
  })

  it('asks for the index again after it failed to load', async () => {
    // No index at the address yet: the load fails, and so does the search.
    await expect(searchPagefind('shade')).rejects.toThrow()

    // The index appears (the site finished building, the network came back): the next search loads it.
    vi.doMock('/pagefind/pagefind.js', () => ({
      search: async () => ({ results: [{ data: async () => ({ url: '/a', excerpt: 'About <mark>shade</mark>', meta: { title: 'About' } }) }] })
    }))
    await expect(searchPagefind('shade')).resolves.toEqual([{ title: 'About', url: '/a', excerpt: 'About shade' }])
  })
})
