import { describe, expect, it } from 'vitest'
import { ACTS, arrive, carry, celebrate, chat, cheer, CHEERS, delivered, drop, fidget, gentleThrow, leapTo, lift, newBrain, nudge, perform, pointAt, poke, rest, rise, sit, step, THROW_CAP, THROW_SCALE, walkTo, type Act, type Brain, type Room } from '../src/buddies/brain'
import { newPose, stance } from '../src/buddies/pose'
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
  it('throws gently in an arc, squashes on landing, and never leaves the screen', () => {
    const r = room({ width: 500, ceiling: 320 }); const b = newBrain(0.5, r.width)
    lift(b); carry(b, 100, 900, r); expect(b.y).toBe(320)
    carry(b, 100, 120, r)
    const v = gentleThrow(2000, -2000, 'active', false)
    expect(v.x).toBeCloseTo(THROW_CAP.x * THROW_SCALE.active)
    expect(v.y).toBeCloseTo(-THROW_CAP.up * THROW_SCALE.active)
    drop(b, r, { x: v.x, y: -v.y })
    let apex = 0, maxThud = 0
    for (let i = 0; i < 180; i++) {
      step(b, 1 / 60, r)
      expect(b.x).toBeGreaterThanOrEqual(0); expect(b.x).toBeLessThanOrEqual(500)
      expect(b.y).toBeGreaterThanOrEqual(0); expect(b.y).toBeLessThanOrEqual(320)
      apex = Math.max(apex, b.y)
      maxThud = Math.max(maxThud, b.thud)
    }
    expect(apex).toBeGreaterThan(150)
    expect(maxThud).toBeGreaterThan(0.3)
    expect(b.y).toBe(0); expect(b.vx).toBe(0); expect(b.vy).toBe(0)
    expect(b.home).toBeCloseTo(b.x / 500)
    expect(['idle', 'act']).toContain(b.mood)
  })
  it('scales gentle throw by movement setting and stays still with reduced motion', () => {
    const calmV = gentleThrow(900, -900, 'energetic', true)
    const stillV = gentleThrow(900, -900, 'still', false)
    const relaxedV = gentleThrow(900, -900, 'relaxed', false)
    const activeV = gentleThrow(900, -900, 'active', false)
    const energeticV = gentleThrow(900, -900, 'energetic', false)
    expect(calmV).toEqual({ x: 0, y: 0 })
    expect(stillV).toEqual({ x: 0, y: 0 })
    expect(relaxedV.x).toBeLessThan(activeV.x)
    expect(activeV.x).toBeLessThan(energeticV.x)

    const p = newPose(); p.thud = 0.5
    expect(stance(p, false).tall).toBeLessThan(1)
    expect(stance(p, false).wide).toBeGreaterThan(1)
    expect(stance(p, true).tall).toBeCloseTo(1)
    expect(stance(p, true).wide).toBeCloseTo(1)

    const r = room({ still: true }); const b = newBrain(0.5, r.width)
    lift(b); carry(b, 300, 120, r); drop(b, r, { x: 400, y: 300 }); run(b, r, 2)
    expect(b.x).toBe(300); expect(b.y).toBe(0)
    const cr = room({ calm: true }); const cb = newBrain(0.5, cr.width)
    lift(cb); carry(cb, 300, 120, cr); drop(cb, cr, { x: 400, y: 300 })
    expect([cb.x, cb.y, cb.thud]).toEqual([300, 0, 0])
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
    expect(b.y).toBe(0); expect(b.thud).toBe(0)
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

describe('what a buddy can act out', () => {
  it('plays an act for as long as it lasts and then stands about again', () => {
    for (const act of Object.keys(ACTS) as Act[]) {
      const r = room({ hush: true }); const b = newBrain(0.5, r.width)
      expect(perform(b, act)).toBe(true); run(b, r, 0.5); expect([b.mood, b.act]).toEqual(['act', act])
      run(b, r, 12); expect(b.mood).toBe(act === 'sit' || act === 'peek' ? 'act' : 'idle')
      rise(b, r); expect(b.mood).toBe('idle')
    }
  })
  it('turns to where it points, and keeps pointing until told to stop', () => {
    const r = room(); const b = newBrain(0.9, r.width)
    pointAt(b, 'right'); run(b, r, 30); expect(b.act).toBe('point'); expect(b.face).toBeGreaterThan(0.3)
    pointAt(b, 'left'); run(b, r, 1); expect(b.face).toBeLessThan(-0.3)
    rest(b, r); expect(b.mood).toBe('idle')
    pointAt(b, 'up', 2); run(b, r, 2.1); expect(b.act).toBeNull()
  })
  it('walks somewhere first and does it there', () => {
    const r = room(); const b = newBrain(0.2, r.width)
    walkTo(b, 500, r, { act: 'point', dir: 'left' }); run(b, r, 2); expect(b.mood).toBe('walk')
    run(b, r, 4); expect(b.x).toBe(500); expect([b.act, b.dir]).toEqual(['point', 'left'])
    walkTo(b, 5000, r); run(b, r, 12); expect(b.x).toBe(1000)
  })
  it('jumps onto a widget, sits there through a cheer, and comes down again', () => {
    const r = room({ from: 0, to: 300 }); const b = newBrain(0.2, r.width)
    leapTo(b, 700, 400, r, { act: 'sit' })
    let top = 0
    for (let i = 0; i < 90; i++) { step(b, 1 / 60, r); top = Math.max(top, b.y) }
    expect(top).toBeGreaterThan(410)
    // The free stretches of the floor do not pull it off its seat.
    expect([b.x, b.y, b.act]).toEqual([700, 400, 'sit'])
    cheer(b, 'twirl'); run(b, r, 1); expect(b.act).toBe('twirl'); run(b, r, 3); expect(b.act).toBe('sit')
    celebrate(b); run(b, r, 4); expect([b.act, b.y]).toEqual(['sit', 400])
    rise(b, r); expect(b.mood).toBe('leap'); run(b, r, 2); expect(b.y).toBe(0); expect(b.x).toBeLessThanOrEqual(300); expect(b.seat).toBe(false)
  })
  it('brings a signal from where it sits and never runs through the air', () => {
    const r = room(); const b = newBrain(0.2, r.width)
    leapTo(b, 700, 400, r, { act: 'sit' }); run(b, r, 2)
    arrive(b, 'urgent', r); run(b, r, 2); expect([b.mood, b.x, b.y]).toEqual(['urgent', 700, 400])
    delivered(b, r); expect(b.act).toBe('sit')
    lift(b); drop(b, r); run(b, r, 3); expect(b.y).toBe(0); expect(b.act).not.toBe('sit')
  })
  it('naps on its seat and sits up again', () => {
    const r = room(); const b = newBrain(0.5, r.width)
    sit(b); r.rest = true; run(b, r, 3); expect(b.mood).toBe('sleep')
    r.rest = false; run(b, r, 0.1); expect(b.act).toBe('sit')
  })
  it('is where it should be at once when motion is reduced', () => {
    const r = room({ calm: true }); const b = newBrain(0.2, r.width)
    leapTo(b, 700, 400, r, { act: 'peek' }); expect([b.x, b.y, b.act]).toEqual([700, 400, 'peek'])
    walkTo(b, 100, r, { act: 'point', dir: 'up' }); step(b, 1 / 60, r); expect([b.x, b.y, b.act]).toEqual([100, 0, 'point'])
    run(b, r, 100); expect(b.x).toBe(100)
  })
  it('gets dizzy from many pokes and forgives after a while', () => {
    const r = room({ hush: true }); const b = newBrain(0.5, r.width)
    for (let i = 0; i < 4; i++) { poke(b); expect(b.mood).toBe('poked'); run(b, r, 0.3) }
    poke(b); expect([b.act, b.pokes]).toEqual(['dizzy', 5])
    run(b, r, 6); poke(b); expect([b.mood, b.pokes]).toEqual(['poked', 1])
  })
  it('does nothing of the kind while it is held or in the air', () => {
    const r = room(); const b = newBrain(0.5, r.width)
    lift(b); expect(perform(b, 'wave')).toBe(false); expect(walkTo(b, 3, r)).toBe(false); expect(leapTo(b, 3, 3, r)).toBe(false); cheer(b, 'dance'); expect(b.mood).toBe('dragged')
  })
  it('keeps itself busy, but not while somebody concentrates or motion is reduced', () => {
    const seen = new Set<string>()
    const live = (o: Partial<Room>) => { seen.clear(); let i = 0; const r = room({ rand: () => (++i * 0.37) % 1, ...o }); const b = newBrain(0.5, r.width); for (let k = 0; k < 300; k++) { run(b, r, 1); seen.add(b.act ?? b.mood) } }
    live({}); expect(seen.size).toBeGreaterThan(4); expect(seen).toContain('walk')
    for (const o of [{ hush: true }, { calm: true }]) { live(o); expect([...seen]).toEqual(['idle']) }
  })
  it('answers to the weather, music and the night', () => {
    const can = (o: Partial<Room>) => { let i = 0; const r = room({ ...o, rand: () => (i++ % 40) / 40 }); return new Set(Array.from({ length: 40 }, () => fidget(r))) }
    expect(can({ air: 'rain' })).toContain('umbrella'); expect(can({ air: 'cold' })).toContain('shiver'); expect(can({ music: true })).toContain('listen'); expect(can({ night: true })).toContain('sleepy')
    for (const a of ['umbrella', 'shiver', 'listen', 'sleepy', 'point', 'sit', 'worry'] as const) expect(can({})).not.toContain(a)
  })
  it('has several ways to cheer, and moves its mouth only while it talks', () => {
    expect(CHEERS.length).toBeGreaterThanOrEqual(4)
    const r = room({ hush: true }); const b = newBrain(0.5, r.width)
    chat(b, 'Hello there.'); expect(b.talk).toBeGreaterThan(0.5); run(b, r, 5); expect(b.talk).toBe(0)
  })
  it('plays wakeup when leaving sleep unless calm or still', () => {
    const resting = room({ rest: true }), awake = room({ rest: false })
    const b = newBrain(0.5, awake.width)
    run(b, resting, 3); expect(b.mood).toBe('sleep')
    step(b, 0.1, awake); expect([b.mood, b.act]).toEqual(['act', 'wakeup'])

    const bCalm = newBrain(0.5, awake.width)
    run(bCalm, resting, 3); expect(bCalm.mood).toBe('sleep')
    step(bCalm, 0.1, room({ rest: false, calm: true })); expect(bCalm.mood).toBe('idle')

    const bStill = newBrain(0.5, awake.width)
    run(bStill, resting, 3); expect(bStill.mood).toBe('sleep')
    step(bStill, 0.1, room({ rest: false, still: true })); expect(bStill.mood).toBe('idle')
  })
  it('includes confused, suspicious, gaming, and night snore in fidgets', () => {
    const can = (o: Partial<Room>) => { let i = 0; const r = room({ ...o, rand: () => (i++ % 40) / 40 }); return new Set(Array.from({ length: 40 }, () => fidget(r))) }
    const day = can({})
    expect(day).toContain('confused')
    expect(day).toContain('suspicious')
    expect(day).toContain('gaming')
    expect(day).not.toContain('snore')
    expect(can({ night: true })).toContain('snore')
  })
})

describe('daylight', () => {
  it('knows noon from midnight and glows at both ends of the day', () => {
    expect(daylight(12).day).toBeCloseTo(1); expect(daylight(0).night).toBeCloseTo(1); expect(daylight(23.5).night).toBeCloseTo(1)
    expect(daylight(6.6).glow).toBeGreaterThan(0.9); expect(daylight(19).glow).toBeGreaterThan(0.9); expect(daylight(12).glow).toBeLessThan(0.05)
  })
})
