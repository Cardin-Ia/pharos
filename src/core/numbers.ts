import type { Deadline, DoneEntry, Task } from './types'

/** The numbers on the statistics page. All of it is counted from what is saved here. Where nothing was kept there is no number. */
export interface Kept { tasks: Task[]; deadlines: Deadline[]; doneLog?: DoneEntry[]; focusLog: { at: number; minutes: number }[] }

/** "2026-12-29", by the calendar on this device. */
export const dayKey = (t: number | Date) => { const d = new Date(t); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` }
export const plusDays = (t: number, n: number) => { const d = new Date(t); return new Date(d.getFullYear(), d.getMonth(), d.getDate() + n).getTime() }

/** A live item takes the place of its archived copy, even when it has been reopened. */
export function archived(k: Pick<Kept, 'tasks' | 'deadlines' | 'doneLog'>) {
  if (!k.doneLog?.length) return []
  const tasks = new Set(k.tasks.map((t) => t.id))
  const deadlines = new Set(k.deadlines.map((d) => d.id))
  return k.doneLog.filter((d) => {
    const seen = d.kind === 'task' ? tasks : deadlines
    if (seen.has(d.id)) return false
    seen.add(d.id)
    return true
  })
}

export const doneTasks = (k: Kept) => [
  ...k.tasks.filter((t) => t.done && t.doneAt).map((t) => ({ id: t.id, title: t.title, at: t.doneAt!, due: t.due })),
  ...archived(k).filter((d) => d.kind === 'task' && d.at > 0),
]
export const doneDeadlines = (k: Kept) => [
  ...k.deadlines.filter((d) => d.doneAt).map((d) => ({ id: d.id, title: d.title, at: d.doneAt!, due: d.at })),
  ...archived(k).filter((d) => d.kind === 'deadline' && d.at > 0),
]

export type Days = Map<string, number>
const byDay = (rows: { at: number; n: number }[]): Days => {
  const m: Days = new Map()
  for (const r of rows) if (r.n) { const k = dayKey(r.at); m.set(k, (m.get(k) ?? 0) + r.n) }
  return m
}
export const focusDays = (k: Kept) => byDay(k.focusLog.map((f) => ({ at: f.at, n: f.minutes })))
export const taskDays = (k: Kept) => byDay(doneTasks(k).map((t) => ({ at: t.at, n: 1 })))

/** Adds up the days from `from` up to and not including `to`. */
export function sumDays(d: Days, from: number, to: number): number {
  let n = 0
  for (let t = plusDays(from, 0); t < to; t = plusDays(t, 1)) n += d.get(dayKey(t)) ?? 0
  return n
}

/** Days in a row with something in them. Today does not break it while it is still empty. */
export function streaks(d: Days, now: number): { now: number; best: number } {
  const on = (t: number) => (d.get(dayKey(t)) ?? 0) > 0
  let cur = 0
  for (let t = on(now) ? plusDays(now, 0) : plusDays(now, -1); on(t); t = plusDays(t, -1)) cur++
  const days = [...d].filter(([, n]) => n > 0).map(([k]) => Date.UTC(+k.slice(0, 4), +k.slice(5, 7) - 1, +k.slice(8))).sort((a, b) => a - b)
  let best = 0
  let run = 0
  days.forEach((t, i) => { run = i && t - days[i - 1]! === 86400e3 ? run + 1 : 1; best = Math.max(best, run) })
  return { now: cur, best }
}

/** Deadlines that were marked as handed in, and how many of those were in time. One that just passed says nothing about you. */
export function onTimeRate(k: Kept, from = 0, to = Infinity): { done: number; inTime: number; unmarked: number } {
  const done = doneDeadlines(k).filter((d) => d.at >= from && d.at < to)
  return { done: done.length, inTime: done.filter((d) => !d.due || d.at <= d.due).length, unmarked: k.deadlines.filter((d) => !d.doneAt && d.at >= from && d.at < Math.min(to, Date.now())).length }
}

export interface Cell { day: string; t: number; n: number; /** 0 is nothing, 1 to 4 is how much. */ level: number }
/** A year of days in columns of a week, ending with this week. Days that are still to come are left out. */
export function yearGrid(d: Days, now: number, weekStart = 1): Cell[][] {
  const today = plusDays(now, 0)
  const back = (new Date(today).getDay() - weekStart + 7) % 7
  const start = plusDays(today, -back - 52 * 7)
  const cells: Cell[] = []
  for (let t = start; t <= today; t = plusDays(t, 1)) { const day = dayKey(t); cells.push({ day, t, n: d.get(day) ?? 0, level: 0 }) }
  // Levels follow this person's own days, so a quiet month and a busy one both show some shape.
  const some = cells.filter((c) => c.n > 0).map((c) => c.n).sort((a, b) => a - b)
  const cut = [0.25, 0.5, 0.75].map((q) => some[Math.floor(q * (some.length - 1))] ?? 0)
  for (const c of cells) c.level = c.n <= 0 ? 0 : some[0] === some.at(-1) ? 3 : 1 + cut.filter((x) => c.n > x).length
  return Array.from({ length: Math.ceil(cells.length / 7) }, (_, i) => cells.slice(i * 7, i * 7 + 7))
}

/** The start of the week that a moment is in. */
export const weekStartOf = (t: number, weekStart = 1) => plusDays(t, -((new Date(t).getDay() - weekStart + 7) % 7))

export interface Week { from: number; to: number; tasks: number; focus: number; sessions: number; deadlines: number; inTime: number; best: { t: number; minutes: number } | null }
/** One week, or only its first days, to compare a week that is still running with the same days before. */
export function weekOf(k: Kept, from: number, days = 7): Week {
  const to = plusDays(from, days)
  const focus = focusDays(k)
  let best: Week['best'] = null
  for (let t = from; t < to; t = plusDays(t, 1)) { const m = focus.get(dayKey(t)) ?? 0; if (m > (best?.minutes ?? 0)) best = { t, minutes: m } }
  const d = onTimeRate(k, from, to)
  return { from, to, tasks: sumDays(taskDays(k), from, to), focus: sumDays(focus, from, to), sessions: k.focusLog.filter((f) => f.at >= from && f.at < to).length, deadlines: d.done, inTime: d.inTime, best }
}
export const hoursText = (min: number) => { const h = Math.floor(min / 60); const m = Math.round(min % 60); return h ? `${h} h${m ? ` ${m} min` : ''}` : `${m} min` }
