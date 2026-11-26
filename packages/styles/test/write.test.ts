import { describe, expect, it } from 'vitest'
import { createPropertyWriter, type StyledElement } from '../src/write.ts'

/** An element whose inline style is a map, and frames that run when the test says. */
function setup() {
  const frames: (() => void)[] = []
  let cancelled = 0
  const writer = createPropertyWriter({
    requestAnimationFrame: (callback) => {
      frames.push(callback)
      return frames.length
    },
    cancelAnimationFrame: () => {
      cancelled++
    }
  })
  const element = () => {
    const values = new Map<string, string>()
    const writes: string[] = []
    const styled: StyledElement = {
      style: {
        setProperty: (name: string, value: string | null) => {
          writes.push(`${name}:${value}`)
          values.set(name, value ?? '')
        },
        removeProperty: (name: string) => {
          values.delete(name)
          return ''
        }
      }
    }
    return { styled, values, writes }
  }
  const frame = () => frames.splice(0).forEach(callback => callback())
  return { writer, element, frame, frames, cancelled: () => cancelled }
}

describe('createPropertyWriter', () => {
  it('writes once per frame, the last values given', () => {
    const { writer, element, frame, frames } = setup()
    const one = element()
    writer.set(one.styled, { 'shade-pointer-x': '10%', 'shade-pointer-y': '20%' })
    writer.set(one.styled, { 'shade-pointer-x': '30%' })
    writer.set(one.styled, { 'shade-pointer-y': '40%' })
    expect(frames).toHaveLength(1)
    expect(one.writes).toEqual([])
    frame()
    expect(one.writes).toEqual(['--shade-pointer-x:30%', '--shade-pointer-y:40%'])
    writer.set(one.styled, { 'shade-pointer-x': '50%' })
    expect(frames).toHaveLength(1)
  })

  it('writes several elements in the one frame', () => {
    const { writer, element, frame, frames } = setup()
    const one = element()
    const two = element()
    writer.set(one.styled, { 'shade-pointer-x': '1%' })
    writer.set(two.styled, { 'shade-pointer-x': '2%' })
    expect(frames).toHaveLength(1)
    frame()
    expect([one.values.get('--shade-pointer-x'), two.values.get('--shade-pointer-x')]).toEqual(['1%', '2%'])
  })

  it('removes at once, and drops what waited for the next frame', () => {
    const { writer, element, frame } = setup()
    const one = element()
    writer.set(one.styled, { 'shade-pointer-x': '10%' })
    frame()
    writer.set(one.styled, { 'shade-pointer-x': '90%', 'shade-pointer-y': '90%' })
    writer.remove(one.styled, ['shade-pointer-x', 'shade-pointer-y'])
    expect(one.values.size).toBe(0)
    frame()
    expect(one.values.size).toBe(0)
  })

  it('stops: the waiting frame is cancelled and nothing is written', () => {
    const { writer, element, frame, cancelled } = setup()
    const one = element()
    writer.set(one.styled, { 'shade-pointer-x': '10%' })
    writer.stop()
    expect(cancelled()).toBe(1)
    frame()
    expect(one.writes).toEqual([])
  })
})
