import { describe, expect, it } from 'vitest'
import { decodeCharacterReference } from '../src/embed.ts'

describe('decodeCharacterReference', () => {
  it('decodes hexadecimal digits', () => {
    expect(decodeCharacterReference('61', 16)).toBe('a')
    expect(decodeCharacterReference('1F600', 16)).toBe('\u{1F600}')
  })

  it('decodes decimal digits', () => {
    expect(decodeCharacterReference('97', 10)).toBe('a')
    expect(decodeCharacterReference('128512', 10)).toBe('\u{1F600}')
  })

  it('ignores leading zeros', () => {
    expect(decodeCharacterReference('0000061', 16)).toBe('a')
    expect(decodeCharacterReference('000000000097', 10)).toBe('a')
  })

  it('gives the replacement character for zero', () => {
    expect(decodeCharacterReference('0', 10)).toBe('\uFFFD')
    expect(decodeCharacterReference('000', 16)).toBe('\uFFFD')
  })

  it('gives the replacement character for a surrogate', () => {
    expect(decodeCharacterReference('D800', 16)).toBe('\uFFFD')
    expect(decodeCharacterReference('57343', 10)).toBe('\uFFFD')
  })

  it('gives the replacement character past U+10FFFF or past eight digits', () => {
    expect(decodeCharacterReference('110000', 16)).toBe('\uFFFD')
    expect(decodeCharacterReference('1114112', 10)).toBe('\uFFFD')
    expect(decodeCharacterReference('123456789', 16)).toBe('\uFFFD')
    expect(decodeCharacterReference('10FFFF', 16)).toBe('\u{10FFFF}')
  })
})
