import { dayKey, plusDays } from './numbers'

export interface Habit { id: string; title: string; /** 0 is Sunday. Empty is every day. */ days: number[]; /** The days it was done, like 2026-12-29. */ done: string[]; createdAt: number }

/** Whether it is meant to be done that day. */
export const wanted = (h: Pick<Habit, 'days'>, day: number) => !h.days.length || h.days.includes(new Date(day).getDay())
export const isDone = (h: Pick<Habit, 'done'>, day: number) => h.done.includes(dayKey(day))

/**
 * Times in a row. Days it is not meant for are passed over, and count when it was done anyway. Today does not break it
 * while it is still open.
 */
export function habitStreak(h: Pick<Habit, 'days' | 'done'>, now: number): { now: number; best: number } {
  if (!h.done.length) return { now: 0, best: 0 }
  const done = new Set(h.done)
  const today = plusDays(now, 0)
  const first = h.done.reduce((a, b) => (a < b ? a : b))
  let run = 0
  let best = 0
  for (let t = new Date(+first.slice(0, 4), +first.slice(5, 7) - 1, +first.slice(8)).getTime(); t <= today; t = plusDays(t, 1)) {
    if (done.has(dayKey(t))) best = Math.max(best, ++run)
    else if (wanted(h, t) && t < today) run = 0
  }
  return { now: run, best }
}

/** Of the days it was meant for, how many were done. Days before it was added do not count against anybody. */
export function habitRate(h: Habit, now: number, days: number): { done: number; of: number } {
  const from = plusDays(now, 1 - days)
  let done = 0
  let of = 0
  for (let t = from; t <= now; t = plusDays(t, 1)) {
    const yes = isDone(h, t)
    if (yes) done++
    if (yes || (wanted(h, t) && t >= plusDays(h.createdAt, 0) && t < plusDays(now, 0))) of++
  }
  return { done, of }
}
