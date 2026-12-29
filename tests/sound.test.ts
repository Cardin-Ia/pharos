import { describe, expect, it } from 'vitest'
import { lengthOf, SOUNDS } from '../src/core/sound'
import { cueFor, mayPlay, seaWanted, type Scene } from '../src/sound/cues'
import { defaults } from '../src/store/settings'

const still: Scene = { cheer: 0, timer: null, open: false }
const work = { id: 'a', kind: 'work' as const, label: '', total: 1, endsAt: 9e15 }

describe('the sounds', () => {
  it('are all soft: no harsh waves, nothing high, no hard start, none too loud', () => {
    for (const [id, s] of Object.entries(SOUNDS)) for (const p of s.parts) {
      expect(['sine', 'triangle', 'noise'], id).toContain(p.w)
      expect(Math.max(p.f, p.to ?? 0), id).toBeLessThanOrEqual(2400)
      expect(p.in ?? 0.012, id).toBeGreaterThanOrEqual(0.004)
      expect(p.gain ?? 1, id).toBeLessThanOrEqual(1)
    }
  })
  it('are short, and the ones for a press are over at once', () => {
    for (const [id, s] of Object.entries(SOUNDS)) expect(lengthOf(s), id).toBeLessThanOrEqual(2.8)
    for (const id of ['key', 'open', 'close', 'tick']) expect(lengthOf(SOUNDS[id]!), id).toBeLessThanOrEqual(0.4)
  })
  it('still have every one that a button or a source was given', () => {
    for (const id of ['lamp', 'bell', 'horn', 'drop', 'knock', 'alarm', 'hooray']) expect(SOUNDS[id]).toBeTruthy()
  })
})

describe('when one plays', () => {
  it('goes by what just happened', () => {
    expect(cueFor(still, { ...still, cheer: 1 })).toEqual(['done', 'tick'])
    expect(cueFor(still, { ...still, timer: work })).toEqual(['focus', 'wave'])
    expect(cueFor(still, { ...still, open: true })).toEqual(['panels', 'open']); expect(cueFor({ ...still, open: true }, still)).toEqual(['panels', 'close'])
    // A break or a plain timer starts without one, and so does going on after a pause. The end is announced by the signal.
    expect(cueFor(still, { ...still, timer: { ...work, kind: 'break' } })).toBeNull()
    expect(cueFor({ ...still, timer: { ...work, endsAt: undefined, left: 5 } }, { ...still, timer: work })).toBeNull()
    expect(cueFor({ ...still, timer: work }, still)).toBeNull(); expect(cueFor(still, still)).toBeNull()
  })
  it('is off at first, and each group can be switched', () => {
    const noon = new Date(2026, 5, 1, 12), on = { ...defaults, sound: { on: true, volume: 0.5 } }
    expect(mayPlay(defaults, 'done', noon)).toBe(false); expect(mayPlay(on, 'done', noon)).toBe(true)
    expect(mayPlay({ ...on, sounds: { ...on.sounds, done: false } }, 'done', noon)).toBe(false)
    expect(mayPlay({ ...on, dnd: true }, 'done', noon)).toBe(false); expect(mayPlay(on, 'done', new Date(2026, 5, 1, 3))).toBe(false)
  })
  it('the sea is only there while a focus block runs, and stops when hidden, muted or paused', () => {
    const s = { ...defaults, sound: { on: true, volume: 0.5 }, sounds: { ...defaults.sounds, sea: true } }
    expect(seaWanted(s, work, false)).toBe(true); expect(seaWanted(s, work, true)).toBe(false); expect(seaWanted(s, null, false)).toBe(false)
    expect(seaWanted(s, { ...work, endsAt: undefined }, false)).toBe(false); expect(seaWanted(s, { ...work, kind: 'break' }, false)).toBe(false)
    expect(seaWanted({ ...s, sound: { on: false, volume: 0.5 } }, work, false)).toBe(false); expect(seaWanted({ ...s, sound: { on: true, volume: 0 } }, work, false)).toBe(false)
    expect(seaWanted({ ...s, sounds: defaults.sounds }, work, false)).toBe(false)
  })
})
