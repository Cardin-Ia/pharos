import { describe, expect, it } from 'vitest'
import { BODY_IN, freeSpans, nearest, type Box } from '../src/buddies/space'

const box = (left: number, top: number, w: number, h: number): Box => ({ left, top, right: left + w, bottom: top + h })
const S = 200
const touches = (x: number, top: number, o: Box) => x + S * BODY_IN.left < o.right && x + S * BODY_IN.right > o.left && top + S * BODY_IN.top < o.bottom && top + S * BODY_IN.bottom > o.top

describe('where a buddy may stand', () => {
  it('has the whole floor when nothing is there, and stays on the screen', () => {
    const [s] = freeSpans(1000, S, 600, [])
    expect(s![0] + S * BODY_IN.left).toBeGreaterThanOrEqual(0)
    expect(s![1] + S * BODY_IN.right).toBeLessThanOrEqual(1000)
  })
  it('finds the gap between two cards and none in a full row', () => {
    const spans = freeSpans(1000, S, 600, [box(0, 500, 400, 400), box(700, 500, 300, 400)])
    expect(spans).toHaveLength(1)
    expect(freeSpans(1000, S, 600, [box(0, 500, 490, 400), box(510, 500, 490, 400)])).toEqual([])
  })
  it('does not mind what is above its head', () => { expect(freeSpans(1000, S, 600, [box(0, 0, 1000, 600)])).toHaveLength(1) })
  it('never lets the body touch anything, for any arrangement', () => {
    let seed = 3
    const rnd = (n: number) => { seed = (seed * 16807) % 2147483647; return seed % n }
    for (let n = 0; n < 300; n++) {
      const things = Array.from({ length: rnd(7) }, () => box(rnd(1300), 400 + rnd(400), 40 + rnd(400), 20 + rnd(300)))
      for (const [a, b] of freeSpans(1400, S, 600, things)) for (const x of [a, (a + b) / 2, b]) for (const o of things) expect(touches(x, 600, o)).toBe(false)
    }
  })
  it('takes the closest stretch', () => {
    expect(nearest([[0, 100], [400, 500]], 90)).toEqual([0, 100])
    expect(nearest([[0, 100], [400, 500]], 300)).toEqual([400, 500])
    expect(nearest([], 5)).toBeNull()
  })
})
