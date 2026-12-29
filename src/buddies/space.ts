/** Where a buddy may stand without standing in front of something. No page in here, so it can be tested by itself. */
export interface Box { left: number; right: number; top: number; bottom: number }
export type Span = [from: number, to: number]

/** The part of a buddy's square picture that is really buddy, as shares of its size. */
export const BODY_IN = { left: 0.16, right: 0.84, top: 0.1, bottom: 0.96 }
/** Where its feet are in that picture. What is below it is water, shadow and toes. */
export const FEET = 62 / 72

/** Every stretch along the floor where the left edge of the picture can be, with the body clear of all that is in the way. */
export function freeSpans(width: number, size: number, top: number, inTheWay: Box[], air = 6, shape: Box = BODY_IN): Span[] {
  const body = { left: size * shape.left - air, right: size * shape.right + air, top: top + size * shape.top - air, bottom: top + size * shape.bottom }
  let spans: Span[] = [[-size * BODY_IN.left + air, width - size * BODY_IN.right - air]]
  for (const o of inTheWay) {
    if (o.bottom <= body.top || o.top >= body.bottom) continue
    // Left edges from which the body would touch this one.
    const from = o.left - body.right
    const to = o.right - body.left
    spans = spans.flatMap(([a, b]): Span[] => (to <= a || from >= b ? [[a, b]] : [...(from > a ? [[a, from] as Span] : []), ...(to < b ? [[to, b] as Span] : [])]))
  }
  return spans.filter(([a, b]) => b - a >= 0)
}
/** The stretch that holds this spot, or else the closest one. */
export function nearest(spans: Span[], x: number): Span | null {
  const off = ([a, b]: Span) => Math.max(a - x, x - b, 0)
  return spans.reduce<Span | null>((best, s) => (!best || off(s) < off(best) ? s : best), null)
}
