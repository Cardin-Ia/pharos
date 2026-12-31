import { describe, expect, it } from 'vitest'
import { clockSeat, headsUp, inView, PEEK, peekOver, seatOn, type Scene } from '../src/buddies/heads-up'
import { BODY_IN, FEET, type Box } from '../src/buddies/space'

const box = (left: number, top: number, w: number, h: number): Box => ({ left, top, right: left + w, bottom: top + h })
const S = 200
const view = { width: 1400, height: 900 }
const floor = view.height + 14 - S
const scene = (widget: Box, things: Box[] = [], o: Partial<Scene> = {}): Scene => ({ widget, view, size: S, floor, things: [widget, ...things], ...o })
/** Whether the part of the body above `bottom` covers any of a box. */
const covers = (p: { x: number; y: number }, o: Box, bottom = BODY_IN.bottom) => p.x + S * BODY_IN.left < o.right && p.x + S * BODY_IN.right > o.left && p.y + S * BODY_IN.top < o.bottom && p.y + S * bottom > o.top
const inside = (p: { x: number; y: number }) => p.x + S * BODY_IN.left >= 0 && p.x + S * BODY_IN.right <= view.width && p.y + S * BODY_IN.top >= 0

describe('pointing at a widget', () => {
  it('stands below and points up', () => {
    const w = box(500, 300, 400, 250)
    const s = headsUp(scene(w))!
    expect(s).toMatchObject({ how: 'point', dir: 'up', y: floor })
    expect(s.x + S / 2).toBeGreaterThan(w.left); expect(s.x + S / 2).toBeLessThan(w.right)
    expect(s.to.y).toBe(w.bottom); expect(s.from.y).toBeGreaterThan(s.to.y)
  })
  it('stands beside one that reaches the floor, on the side where there is room', () => {
    expect(headsUp(scene(box(600, 400, 300, 480), [], { x: 100 }))).toMatchObject({ how: 'point', dir: 'right' })
    expect(headsUp(scene(box(600, 400, 300, 480), [], { x: 1100 }))).toMatchObject({ how: 'point', dir: 'left' })
    expect(headsUp(scene(box(20, 400, 300, 480), [], { x: 1100 }))).toMatchObject({ dir: 'left' })
    const s = headsUp(scene(box(600, 400, 300, 480), [box(0, 500, 590, 400)]))!
    expect(s.dir).toBe('left'); expect(s.to.x).toBe(900); expect(s.from.x).toBeGreaterThan(900)
  })
  it('does not walk further than it has to', () => { const s = headsUp(scene(box(300, 200, 800, 350), [], { x: 420 }))!; expect(Math.abs(s.x - 420)).toBeLessThan(200) })
  it('sits on it when the floor is taken', () => {
    const w = box(500, 400, 400, 300)
    const full = box(0, 720, 1400, 180)
    const s = headsUp(scene(w, [full]))!
    expect(s).toMatchObject({ how: 'sit', dir: null, y: 400 - S * FEET })
    expect(covers(s, w, FEET)).toBe(false)
  })
  it('sits on it when the only free floor is far away', () => { expect(headsUp(scene(box(60, 300, 300, 200), [box(0, 720, 1150, 180)]))!.how).toBe('sit') })
  it('gives up when there is no room, or the widget is out of sight', () => {
    const w = box(500, 400, 400, 300)
    expect(headsUp(scene(w, [box(0, 720, 1400, 180), box(0, 0, 1400, 390)]))).toBeNull()
    for (const gone of [box(500, 1000, 400, 300), box(500, -400, 400, 300), box(-500, 100, 400, 300), box(500, 400, 0, 0), box(NaN, 0, 10, 10)]) expect(headsUp(scene(gone))).toBeNull()
  })
  it('points at the part that can be seen', () => {
    const s = headsUp(scene(box(500, -200, 400, 700)))!
    expect(s.to.y).toBe(500)
    expect(inView(box(-50, 10, 100, 100), view)).toEqual({ left: 0, top: 10, right: 50, bottom: 110 })
  })
  it('never covers anything and stays on the screen, for any arrangement', () => {
    let seed = 11
    const rnd = (n: number) => { seed = (seed * 16807) % 2147483647; return seed % n }
    const count = { point: 0, sit: 0, none: 0, peek: 0 }
    for (let n = 0; n < 600; n++) {
      const things = Array.from({ length: rnd(9) }, () => box(rnd(1300), rnd(800), 80 + rnd(400), 60 + rnd(300)))
      if (n % 3 === 0) things.push(box(0, 780, 1400, 120))
      const s = scene(box(rnd(1200), rnd(800), 150 + rnd(400), 100 + rnd(300)), things, { x: rnd(1200), who: (['wick', 'gus', 'pinch', 'bob'] as const)[rnd(4)] })
      const p = headsUp(s)
      if (!p) count.none++
      else {
        count[p.how]++
        expect(inside(p)).toBe(true)
        for (const t of s.things) expect(covers(p, t, p.how === 'sit' ? FEET : BODY_IN.bottom)).toBe(false)
        if (p.dir === 'left') expect(p.to.x).toBeLessThanOrEqual(p.x + S / 2)
        if (p.dir === 'right') expect(p.to.x).toBeGreaterThanOrEqual(p.x + S / 2)
      }
      const q = peekOver(s)
      if (q) { count.peek++; expect(inside(q)).toBe(true); for (const t of s.things) expect(covers(q, t, PEEK)).toBe(false) }
    }
    for (const c of Object.values(count)) expect(c).toBeGreaterThan(20)
  })
})

