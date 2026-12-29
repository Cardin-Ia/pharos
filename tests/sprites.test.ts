import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { arrive, newBrain, step, type Mood, type Room } from '../src/buddies/brain'
import { CELLS, CLIPS, clipOf, COLUMNS, frameOf, FRAMES, ORDER, START } from '../src/buddies/clips'
import faces from '../src/buddies/faces.json'
import { feel, newPose } from '../src/buddies/pose'

const file = (name: string) => readFileSync(fileURLToPath(new URL(`../public/buddies/${name}`, import.meta.url)))
/** Width and height from a PNG's own header. */
const size = (name: string) => { const b = file(name); return [b.readUInt32BE(16), b.readUInt32BE(20)] }
const BUDDIES = ['wick', 'gus', 'pinch', 'bob'] as const

describe('sprite clips', () => {
  it('never asks for a picture outside its clip, however long it runs', () => {
    for (const clip of ORDER) for (const still of [true, false]) for (let i = 0; i < 400; i++) {
      const f = frameOf(clip, i * 0.037, i * 0.11, still)
      expect(Number.isInteger(f) && f >= 0 && f < CLIPS[clip].n, `${clip} ${i}`).toBe(true)
    }
  })

  it('shows every picture of a moving clip', () => {
    for (const clip of ORDER) {
      const seen = new Set(Array.from({ length: 2000 }, (_, i) => frameOf(clip, i * 0.01, i * 0.01, false)))
      expect(seen.size, clip).toBe(CLIPS[clip].n)
    }
  })

  it('swings back without repeating the ends', () => {
    const { n, fps } = CLIPS.idle
    expect(Array.from({ length: 2 * n - 1 }, (_, i) => frameOf('idle', (i + 0.5) / fps, 0, false))).toEqual([0, 1, 2, 3, 4, 3, 2, 1, 0])
    expect(n).toBe(5)
  })

  it('plays a poke once and then holds the last picture', () => {
    expect(frameOf('poke', 0, 0, false)).toBe(0)
    expect(frameOf('poke', 60, 0, false)).toBe(CLIPS.poke.n - 1)
  })

  it('stands still when nothing may move', () => {
    for (const clip of ORDER) expect(new Set([0, 1, 2.3, 9].map((t) => frameOf(clip, t, t, true))).size).toBe(1)
  })

  it('walks with the feet and not with the clock', () => {
    expect(frameOf('walk', 1, 0.5, false)).toBe(frameOf('walk', 99, 3.5, false))
    expect(frameOf('walk', 1, 0.5, false)).not.toBe(frameOf('walk', 1, 0.75, false))
  })

  it('has a clip for every mood', () => {
    const moods: Mood[] = ['idle', 'walk', 'deliver', 'urgent', 'celebrate', 'sleep', 'dragged', 'fall', 'poked']
    for (const m of moods) for (const moving of [true, false]) expect(CLIPS[clipOf(m, moving)], m).toBeDefined()
    expect(clipOf('urgent', true)).toBe('run')
    expect(clipOf('urgent', false)).toBe('urgent')
  })
})

describe('sprite sheets', () => {
  it.each(BUDDIES)('%s has a picture and a face for every frame', (id) => {
    expect(size(`${id}.sheet.png`)).toEqual([CELLS * COLUMNS, CELLS * Math.ceil(FRAMES / COLUMNS)])
    expect(faces[id].faces).toHaveLength(FRAMES)
    // Facing you it needs both eyes, or it would look at you with an empty head.
    for (const clip of ['idle', 'hold', 'urgent'] as const) for (let i = 0; i < CLIPS[clip].n; i++) expect(faces[id].faces[START[clip] + i]!.eyes.filter(Boolean), `${clip} ${i}`).toHaveLength(2)
    for (const v of faces[id].held) expect(v > 0 && v < CELLS).toBe(true)
  })

  it('stays small enough for a phone', () => {
    for (const id of BUDDIES) expect(file(`${id}.sheet.png`).length).toBeLessThan(30_000)
  })
})

it('feels nothing move when calm, and still changes its face', () => {
  const room: Room = { width: 1000, calm: true, rest: false, rand: () => 0.9 }
  const b = newBrain(0.5, 1000)
  const p = newPose()
  arrive(b, 'urgent', room)
  for (let i = 0; i < 30; i++) { step(b, 0.1, room); feel(p, b, 0.1, true, { x: 0, y: 0 }) }
  expect(p.t).toBe(0)
  expect(p.carrying).toBe(1)
  expect(p.stride).toBe(0)
})
