import { describe, expect, it } from 'vitest'
import { arrive, carry, celebrate, delivered, drop, lift, newBrain, nudge, poke, step, type Brain, type Room } from '../src/buddies/brain'
import { daylight } from '../src/backgrounds/daylight'

const room = (o: Partial<Room> = {}): Room => ({ width: 1000, calm: false, rest: false, rand: () => 0.9, ...o })
const run = (b: Brain, r: Room, seconds: number) => { for (let i = 0; i < seconds * 60; i++) step(b, 1 / 60, r) }

describe('buddy', () => {
  it('stays home for a normal signal and shows it until it is dealt with', () => {
    const r = room(); const b = newBrain(0.8, r.width)
    arrive(b, 'normal', r); run(b, r, 20)
    expect(b.mood).toBe('deliver'); expect(b.x).toBe(800)
    delivered(b, r); expect(b.mood).toBe('idle')
  })
  it('runs to the middle for an urgent one, then walks back home', () => {
    const r = room(); const b = newBrain(0.9, r.width)
    arrive(b, 'urgent', r); run(b, r, 3)
    expect(b.mood).toBe('urgent'); expect(b.x).toBe(500)
    delivered(b, r); expect(b.mood).toBe('walk')
    run(b, r, 8); expect(b.x).toBeCloseTo(900); expect(b.mood).toBe('idle')
  })
  it('never moves by itself when motion is reduced', () => {
    const r = room({ calm: true }); const b = newBrain(0.9, r.width)
    run(b, r, 200); expect(b.x).toBe(900)
    arrive(b, 'urgent', r); run(b, r, 5); expect(b.x).toBe(900); expect(b.mood).toBe('urgent')
    lift(b); carry(b, 300, 200, r); drop(b, r); expect(b.y).toBe(0); expect(b.x).toBe(300)
  })
  it('goes for strolls and stays on the screen', () => {
    const r = room(); const b = newBrain(1, r.width); const seen = new Set<number>()
    for (let i = 0; i < 200; i++) { r.rand = () => (i % 7) / 7; run(b, r, 1); seen.add(Math.round(b.x)); expect(b.x).toBeGreaterThanOrEqual(0); expect(b.x).toBeLessThanOrEqual(1000) }
    expect(seen.size).toBeGreaterThan(10)
  })
  it('falls when dropped, lands on the floor and remembers the spot', () => {
    const r = room(); const b = newBrain(0.5, r.width)
    lift(b); carry(b, 250, 400, r); expect([b.x, b.y, b.mood]).toEqual([250, 400, 'dragged'])
    drop(b, r); run(b, r, 0.2); expect(b.y).toBeGreaterThan(0); expect(b.y).toBeLessThan(400)
    run(b, r, 3); expect(b.y).toBe(0); expect(b.home).toBe(0.25); expect(b.mood).toBe('idle')
  })
  it('keeps hold of a signal that lands while it is being carried about, or while it cheers or is poked', () => {
    const r = room(); const b = newBrain(0.5, r.width)
    lift(b); arrive(b, 'high', r); expect(b.mood).toBe('dragged')
    drop(b, r); run(b, r, 2); expect(b.mood).toBe('deliver')
    celebrate(b); expect(b.mood).toBe('celebrate'); run(b, r, 4); expect(b.mood).toBe('deliver')
    poke(b); run(b, r, 2); expect(b.mood).toBe('deliver')
  })
  it('naps when it is time to rest and wakes up after', () => {
    const r = room({ rest: true }); const b = newBrain(0.5, r.width)
    run(b, r, 5); expect(b.mood).toBe('sleep')
    arrive(b, 'urgent', r); expect(b.mood).toBe('urgent'); delivered(b, r)
    r.rest = false; run(b, r, 1); expect(b.mood).not.toBe('sleep')
  })
  it('comes back onto the screen when the window gets smaller', () => {
    const r = room(); const b = newBrain(0.9, r.width); r.width = 300; step(b, 1 / 60, r)
    expect(b.x).toBeLessThanOrEqual(300)
  })
  it('stops where it is when reduced motion is switched on', () => {
    const r = room(); const b = newBrain(0.9, r.width)
    arrive(b, 'urgent', r); step(b, 0.1, r)
    r.calm = true; step(b, 1 / 60, r)
    const x = b.x
    for (let i = 0; i < 60; i++) step(b, 1 / 60, r)
    expect(b.x).toBe(x); expect(b.mood).toBe('urgent')
    lift(b); carry(b, 400, 300, r); r.calm = false; drop(b, r); step(b, 1 / 60, r)
    r.calm = true; step(b, 1 / 60, r)
    expect(b.y).toBe(0)
  })
  it('keeps its place when the window shrinks and grows again', () => {
    const r = room({ width: 1240 }); const b = newBrain(0.86, r.width); const x = b.x
    r.width = 240; step(b, 1 / 60, r); expect(b.x).toBeCloseTo(0.86 * 240)
    r.width = 1240; step(b, 1 / 60, r); expect(b.x).toBeCloseTo(x)
    lift(b); r.width = 300; carry(b, 900, 50, r); drop(b, r)
    expect(b.x).toBe(300); expect(b.home).toBe(1)
  })
  it('moves with the arrow keys', () => { const r = room(); const b = newBrain(0.5, r.width); nudge(b, -40, r); expect(b.x).toBe(460); expect(b.home).toBe(0.46) })
})

describe('daylight', () => {
  it('knows noon from midnight and glows at both ends of the day', () => {
    expect(daylight(12).day).toBeCloseTo(1); expect(daylight(0).night).toBeCloseTo(1); expect(daylight(23.5).night).toBeCloseTo(1)
    expect(daylight(6.6).glow).toBeGreaterThan(0.9); expect(daylight(19).glow).toBeGreaterThan(0.9); expect(daylight(12).glow).toBeLessThan(0.05)
  })
})