describe('sitting on a widget and peeking over it', () => {
  it('keeps both feet on the edge', () => {
    const w = box(500, 400, 400, 300)
    for (const x of [0, 700, 1300]) { const s = seatOn(scene(w, [], { x }))!; expect(s.x + S * 0.3).toBeGreaterThanOrEqual(w.left); expect(s.x + S * 0.7).toBeLessThanOrEqual(w.right) }
    expect(seatOn(scene(box(500, 400, 60, 300)))).toBeNull()
  })
  it('needs room above', () => {
    expect(seatOn(scene(box(500, 60, 400, 300)))).toBeNull()
    expect(peekOver(scene(box(500, 60, 400, 300)))).toBeNull()
    // Too low for a whole buddy, but enough for a head.
    expect(seatOn(scene(box(500, 140, 400, 300)))).toBeNull()
    expect(peekOver(scene(box(500, 140, 400, 300)))).toMatchObject({ y: 140 - S * PEEK, clip: 'inset(0 0 30% 0)' })
  })
  it('moves along when something else is there', () => {
    const w = box(300, 400, 800, 300)
    const s = seatOn(scene(w, [box(900, 200, 300, 190)], { x: 950 }))!
    expect(s.x + S * BODY_IN.right).toBeLessThanOrEqual(900)
  })
})

describe('sitting on clock numbers', () => {
  it('seats right above the digit ink and clips below the feet so time stays clear', () => {
    const digit = box(300, 360, 260, 220)
    const s = 120
    const p = clockSeat(digit, view, s, [digit])!
    expect(p).not.toBeNull()
    expect(p.y + s * FEET).toBeCloseTo(digit.top)
    expect(p.clip).toContain('inset(-30% -30%')
    expect(p.x + s * BODY_IN.left).toBeGreaterThanOrEqual(0)
    expect(p.x + s * BODY_IN.right).toBeLessThanOrEqual(view.width)
  })
  it('returns null when the clock is too close to the top or blocked by text', () => {
    const high = box(300, 60, 260, 200)
    expect(clockSeat(high, view, 120, [high])).toBeNull()
    const mid = box(300, 360, 260, 220)
    const header = box(0, 200, 1400, 140)
    expect(clockSeat(mid, view, 120, [mid, header])).toBeNull()
  })
})
