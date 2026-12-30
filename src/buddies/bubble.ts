import type { Box } from './space'

/** Where a speech bubble may go without covering anything. No page in here, so it can be tested by itself. */
export interface Bubble { /** From the left and top edge of the buddy's picture. */ dx: number; dy: number }
interface Ask {
  /** The buddy's picture. */
  at: { left: number; top: number; s: number }
  w: number
  h: number
  view: { width: number; height: number }
  things: Box[]
  /** It waits in the bar at the top, and that bar ends here. */
  under: number | null
  /** Nothing may start above this. */
  ceiling: number
  /** Where the bubble is now, so that it stays there while it can. */
  was?: Bubble | null
}
const EDGE = 12
/** The first free place, close to the buddy: above or below it, slid along, or else at its side. Null when all of them cover something. */
export function placeBubble({ at, w, h, view, things, under, ceiling, was }: Ask): Bubble | null {
  const mid = at.left + at.s / 2
  const free = (x: number, y: number) => x >= EDGE - 1 && x + w <= view.width - EDGE + 1 && y >= ceiling && y + h <= view.height - 4 && !things.some((o) => o.left < x + w + 4 && o.right > x - 4 && o.top < y + h + 4 && o.bottom > y - 4)
  const give = (x: number, y: number): Bubble => ({ dx: x - at.left, dy: y - at.top })
  const over = was && under === null && was.dx < at.s * 0.84 && was.dx + w > at.s * 0.16 && was.dy + h > at.s * 0.12 + 1 && was.dy < at.s
  if (was && !over && free(at.left + was.dx, at.top + was.dy)) return was
  // The point of the bubble has to stay on the buddy, so it only slides that far.
  const slide = [0, 0.25, -0.25, 0.5, -0.5, 1, -1].map((k) => Math.max(EDGE, Math.min(view.width - w - EDGE, mid - w / 2 + (k * (w - 44)) / 2)))
  const y = under === null ? at.top + at.s * 0.12 - h : under + 8
  for (const x of slide) if (free(x, y)) return give(x, y)
  if (under === null) for (const x of [at.left + at.s * 0.84 + 8, at.left + at.s * 0.16 - w - 8]) for (const k of [0.3, 0.5, 0.96]) { const top = at.top + at.s * k - h * (k === 0.96 ? 1 : 0.5); if (free(x, top)) return give(x, top) }
  return null
}
