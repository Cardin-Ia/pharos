import sharp from 'sharp'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { ACTS, arrive, newBrain, perform, step, type Act, type Mood, type Room } from '../src/buddies/brain'
import { ACT_CLIPS, ACT_FRAMES, ACT_ORDER, ACT_START, actClip, actFrame, CELLS, CLIPS, clipOf, COLUMNS, frameOf, FRAMES, isMoreClip, MORE_CLIPS, MORE_FRAMES, MORE_ORDER, MORE_START, moreFrame, ORDER, START } from '../src/buddies/clips'
import faces from '../src/buddies/faces.json'
import { feel, newPose, said, stance, type Pose } from '../src/buddies/pose'

const file = (name: string) => readFileSync(fileURLToPath(new URL(`../public/buddies/${name}`, import.meta.url)))
/** Width and height from a PNG's own header. */
const size = (name: string) => { const b = file(name); return [b.readUInt32BE(16), b.readUInt32BE(20)] }
const BUDDIES = ['wick', 'gus', 'pinch', 'bob', 'wisp'] as const
const ALL_BUDDIES = ['wick', 'gus', 'pinch', 'bob', 'otto', 'pip', 'finn', 'mochi', 'pearl', 'rusty', 'skipper', 'nova', 'inky', 'pebble', 'echo', 'barnaby', 'wisp'] as const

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

describe('acts', () => {
  const calm = (o: Partial<Room> = {}): Room => ({ width: 1000, calm: true, rest: false, rand: () => 0.9, ...o })
  it('have a clip for each, except looking about, which is only the eyes', () => {
    for (const act of Object.keys(ACTS) as Act[]) for (const dir of ['left', 'right', 'up']) {
      const c = actClip({ mood: 'act', act, dir, night: false })
      if (act === 'look') expect(c).toBeNull()
      else if (isMoreClip(c)) expect(MORE_CLIPS[c], act).toBeDefined()
      else expect(ACT_CLIPS[c!], act).toBeDefined()
    }
    expect(actClip({ mood: 'sleep', act: null, dir: 'up', night: true })).toBe('dream')
    expect(actClip({ mood: 'sleep', act: null, dir: 'up', night: false })).toBeNull()
    expect(actClip({ mood: 'walk', act: 'wave', dir: 'up', night: true })).toBeNull()
    expect(clipOf('act', false)).toBe('idle')
  })
  it('never ask for a picture outside their clip, show all of them, and stand still when nothing may move', () => {
    for (const c of ACT_ORDER) {
      const seen = new Set(Array.from({ length: 3000 }, (_, i) => actFrame(c, i * 0.01, false)))
      expect([...seen].sort((a, b) => a - b), c).toEqual(Array.from({ length: ACT_CLIPS[c].n }, (_, i) => i))
      const rest = new Set([0, 1, 2.3, 9].map((t) => actFrame(c, t, true)))
      expect(rest.size).toBe(1); expect([...rest][0]).toBeLessThan(ACT_CLIPS[c].n)
    }
    for (const c of MORE_ORDER) {
      const seen = new Set(Array.from({ length: 3000 }, (_, i) => moreFrame(c, i * 0.01, false)))
      expect([...seen].sort((a, b) => a - b), c).toEqual(Array.from({ length: MORE_CLIPS[c].n }, (_, i) => i))
      const rest = new Set([0, 1, 2.3, 9].map((t) => moreFrame(c, t, true)))
      expect(rest.size).toBe(1); expect([...rest][0]).toBeLessThan(MORE_CLIPS[c].n)
    }
  })
  it.each(BUDDIES)('%s has a picture and a face for every frame of them', (id) => {
    expect(size(`${id}.acts.png`)).toEqual([CELLS * COLUMNS, CELLS * Math.ceil(ACT_FRAMES / COLUMNS)])
    expect(faces[id].acts).toHaveLength(ACT_FRAMES)
    for (const c of ['pointSide', 'pointUp', 'wave', 'think', 'read', 'sit', 'peek', 'listen', 'umbrella'] as const) for (let i = 0; i < ACT_CLIPS[c].n; i++) expect(faces[id].acts[ACT_START[c] + i]!.eyes.filter(Boolean), `${c} ${i}`).toHaveLength(2)
    expect(file(`${id}.acts.png`).length).toBeLessThan(40_000)
  })
  it.each(ALL_BUDDIES)('%s has a .more.png sheet and face data for all extra animations', (id) => {
    expect(size(`${id}.more.png`)).toEqual([CELLS * COLUMNS, CELLS * Math.ceil(MORE_FRAMES / COLUMNS)])
    expect((faces[id] as { more?: unknown[] }).more).toHaveLength(MORE_FRAMES)
    for (const c of ['embarrassed', 'proud', 'confused', 'suspicious', 'wakeup', 'snore', 'gaming'] as const) expect(MORE_CLIPS[c]).toBeDefined()
    expect(file(`${id}.more.png`).length).toBeLessThan(40_000)
  })
  it('shows the pose at once and without movement when motion is reduced', () => {
    for (const act of Object.keys(ACTS) as Act[]) {
      const b = newBrain(0.5, 1000), p = newPose(), r = calm()
      const shot = (q: Pose) => JSON.stringify([q.do, q.look, q.eyes, said(q), stance(q, true)])
      perform(b, act, { seconds: 60 }); step(b, 0.1, r); feel(p, b, 0.1, true, { x: 0, y: 0 })
      expect(p.do[act]).toBe(1)
      const first = shot(p)
      for (let i = 0; i < 40; i++) { step(b, 0.1, r); feel(p, b, 0.1, true, { x: 0, y: 0 }) }
      expect(shot(p), act).toBe(first); expect(b.x).toBe(500)
    }
  })
  it('goes from one act to the next without a jump', () => {
    const b = newBrain(0.5, 1000), p = newPose(), r = calm({ calm: false })
    perform(b, 'wave')
    for (let i = 0; i < 60; i++) { step(b, 1 / 60, r); feel(p, b, 1 / 60, false, { x: 0, y: 0 }) }
    expect(p.do.wave).toBeGreaterThan(0.95)
    perform(b, 'think'); step(b, 1 / 60, r); feel(p, b, 1 / 60, false, { x: 0, y: 0 })
    expect(p.do.wave).toBeGreaterThan(0.7); expect(p.do.think).toBeLessThan(0.3)
  })
})

it.each(ALL_BUDDIES)('%s keeps every roll, hammer and faint frame inside its cell', async id => {
  for (const clip of ['roll', 'hammer', 'faint'] as const) {
    const sheet = clip === 'faint' ? 'gestures' : 'more'
    const start = clip === 'faint' ? ACT_START.faint : MORE_START[clip]
    const count = clip === 'faint' ? ACT_CLIPS.faint.n : MORE_CLIPS[clip].n
    const { data, info } = await sharp(file(`${id}.${sheet}.png`)).ensureAlpha().extractChannel('alpha').raw().toBuffer({ resolveWithObject: true })
    for (let i = 0; i < count; i++) {
      const x = (start + i) % COLUMNS * CELLS
      const y = Math.floor((start + i) / COLUMNS) * CELLS
      const alpha = (dx: number, dy: number) => data[(y + dy) * info.width + x + dx]!
      let edge = 0
      for (let j = 0; j < CELLS; j++) edge = Math.max(edge, alpha(j, 0), alpha(j, CELLS - 1), alpha(0, j), alpha(CELLS - 1, j))
      expect(edge, `${id} ${clip} frame ${i}`).toBe(0)
    }
  }
})
