import { dayKey, plusDays } from './numbers'

export interface Course { id: string; title: string; room?: string; /** 0 is Sunday. */ days: number[]; /** Minutes since midnight. */ from: number; to: number; /** First and last day of the term, like 2026-01-20. */ start?: string; end?: string; tint: number }
export interface Sitting { course: Course; start: number; end: number }

/** Monday first. */
export const WEEK = [1, 2, 3, 4, 5, 6, 0]
export const dayName = (day: number, style: 'narrow' | 'short' | 'long' = 'short') => new Date(2026, 1, 1 + day).toLocaleDateString(undefined, { weekday: style })
/** "Mon, Wed and Fri", or "Every day". */
export function daysText(days: number[]): string {
  if (!days.length || days.length > 6) return 'Every day'
  if (days.length === 5 && !days.includes(0) && !days.includes(6)) return 'Weekdays'
  const names = WEEK.filter((d) => days.includes(d)).map((d) => dayName(d))
  return names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`
}
/** A time on the clock of that day, also when the clock changes in between. */
export const clockOn = (day: number, minutes: number) => { const d = new Date(day); return new Date(d.getFullYear(), d.getMonth(), d.getDate(), 0, minutes).getTime() }

export const meets = (c: Course, day: number) => { const k = dayKey(day); return c.days.includes(new Date(day).getDay()) && (!c.start || k >= c.start) && (!c.end || k <= c.end) }
/** What is on that day, first one first. A start in the hour that is left out in spring moves on, and the end moves with it. */
export const onDay = (all: Course[], day: number): Sitting[] => all.filter((c) => meets(c, day)).map((course) => { const start = clockOn(day, course.from), end = clockOn(day, course.to); return { course, start, end: end > start ? end : start + (course.to - course.from) * 60e3 } }).sort((a, b) => a.start - b.start || a.end - b.end)

/** What is on right now, and what comes after it. A term that only starts in some months counts too. */
export function nowAndNext(all: Course[], now: number): { on: Sitting[]; next: Sitting | null } {
  const on = onDay(all, now).filter((s) => s.start <= now && s.end > now)
  for (let i = 0; all.length && i < 200; i++) {
    const next = onDay(all, plusDays(now, i)).find((s) => s.start > now)
    if (next) return { on, next }
  }
  return { on, next: null }
}

/** Puts things that are on at the same time next to each other. Gives each its lane, and how many lanes there are around it. */
export function lanes<T extends { from: number; to: number }>(list: T[]): (T & { lane: number; of: number })[] {
  const out: (T & { lane: number; of: number })[] = []
  let group: typeof out = []
  let until = -1
  const close = () => { const of = Math.max(0, ...group.map((g) => g.lane)) + 1; for (const g of group) g.of = of; group = [] }
  for (const x of [...list].sort((a, b) => a.from - b.from || a.to - b.to)) {
    if (x.from >= until) close()
    const busy = new Set(group.filter((g) => g.to > x.from).map((g) => g.lane))
    let lane = 0
    while (busy.has(lane)) lane++
    const y = { ...x, lane, of: 1 }
    group.push(y); out.push(y)
    until = Math.max(until, x.to)
  }
  close()
  return out
}

export const toMinutes = (s: string) => { const m = s.match(/^(\d{1,2}):(\d{2})/); return m ? +m[1]! * 60 + +m[2]! : null }
export const toClock = (min: number) => `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`
