import type { BuddyId } from '../store/settings'
import type { Dir } from './brain'
import { BODY_IN, FEET, freeSpans, nearest, type Box, type Span } from './space'

/**
 * Works out where a buddy goes to draw attention to a widget, and where it can sit or hide on one. Only sums: all boxes
 * are in pixels on the screen, and every answer is the top left corner of the buddy's square picture.
 */

export interface Scene {
  widget: Box
  view: { width: number; height: number }
  /** How big its picture is. */
  size: number
  /** Everything it must not stand in front of. The widget itself may be in here. */
  things: Box[]
  /** Where the top of its picture is when it stands on the floor. */
  floor: number
  /** Where it is now, so that it does not walk further than it has to. */
  x?: number
  who?: BuddyId
}
export interface Point { x: number; y: number }
export interface Spot extends Point {
  /** On the floor pointing, or on the widget's top edge. */
  how: 'point' | 'sit'
  /** Which way to point. Null when it sits on the very thing. */
  dir: Dir | null
  /** From the hand to the closest place on the widget's edge, for an arrow or a beam. */
  from: Point
  to: Point
}

/** Where the pointing hand is, as shares of the picture. Pointing left is the mirror image. */
const HAND: Partial<Record<BuddyId, { side: Point; up: Point }>> = {
  wick: { side: { x: 0.89, y: 0.66 }, up: { x: 0.8, y: 0.57 } }, gus: { side: { x: 0.87, y: 0.57 }, up: { x: 0.7, y: 0.25 } },
  pinch: { side: { x: 0.95, y: 0.7 }, up: { x: 0.76, y: 0.5 } }, bob: { side: { x: 0.94, y: 0.68 }, up: { x: 0.74, y: 0.47 } },
}
/** Those that joined later share a skeleton. */
const SHARED = { side: { x: 0.92, y: 0.6 }, up: { x: 0.78, y: 0.36 } }
const clamp = (v: number, a: number, z: number) => Math.min(z, Math.max(a, v))
const real = (b: Box) => [b.left, b.right, b.top, b.bottom].every(Number.isFinite) && b.right - b.left > 1 && b.bottom - b.top > 1
/** The part of a box that can be seen. Null when it has scrolled away. */
export function inView(b: Box, view: Scene['view']): Box | null {
  const v = { left: Math.max(0, b.left), top: Math.max(0, b.top), right: Math.min(view.width, b.right), bottom: Math.min(view.height, b.bottom) }
  return real(b) && real(v) ? v : null
}

/** The stretches of a widget's top edge where a body of this shape fits, with both feet on the edge. */
function onTop({ widget, view, size, things }: Scene, y: number, shape: Box): Span[] {
  if (y + size * shape.top < 0 || widget.top > view.height) return []
  const from = widget.left - size * 0.3, to = widget.right - size * 0.7
  return freeSpans(view.width, size, y, things, 4, shape).map(([a, b]): Span => [Math.max(a, from), Math.min(b, to)]).filter(([a, b]) => b >= a)
}
const settleAt = (spans: Span[], want: number) => { const s = nearest(spans, want); return s && clamp(want, s[0], s[1]) }
const middle = (s: Scene) => (s.widget.left + s.widget.right - s.size) / 2

/** A seat on the widget's top edge. Null when something is in the way there, or it would stick out of the screen. */
export function seatOn(s: Scene): Point | null {
  if (!inView(s.widget, s.view)) return null
  const y = s.widget.top - s.size * FEET
  // A corner is a better seat than the middle: that is where a title is least likely to be right below.
  const x = settleAt(onTop(s, y, { ...BODY_IN, bottom: FEET }), s.x ?? s.widget.right - s.size)
  return x === null ? null : { x, y }
}

/** How much of the picture shows when it peeks: the eyes and the mouth, and the hands on the edge. */
export const PEEK = 0.7
/** Peeking from behind the top edge. `clip` hides what is behind the widget, so that nothing is ever covered. */
export function peekOver(s: Scene): (Point & { clip: string }) | null {
  if (!inView(s.widget, s.view)) return null
  const y = s.widget.top - s.size * PEEK
  const x = settleAt(onTop(s, y, { ...BODY_IN, bottom: PEEK }), s.x ?? middle(s))
  return x === null ? null : { x, y, clip: `inset(0 0 ${Math.round((1 - PEEK) * 100)}% 0)` }
}

