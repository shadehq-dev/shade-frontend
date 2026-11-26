import { createRuntime, ExpressionError } from '@shadestack/expressions/evaluation'
import type { AttributeSpec } from '@shadestack/tree'
import { describe, expect, it } from 'vitest'
import { attributeValue, type AttributeContext } from '../src/attributes.ts'

const context: AttributeContext = {
  runtime: createRuntime({ locale: 'en' }),
  locale: 'en',
  media: mediaId => (mediaId === 'hero' ? { url: 'https://media.example.org/hero.jpg' } : undefined)
}

/** What `attributeValue` gives, or the error code and message it throws. */
function outcome(spec: AttributeSpec, value: unknown, literal: boolean): unknown {
  try {
    return attributeValue(spec, value, context, literal)
  } catch (error) {
    if (error instanceof ExpressionError) return `${error.code}: ${error.message}`
    throw error
  }
}

describe('attributeValue', () => {
  it.each<[string, AttributeSpec, unknown, boolean, unknown]>([
    ['no value', { kind: 'text' }, undefined, false, null],
    ['text per language, written', { kind: 'text' }, { en: 'Hello', nl: 'Hallo' }, true, 'Hello'],
    ['text that is not text', { kind: 'text' }, 3, false, 'type: The attribute takes text'],
    ['a string', { kind: 'string' }, 'abc', false, 'abc'],
    ['a string over its maximum', { kind: 'string', max: 2 }, 'abc', false, 'type: The attribute takes a string'],
    ['a string over the default maximum', { kind: 'string' }, 'x'.repeat(2001), false, 'type: The attribute takes a string'],
    ['a string that is not a string', { kind: 'string' }, 3, false, 'type: The attribute takes a string'],
    ['an image address on the site', { kind: 'image' }, '/hero.png', false, '/hero.png'],
    ['an image from the media library', { kind: 'image' }, { mediaId: 'hero' }, false, 'https://media.example.org/hero.jpg'],
    ['an image of another shape', { kind: 'image' }, { url: '/hero.png' }, false, 'type: The attribute takes an image from the media library or an address on the site'],
    ['an image gone from the media library', { kind: 'image' }, { mediaId: 'gone' }, false, 'data: The image is not in the media library (any more)'],
    ['a number', { kind: 'number' }, 2.5, false, '2.5'],
    ['a number that is not a number', { kind: 'number' }, '2', false, 'type: The attribute takes a number'],
    ['a number that is not finite', { kind: 'number' }, Number.POSITIVE_INFINITY, false, 'type: The attribute takes a number'],
    ['a number that is not whole', { kind: 'number', integer: true }, 2.5, false, 'range: The attribute takes a whole number'],
    ['a number below its minimum', { kind: 'number', min: 1 }, 0, false, 'range: The attribute takes a number from 1 to ∞'],
    ['a number above its maximum', { kind: 'number', max: 5 }, 6, false, 'range: The attribute takes a number from -∞ to 5'],
    ['on', { kind: 'boolean' }, true, false, true],
    ['off', { kind: 'boolean' }, false, false, null],
    ['on or off that is neither', { kind: 'boolean' }, 'yes', false, 'type: The attribute is on or off'],
    ['a language code', { kind: 'language' }, 'en-GB', false, 'en-GB'],
    ['a language code of another shape', { kind: 'language' }, 'english', false, 'type: The attribute takes a language code'],
    ['a written name', { kind: 'name' }, 'email', true, 'email'],
    ['a bound name where names are written only', { kind: 'name' }, 'email', false, 'type: The attribute takes a name: lowercase letters, digits and dashes, not one of the page\'s or form\'s own'],
    ['a bound name of the right shape', { kind: 'name', bindable: true }, 'email', false, 'email'],
    ['a bound name of the form\'s own', { kind: 'name', bindable: true }, 'action', false, 'type: The attribute takes a name: lowercase letters, digits and dashes, not one of the page\'s or form\'s own'],
    ['a written value of a list', { kind: 'enum', values: ['page', 'step'] }, 'page', true, 'page'],
    ['a bound value where values are written only', { kind: 'enum', values: ['page', 'step'] }, 'page', false, 'type: The attribute takes one of page, step'],
    ['a bound value of the list', { kind: 'enum', values: ['page', 'step'], bindable: true }, 'step', false, 'step'],
    ['a bound value not in the list', { kind: 'enum', values: ['page', 'step'], bindable: true }, 'date', false, 'type: The attribute takes one of page, step'],
    ['a written id', { kind: 'id' }, 'intro', true, 'intro'],
    ['a bound id', { kind: 'id' }, 'intro', false, 'type: The attribute takes a literal value only'],
    ['written tokens that are not text', { kind: 'tokens', values: ['a'] }, 3, true, 'type: The attribute takes a literal value only']
  ])('%s', (_, spec, value, literal, expected) => {
    expect(outcome(spec, value, literal)).toEqual(expected)
  })
})
