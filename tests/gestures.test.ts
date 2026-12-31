import { gestureRoom } from '../src/crew/places'
import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { ACT_CLIPS, ACT_START, actFrame, CELLS, COLUMNS, GESTURE_FRAMES } from '../src/buddies/clips'
import { durations, gesture, gestures } from '../src/buddies/gestures'
import { BUDDIES } from '../src/buddies/list'
import marks from '../src/buddies/gestureFaces.json'
import { newMate, step } from '../src/crew/move'
import { play } from '../src/crew/scenes'

describe('crew gestures', () => {
  it.each(gestures)('%s starts and finishes at rest, with a full set of pixel frames', name => {
    const seconds = durations[name]
    const { n, fps } = ACT_CLIPS[name]
    const poses = new Set<string>()
    for (let i = 0; i < n; i++) {
      const t = i / fps
      expect(actFrame(name, t + .001, false)).toBe(i)
      expect(actFrame(name, t, true)).toBe(0)
      const { near, far, ...body } = gesture(name, t)
      if (!i || i === n - 1) expect(Object.values(body).every(v => v === 0)).toBe(true)
      if (body.reach > .9) poses.add(JSON.stringify([near, far, body]))
    }
    expect((n - 1) / fps).toBe(seconds)
    expect(poses.size).toBeGreaterThan(3)
  })

  it.each(BUDDIES)('$name has a complete gesture sheet and matching face positions', ({ id }) => {
    const png = readFileSync(fileURLToPath(new URL('../public/buddies/' + id + '.gestures.png', import.meta.url)))
    expect(png.readUInt32BE(16)).toBe(COLUMNS * CELLS)
    expect(png.readUInt32BE(20)).toBe(Math.ceil(GESTURE_FRAMES / COLUMNS) * CELLS)
    expect(marks[id]).toHaveLength(GESTURE_FRAMES)
    for (const name of gestures) {
      const start = ACT_START[name]
      const frames = marks[id].slice(start, start + ACT_CLIPS[name].n)
      expect(new Set(frames.map(f => JSON.stringify(f))).size, name).toBeGreaterThan(3)
    }
  })

  it.each([
    ['catch', 'highFive', 'highFive'], ['fight', 'hug', 'hug'],
    ['trade', 'handshake', 'handshake'], ['chat', 'whisper', 'hearSecret'],
  ] as const)('%s waits for both partners on a phone ledge', (tone, first, second) => {
    const ledge = { id: 'deck', x0: 38, x1: 352, y: 720 }
    const a = newMate('bob', 270, ledge, 76), b = newMate('wisp', 50, ledge, 76)
    expect(play(tone, [a, b], { ledge, ledges: [ledge], put: () => {}, rand: () => .5, talk: [], chatty: false })).toBe(true)
    const options = { calm: false, meet: new Map(), ledges: [ledge], floor: 720, wide: 390, speed: 66 }
    let together = 0
    for (let i = 0; i < 1200; i++) {
      step(a, 1 / 30, options)
      step(b, 1 / 30, options)
      if (a.b.act !== first || b.b.act !== second) continue
      together++
      expect(a.b.face).toBeLessThan(0)
      expect(b.b.face).toBeGreaterThan(0)
      expect(Math.abs(a.b.age - b.b.age)).toBeLessThan(.04)
      expect(a.x).toBeGreaterThan(b.x)
    }
    expect(together).toBeGreaterThan(durations[first] * 30 - 3)
  })
})

it('keeps outstretched limbs clear of words, buttons and fields on either side of a ledge', () => {
  const field = { left: 0, right: 17, top: 0, bottom: 100 }
  const label = { left: 80, right: 150, top: 0, bottom: 100 }
  expect(gestureRoom(50, 100, 100, [field, label])).toBe('inset(0px 20px 0px 17px)')
  expect(gestureRoom(50, 100, 100, [{ ...field, right: 100, top: 87 }])).toBe('inset(0px 0px 13px 0px)')
  expect(gestureRoom(50, 100, 100, [{ ...field, right: 100 }])).toBe('inset(50%)')
  expect(gestureRoom(50, 100, 100, [])).toBe('')
})

it('moves partners off stale desktop coordinates before a phone high-five', () => {
  const wide = { id: 'deck', x0: 64, x1: 1240, y: 890 }
  const phone = { id: 'deck', x0: 38, x1: 352, y: 720 }
  const cast = [newMate('pinch', 230, wide, 76), newMate('rusty', 474, wide, 76)]
  expect(play('catch', cast, { ledge: phone, ledges: [phone], drawnSize: 72, put: () => {}, rand: () => .5, talk: [], chatty: false })).toBe(true)
  for (const m of cast) expect(m.todo[0]).toMatchObject({ do: 'leap', to: phone })
  const options = { calm: false, meet: new Map(), ledges: [phone], floor: 720, wide: 390, speed: 66 }
  for (let i = 0; i < 900 && !cast.every(m => m.b.act === 'highFive'); i++) {
    for (const m of cast) step(m, 1 / 30, options)
  }
  for (const m of cast) {
    expect(m.b.act).toBe('highFive')
    expect(m.y).toBe(phone.y)
    expect(m.x).toBeLessThanOrEqual(phone.x1)
  }
  expect(cast[1]!.x - cast[0]!.x).toBeCloseTo(72 * .72)
})
