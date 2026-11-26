import { describe, expect, it } from 'vitest'
import type { AttributeSpec } from '../src/html.ts'
import { MEDIA_SCHEMES, SITE_ONLY, urlProblem } from '../src/urls.ts'
import { attributeProblem } from '../src/validate.ts'

// What `attributeProblem` answers for each attribute kind: one row per answer it can give.

const MEDIA_ID = '0b9e7c1e-3f6a-4f0e-9a43-2f5d1c9b7a10'
const ENTRY_ID = '7d1f3a52-9c4e-4b8a-8f16-2e5c0a9d3b71'

const cases: { name: string, spec: AttributeSpec, value: unknown, expected: string | null }[] = [
  { name: 'text per language', spec: { kind: 'text' }, value: { en: 'Hello', nl: 'Hallo' }, expected: null },
  { name: 'text that is a plain string', spec: { kind: 'text' }, value: 'Hello', expected: 'takes text per language' },
  { name: 'text with no language', spec: { kind: 'text' }, value: {}, expected: 'takes text per language' },
  { name: 'text with a code that is no language', spec: { kind: 'text' }, value: { english: 'Hello' }, expected: 'takes text per language' },
  { name: 'text with a value that is not a string', spec: { kind: 'text' }, value: { en: 3 }, expected: 'takes text per language' },

  { name: 'string', spec: { kind: 'string' }, value: 'a', expected: null },
  { name: 'string of 2000 characters by default', spec: { kind: 'string' }, value: 'a'.repeat(2000), expected: null },
  { name: 'string over 2000 characters by default', spec: { kind: 'string' }, value: 'a'.repeat(2001), expected: 'takes a string' },
  { name: 'string at its own maximum', spec: { kind: 'string', max: 5 }, value: 'abcde', expected: null },
  { name: 'string over its own maximum', spec: { kind: 'string', max: 5 }, value: 'abcdef', expected: 'takes a string' },
  { name: 'string that is a number', spec: { kind: 'string' }, value: 5, expected: 'takes a string' },

  { name: 'url that is not a string or a link, without pages', spec: { kind: 'url', schemes: ['https'] }, value: 5, expected: 'takes a URL' },
  { name: 'url that is a page', spec: { kind: 'url', schemes: ['https'], entries: true }, value: { kind: 'entry', collection: 'pages', id: ENTRY_ID }, expected: null },
  { name: 'url that is a malformed page', spec: { kind: 'url', schemes: ['https'], entries: true }, value: { kind: 'entry', collection: 'pages' }, expected: 'takes a URL or a page' },

  { name: 'image from the library', spec: { kind: 'image' }, value: { mediaId: MEDIA_ID }, expected: null },
  { name: 'image that is neither', spec: { kind: 'image' }, value: { mediaId: 'x' }, expected: 'takes an image from the media library or an address on the site' },

  { name: 'media from the library', spec: { kind: 'media', accept: ['video/*'] }, value: { mediaId: MEDIA_ID }, expected: null },
  { name: 'media that is neither', spec: { kind: 'media', accept: ['video/*'] }, value: 5, expected: 'takes a file from the media library or an address' },

  { name: 'number', spec: { kind: 'number' }, value: 1.5, expected: null },
  { name: 'number that is a string', spec: { kind: 'number' }, value: '1', expected: 'takes a number' },
  { name: 'number that is not finite', spec: { kind: 'number' }, value: Number.POSITIVE_INFINITY, expected: 'takes a number' },
  { name: 'whole number that has a fraction', spec: { kind: 'number', integer: true }, value: 1.5, expected: 'takes a whole number' },
  { name: 'whole number', spec: { kind: 'number', integer: true }, value: 2, expected: null },
  { name: 'number under its minimum', spec: { kind: 'number', min: 1, max: 9 }, value: 0, expected: 'takes a number from 1 to 9' },
  { name: 'number over its maximum', spec: { kind: 'number', min: 1, max: 9 }, value: 10, expected: 'takes a number from 1 to 9' },
  { name: 'number in its range', spec: { kind: 'number', min: 1, max: 9 }, value: 9, expected: null },
  { name: 'number under a minimum only', spec: { kind: 'number', min: 1 }, value: 0, expected: 'takes a number from 1 to ∞' },
  { name: 'number over a maximum only', spec: { kind: 'number', max: 9 }, value: 10, expected: 'takes a number from -∞ to 9' },

  { name: 'boolean', spec: { kind: 'boolean' }, value: false, expected: null },
  { name: 'boolean that is a string', spec: { kind: 'boolean' }, value: 'true', expected: 'is on or off (true or false)' },

  { name: 'id', spec: { kind: 'id' }, value: 'intro', expected: null },
  { name: 'id that is not a token', spec: { kind: 'id' }, value: '1intro', expected: 'takes an id: a letter, then letters, digits, - or _' },
  { name: 'id that is a property of the page', spec: { kind: 'id' }, value: 'submit', expected: 'submit is the name of a property of the page or a form; choose another (such as submit-field)' },
  { name: 'name', spec: { kind: 'name' }, value: 'email', expected: null },
  { name: 'name that is not a string', spec: { kind: 'name' }, value: 5, expected: 'takes a name: a letter, then letters, digits, - or _' },

  { name: 'ids', spec: { kind: 'ids' }, value: 'one two', expected: null },
  { name: 'ids with a double space', spec: { kind: 'ids' }, value: 'one  two', expected: 'takes ids separated by single spaces' },
  { name: 'ids that are not a string', spec: { kind: 'ids' }, value: ['one'], expected: 'takes ids separated by single spaces' },

  { name: 'enum', spec: { kind: 'enum', values: ['a', 'b'] }, value: 'b', expected: null },
  { name: 'enum not in its values', spec: { kind: 'enum', values: ['a', 'b'] }, value: 'c', expected: 'takes one of a, b' },
  { name: 'enum that is not a string', spec: { kind: 'enum', values: ['a', 'b'] }, value: 1, expected: 'takes one of a, b' },

  { name: 'tokens', spec: { kind: 'tokens', values: ['a', 'b'] }, value: 'b a', expected: null },
  { name: 'tokens that are not a string', spec: { kind: 'tokens', values: ['a', 'b'] }, value: ['a'], expected: 'takes some of a, b' },
  { name: 'tokens not in its values', spec: { kind: 'tokens', values: ['a', 'b'] }, value: 'a c', expected: 'takes some of a, b, separated by single spaces' },
  { name: 'tokens given twice', spec: { kind: 'tokens', values: ['a', 'b'] }, value: 'a a', expected: 'takes some of a, b, separated by single spaces' },

  { name: 'language', spec: { kind: 'language' }, value: 'nl-BE', expected: null },
  { name: 'language that is no code', spec: { kind: 'language' }, value: 'Dutch', expected: 'takes a language code such as nl, en or nl-BE' }
]

describe('attributeProblem', () => {
  it.each(cases)('answers for $name', ({ spec, value, expected }) => {
    expect(attributeProblem(spec, value)).toBe(expected)
  })

  it('leaves an address to the URL rules of its kind', () => {
    for (const address of ['/about', 'https://example.org/a', 'javascript:alert(1)', 'mailto:a@example.org']) {
      expect(attributeProblem({ kind: 'url', schemes: ['https'] }, address)).toBe(urlProblem(address, ['https']))
      expect(attributeProblem({ kind: 'image' }, address)).toBe(urlProblem(address, SITE_ONLY))
      expect(attributeProblem({ kind: 'media', accept: [] }, address)).toBe(urlProblem(address, MEDIA_SCHEMES))
    }
    expect(attributeProblem({ kind: 'image' }, 'https://example.org/a.png')).not.toBeNull()
    expect(attributeProblem({ kind: 'url', schemes: ['https'] }, '/about')).toBeNull()
  })
})
