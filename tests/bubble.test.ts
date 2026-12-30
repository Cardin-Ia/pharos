import { expect, it } from 'vitest'
import { placeBubble } from '../src/buddies/bubble'

const view = { width: 1360, height: 900 }
const floor = { at: { left: 600, top: 700, s: 200 }, w: 240, h: 60, view, under: null, ceiling: 64 }
const hits = (p: { dx: number; dy: number }, a: typeof floor, o: { left: number; right: number; top: number; bottom: number }) => { const x = a.at.left + p.dx, y = a.at.top + p.dy; return x < o.right && x + a.w > o.left && y < o.bottom && y + a.h > o.top }

it('speaks from above its head when nothing is there', () => {
  const p = placeBubble({ ...floor, things: [] })!
  expect(p.dx + floor.at.left + 120).toBe(700)
  expect(p.dy).toBeLessThan(0)
})
it('slides along or goes to its side when a card is above it', () => {
  const half = { left: 0, right: 680, top: 0, bottom: 720 }, whole = { left: 0, right: 1360, top: 0, bottom: 720 }
  for (const o of [half, whole]) { const p = placeBubble({ ...floor, things: [o] })!; expect(p).not.toBeNull(); expect(hits(p, floor, o)).toBe(false) }
})
it('says so when every place covers something', () => {
  expect(placeBubble({ ...floor, things: [{ left: 0, right: 1360, top: 0, bottom: 900 }] })).toBeNull()
})
it('under the bar it moves aside for a button, and gives up when there is no room beside it', () => {
  const phone = { at: { left: 230, top: 30, s: 60 }, w: 200, h: 50, view: { width: 390, height: 844 }, under: 90, ceiling: 90 }
  const p = placeBubble({ ...phone, things: [{ left: 300, right: 378, top: 96, bottom: 136 }] })!
  expect(phone.at.left + p.dx + phone.w).toBeLessThanOrEqual(296)
  expect(placeBubble({ ...phone, things: [{ left: 12, right: 378, top: 96, bottom: 136 }] })).toBeNull()
})
it('stays where it is while that is still free', () => {
  const was = { dx: 40, dy: -80 }
  expect(placeBubble({ ...floor, things: [], was })).toBe(was)
})
