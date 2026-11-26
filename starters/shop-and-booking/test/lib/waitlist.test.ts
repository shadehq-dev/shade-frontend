import { strict as assert } from 'node:assert'
import { describe, it } from 'node:test'
import { fullByDay, isFull } from '../../src/lib/waitlist.ts'

const at = (date: string, time: string) => ({ id: `${date}T${time}:00.000Z`, date, start: `${date}T${time}:00.000Z` })

describe('fullByDay', () => {
  it('groups the full times per day, keeping their order', () => {
    const full = [at('2026-12-01', '09:00'), at('2026-12-01', '10:00'), at('2026-12-03', '09:30')]
    assert.deepEqual(fullByDay(full), [
      { date: '2026-12-01', times: [full[0], full[1]] },
      { date: '2026-12-03', times: [full[2]] }
    ])
    assert.deepEqual(fullByDay([]), [])
  })
})

describe('isFull', () => {
  it('says whether the time chosen is one of the full ones', () => {
    const full = [at('2026-12-01', '10:00')]
    assert.equal(isFull(full, full[0]!.start), true)
    assert.equal(isFull(full, '2026-12-01T09:00:00.000Z'), false)
    assert.equal(isFull(full, null), false)
    assert.equal(isFull(undefined, full[0]!.start), false)
  })
})
