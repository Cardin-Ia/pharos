import { FEET, freeSpans, type Box } from '../buddies/space'
import { boxes, clockDigits, clockObstacles, pieces } from '../buddies/page'
import type { Ledge, Mate } from './move'

export const clockSize = (size: number) => Math.min(size, 88)

/** Where the crew can stand on this page: the floor, the top edge of widgets, and big clock digits wherever there is nothing to read or press behind it. */
export function ledgesOf(o: { width: number; ground: number; size: number }): Ledge[] {
  const { width, ground, size } = o, half = size / 2, out: Ledge[] = []
  const bar = document.querySelector('.top')?.getBoundingClientRect(), under = bar && bar.bottom > 0 ? bar.bottom : 0
  const cards = [...document.querySelectorAll<HTMLElement>('.stage [data-item]')].map((el) => ({ el, r: el.getBoundingClientRect() })).filter(({ r }) => r.width > size && r.bottom > 0 && r.top < innerHeight)
  const things: Box[] = pieces({ left: 0, right: width, top: 0, bottom: innerHeight })
  for (const guide of document.querySelectorAll('.overview, .guide, .minimal-next')) things.push(guide.getBoundingClientRect())
  if (bar && under) things.push({ left: 0, right: width, top: -99, bottom: under })
  const me = document.querySelector('.buddy')?.getBoundingClientRect()
  if (me?.width) things.push({ left: me.left + me.width * 0.18, right: me.right - me.width * 0.18, top: me.top + me.height * 0.2, bottom: me.bottom })
  const add = (id: string, y: number, from: number, to: number, all: Box[]) => {
    for (const [i, [a, b]] of freeSpans(width, size, y - size * FEET, all, 2, { left: 0.24, right: 0.76, top: 0.2, bottom: FEET - 0.02 }).entries()) {
      const x0 = Math.max(a + half, from + size * 0.3), x1 = Math.min(b + half, to - size * 0.3)
      if (x1 - x0 > 6) out.push({ id: i ? `${id}~${i}` : id, x0, x1, y,
        ...(id !== 'bar' && id !== 'deck' && { edges: [from + size * 0.3, to - size * 0.3] }) })
    }
  }
  add('deck', ground, 0, width, [...things, ...(cards.length ? [] : boxes())])
  // The bar at the top is something to hang from. The feet are where they would be with the hands on its edge.
  if (under) { const n = out.length; add('bar', under + size * (FEET - 0.1), 0, width, things.filter((b) => b.bottom > under + 2)); for (const l of out.slice(n)) l.hang = true }
  for (const { el, r } of cards) if (r.top > under + size * 0.5 && r.top < ground - size * 0.4) add(el.dataset.item!, r.top + 2, r.left, r.right, things)
  // Big clock digits are ledges too; anything below the digit top is clipped so the time always stays readable.
  for (const d of clockDigits()) {
    const perch = clockSize(size), radius = perch / 2
    if (d.box.top <= under + perch * 0.78 || d.box.top >= ground - 16) continue
    const area: Box = { left: d.box.left - size, right: d.box.right + size, top: d.box.top - size, bottom: d.box.bottom + 16 }
    const around = clockObstacles(d.root, area)
    if (me?.width) around.push({ left: me.left + me.width * 0.18, right: me.right - me.width * 0.18, top: me.top + me.height * 0.2, bottom: me.bottom })
    const spans = freeSpans(width, perch, d.box.top - perch * FEET, around, 4, { left: 0.24, right: 0.76, top: 0.12, bottom: FEET - 0.01 })
    const mid = (d.box.left + d.box.right) / 2
    for (const [i, [a, b]] of spans.entries()) {
      const lo = a + radius, hi = b + radius
      const x0 = Math.max(lo, d.box.left + perch * 0.22), x1 = Math.min(hi, d.box.right - perch * 0.22)
      if (x1 >= x0) out.push({ id: i ? `${d.id}~${i}` : d.id, x0, x1, y: d.box.top, clock: true })
      else if (mid >= lo && mid <= hi) out.push({ id: i ? `${d.id}~${i}` : d.id, x0: mid, x1: mid, y: d.box.top, clock: true })
    }
  }
  return out
}
/** The same ledge on the newest list, or what is left of it at this spot. */
export const again = (l: Ledge | null, all: Ledge[], x: number) => { if (!l) return null; const id = l.id.split('~')[0]; return all.filter((n) => n.id.split('~')[0] === id).sort((a, b) => gap(a, x) - gap(b, x))[0] ?? null }
const gap = (l: Ledge, x: number) => Math.max(l.x0 - x, x - l.x1, 0)

