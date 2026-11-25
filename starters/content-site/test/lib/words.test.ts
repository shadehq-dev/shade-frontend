import assert from 'node:assert/strict'
import { test } from 'node:test'
import { wordsIn } from '../../src/lib/words.ts'

test('takes the words of the language of a tag, in any case, and English for a language without words', () => {
  assert.equal(wordsIn('nl').articles, 'Artikelen')
  assert.equal(wordsIn('nl-BE').articles, 'Artikelen')
  assert.equal(wordsIn('NL_be').articles, 'Artikelen')
  assert.equal(wordsIn('en-GB').articles, 'Articles')
  assert.equal(wordsIn('de').articles, 'Articles')
  assert.equal(wordsIn('').articles, 'Articles')
})