/**
 * A seat right on top of clock digits. Feet rest on `digit.top` and anything below it is clipped,
 * so the visible body stays strictly above the time and clear of every other obstacle.
 */
export function clockSeat(digit: Box, view: Scene['view'], size: number, things: Box[], want?: number): (Point & { clip: string }) | null {
  if (!inView(digit, view)) return null
  const y = digit.top - size * FEET
  if (y + size * BODY_IN.top < 0 || digit.top > view.height) return null
  const shape: Box = { ...BODY_IN, bottom: FEET - 0.01 }
  // Keep the buddy's feet on the digit group rather than drifting off into empty space.
  const from = Math.min(digit.left - size * 0.2, (digit.left + digit.right - size) / 2)
  const to = Math.max(digit.right - size * 0.8, (digit.left + digit.right - size) / 2)
  const spans = freeSpans(view.width, size, y, things, 4, shape).map(([a, b]): Span => [Math.max(a, from), Math.min(b, to)]).filter(([a, b]) => b >= a)
  const x = settleAt(spans, want ?? (digit.left + digit.right - size) / 2)
  return x === null ? null : { x, y, clip: `inset(-30% -30% ${((1 - FEET) * 100).toFixed(1)}% -30%)` }
}

const closest = (b: Box, p: Point): Point => ({ x: clamp(p.x, b.left, b.right), y: clamp(p.y, b.top, b.bottom) })
/** Being at this place: which way is the widget, and from where to where does it point? */
export function aim(seen: Box, x: number, y: number, size: number, who: BuddyId): Pick<Spot, 'dir' | 'from' | 'to'> {
  const cx = x + size / 2
  const head = y + size * 0.4
  // Up when it is overhead: more above than beside.
  const beside = Math.max(seen.left - cx, cx - seen.right, 0), above = Math.max(0, head - seen.bottom)
  const dir: Dir = beside === 0 || above > beside * 1.4 ? 'up' : seen.left > cx ? 'right' : 'left'
  const h = (HAND[who] ?? SHARED)[dir === 'up' ? 'up' : 'side']
  // In 2D the whole picture is turned round when it looks to the left, so for pointing up this is off by less than half a body.
  const from = { x: x + size * (dir === 'left' ? 1 - h.x : h.x), y: y + size * h.y }
  return { dir, from, to: closest(seen, from) }
}

/**
 * Where to go to point at a widget. It stands on the floor when there is a free place from which pointing makes sense.
 * From too far away nobody could tell what it means, so then it goes and sits on the widget. Null when neither works:
 * then all that is left is to highlight the widget.
 */
export function headsUp(s: Scene): Spot | null {
  const { view, size, things, floor, who = 'wick' } = s
  const seen = inView(s.widget, view)
  if (!seen) return null
  const now = s.x ?? middle(s)
  let best: (Spot & { cost: number }) | null = null
  for (const [a, b] of freeSpans(view.width, size, floor, things)) {
    // Right below it, beside it with room for the arm, or no further than it has to go.
    const arm = size * (HAND[who] ?? SHARED).side.x + 4
    for (const want of [middle(s), s.widget.left - arm, s.widget.right - size + arm, now]) {
      const x = clamp(want, a, b)
      const spot: Spot = { how: 'point', x, y: floor, ...aim(seen, x, floor, size, who) }
      const cost = Math.hypot(spot.to.x - spot.from.x, spot.to.y - spot.from.y) + 0.15 * Math.abs(x - now) + (spot.dir !== 'up' && spot.from.x > seen.left && spot.from.x < seen.right ? size / 2 : 0)
      if (!best || cost < best.cost) best = { ...spot, cost }
    }
  }
  const far = best ? Math.hypot(best.to.x - best.from.x, best.to.y - best.from.y) : Infinity
  if (far > Math.max(size * 1.6, view.height * 0.45)) {
    const seat = seatOn(s)
    if (seat) { const from = { x: seat.x + size / 2, y: seen.top }; return { how: 'sit', ...seat, dir: null, from, to: from } }
  }
  if (!best) return null
  const { cost: _, ...spot } = best
  return spot
}
