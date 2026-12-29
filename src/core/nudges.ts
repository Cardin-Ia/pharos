/** A gap this long means the person was somewhere else. */
export const AWAY = 10 * 60e3
export interface Here { /** When this stretch began. */ from: number; /** The last sign of the person. */ seen: number }

/** Goes on with a stretch, or starts a new one after a while away. */
export const still = (h: Here | null, now: number): Here => (!h || now - h.seen > AWAY || h.seen > now ? { from: now, seen: now } : { from: h.from, seen: now })

/**
 * Whether it is time to say something. It counts from the last glass or break, or from when the person came back. One that
 * gets no answer is the last one until there is a sign of somebody again, so an empty room stays quiet.
 */
export function nudgeDue(o: { here: Here | null; now: number; /** Minutes. */ every: number; /** The last glass or break. */ had?: number; /** The last time it was mentioned. */ said?: number }): { since: number; had: boolean } | null {
  const { here, now } = o
  if (!here || !(o.every > 0)) return null
  const wait = o.every * 60e3
  const base = Math.max(here.from, o.had ?? 0)
  if (now - Math.max(base, o.said ?? 0) < wait || now - here.seen > wait + 60e3) return null
  return { since: base, had: base === o.had }
}
