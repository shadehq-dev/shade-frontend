import { describe, expect, it } from 'vitest'
import { hasControl, IssueCollector, join, shownKey } from '../src/issues.ts'

type Code = 'structure' | 'too-large'

describe('IssueCollector', () => {
  it('lists issues in order, shortening a long path', () => {
    const collector = new IssueCollector<Code>(10)
    collector.add('structure', 'a'.repeat(300), 'Wrong')
    expect(collector.result()).toEqual([{ code: 'structure', path: `${'a'.repeat(200)}…`, message: 'Wrong' }])
  })

  it('counts the issues past its limit and closes with one saying how many', () => {
    const collector = new IssueCollector<Code>(2)
    for (const path of ['a', 'b', 'c', 'd']) collector.add('structure', path, 'Wrong')
    expect(collector.dropped).toBe(2)
    expect(collector.result().map(issue => issue.code)).toEqual(['structure', 'structure', 'too-large'])
    expect(collector.result().at(-1)?.message).toBe('2 more issues were left out; fix these first')
  })

  it('checks the shape of an object: unknown keys, missing keys, and not an object', () => {
    const collector = new IssueCollector<Code>(10)
    expect(collector.shape({ a: 1 }, 'x', ['a'], ['a'])).toBe(true)
    expect(collector.shape([], 'x', ['a'])).toBe(false)
    expect(collector.shape({ b: 1, c: undefined }, 'x', ['a', 'c'], ['a', 'c'])).toBe(false)
    expect(collector.result().map(issue => [issue.path, issue.message])).toEqual([
      ['x', 'Expected an object'],
      ['x.b', 'Unknown key "b"'],
      ['x.a', 'Missing a'],
      ['x.c', 'Missing c']
    ])
  })
})

describe('the helpers', () => {
  it('join, shownKey and hasControl', () => {
    expect(join('', 'a')).toBe('a')
    expect(join('a', 0)).toBe('a.0')
    expect(shownKey('k'.repeat(41))).toBe(`${'k'.repeat(40)}…`)
    expect(hasControl('plain')).toBe(false)
    expect(hasControl('a\u0007b')).toBe(true)
  })
})