/** Feet do not belong inside one of these: next to somebody else, or in front of the main buddy. */
const inside = (b: Box, x: number, y: number) => x > b.left && x < b.right && y > b.top && y < b.bottom
/** Where somebody is or is on the way to, with the room it needs. */
export function roomOf(m: Mate, gap: number): Box {
  const s = m.todo[0], leap = s?.do === 'leap', to = s && (s.do === 'walk' || s.do === 'leap') ? s.x : m.x, y = leap && s.to ? s.to.y : m.y
  return { left: Math.min(leap ? to : m.x, to) - gap, right: Math.max(leap ? to : m.x, to) + gap, top: y - gap, bottom: y + gap }
}
const spots = (l: Ledge, x: number, blocks: Box[]) => [Math.min(l.x1, Math.max(l.x0, x)), l.x0, l.x1, ...blocks.flatMap((b) => [b.left, b.right])].filter((v) => v >= l.x0 && v <= l.x1)
/** The free place on this ledge that is closest to here. */
export const freeOn = (l: Ledge, x: number, blocks: Box[]) => spots(l, x, blocks).filter((v) => !blocks.some((b) => inside(b, v, l.y))).sort((a, b) => Math.abs(a - x) - Math.abs(b - x))[0] ?? null
/** How far it can walk from here without coming close to anybody. */
export function lane(l: Ledge, x: number, blocks: Box[]): [from: number, to: number] {
  let [a, b] = [l.x0, l.x1]
  for (const o of blocks) if (l.y > o.top && l.y < o.bottom) { if ((o.left + o.right) / 2 < x) a = Math.max(a, o.right); else b = Math.min(b, o.left) }
  return a <= b ? [a, b] : [x, x]
}
/** The nearest clear place to stand. With none left it is a single spot on the floor, where the fewest others are. */
export function clearSpot(all: Ledge[], x: number, y: number, blocks: Box[], floor: Ledge): { to: Ledge; x: number } {
  const best = all.filter((l) => !l.hang).flatMap((to) => { const v = freeOn(to, x, blocks); return v === null ? [] : [{ to, x: v }] })
    .sort((a, b) => Math.hypot(a.x - x, a.to.y - y) - Math.hypot(b.x - x, b.to.y - y))[0]
  if (best) return best
  const many = (v: number) => blocks.filter((b) => inside(b, v, floor.y)).length
  const at = spots(floor, x, blocks).sort((a, b) => many(a) - many(b) || Math.abs(a - x) - Math.abs(b - x))[0]!
  return { to: { ...floor, x0: at, x1: at }, x: at }
}

/** A raised hand or a falling body can go past the usual standing space.
 * Keep the largest clear side of each obstruction, even on a moving ledge. */
export function gestureRoom(x: number, bottom: number, size: number, obstacles: Box[]) {
  const left = x - size / 2, top = bottom - size
  let l = left, r = left + size, t = top, b = bottom
  for (const box of obstacles) {
    if (box.left >= r || box.right <= l || box.top >= b || box.bottom <= t) continue
    const before = (box.left - l) * (b - t), after = (r - box.right) * (b - t)
    const above = (box.top - t) * (r - l), below = (b - box.bottom) * (r - l)
    const best = Math.max(before, after, above, below)
    if (best <= 0) return 'inset(50%)'
    if (best === above) b = box.top
    else if (best === below) t = box.bottom
    else if (best === before) r = box.left
    else l = box.right
  }
  if (l === left && r === left + size && t === top && b === bottom) return ''
  return `inset(${Math.ceil(t - top)}px ${Math.ceil(left + size - r)}px ${Math.ceil(bottom - b)}px ${Math.ceil(l - left)}px)`
}
