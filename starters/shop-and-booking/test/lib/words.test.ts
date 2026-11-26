import { strict as assert } from 'node:assert'
import { describe, it } from 'node:test'
import { fill, problemText, wordsIn } from '../../src/lib/words.ts'

const en = wordsIn('en')
const nl = wordsIn('nl')
const problem = (status: number | null, key: string | null = null) => problemText(en, { status, code: null, key })

describe('wordsIn', () => {
  it('gives the language asked, its region\'s too, and English for any other', () => {
    assert.equal(wordsIn('nl-BE'), nl)
    assert.equal(wordsIn('de'), en)
  })

  it('has every word in every language, the order statuses too', () => {
    const shape = (words: object): string[] => Object.entries(words).flatMap(([key, value]) => (typeof value === 'object' ? shape(value as object).map(inner => `${key}.${inner}`) : [key])).sort()
    assert.deepEqual(shape(nl), shape(en))
  })
})

describe('fill', () => {
  it('puts the values in by name and leaves a name it was not given', () => {
    assert.equal(fill('Remove {title} ({count})', { title: 'Mug', count: 2 }), 'Remove Mug (2)')
    assert.equal(fill('{price} {other}', { price: '€ 1,00' }), '€ 1,00 {other}')
  })
})

describe('problemText', () => {
  it('says what SHADE\'s message key means when the site has words for it', () => {
    assert.equal(problem(409, 'appointments.errors.timeTaken'), en.errors['appointments.errors.timeTaken'])
    assert.equal(problem(409, 'commerce.errors.tooManyUnpaid'), en.errors['commerce.errors.tooManyUnpaid'])
  })

  it('else goes by the answer\'s status, no answer being the network', () => {
    assert.equal(problem(null), en.offline)
    assert.equal(problem(0), en.offline)
    assert.equal(problem(429), en.busy)
    assert.equal(problem(401), en.signInFirst)
    assert.equal(problem(409), en.conflict)
    assert.equal(problem(400), en.checkFields)
    assert.equal(problem(422, 'some.unknown.key'), en.checkFields)
    assert.equal(problem(503), en.errors['api.errors.maintenance'])
    assert.equal(problem(500), en.failed)
  })
})
