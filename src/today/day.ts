import { parseCapture, parseWhen, type Capture } from '../core/capture'
import { lanes } from '../core/classes'
import { plusDays } from '../core/numbers'
import { nextTime, repeatText } from '../core/repeat'
import type { CalEvent, Deadline, Reminder, Task } from '../core/types'
import type { FocusEntry, Timer } from '../store/data'
import type { Plan } from './plan'

/** One day, put together from everything that has a date. Nothing in here is made up, and nothing in here is saved. */
export type Kind = 'event' | 'class' | 'task' | 'reminder' | 'deadline' | 'date' | 'focus' | 'plan' | 'running'
export interface Row {
  key: string
  id: string
  kind: Kind
  title: string
  at: number
  /** Only for what takes a while. */
  end?: number
  /** Where it is, or whom it is from. */
  note?: string
  url?: string
  done?: boolean
  /** It rings again and again, so it is not moved from here. */
  repeats?: boolean
}
/** A date from a connection. */
export interface Dated { id: string; title: string; at: number; from: string; of?: string; url?: string; /** Without a time. */ day: boolean }
export interface DayInput {
  day: number; now: number; events: CalEvent[]; tasks: Task[]; deadlines: Deadline[]; dates: Dated[]; reminders: Reminder[]
  focusLog: FocusEntry[]; plans: Plan[]; timer: Timer | null
}
export interface Day {
  from: number; to: number; today: boolean
  /** What stands on the timeline, first one first. */
  timed: Row[]
  allDay: Row[]
  /** Open tasks that have no time: the ones for this day, then the ones for any day. */
  todo: Task[]
  /** Finished on this day. */
  done: Task[]
  /** From the days before. */
  left: Row[]
  on: Row[]
  next: Row | null
  /** Minutes of focus done. */
  focus: number
  /** What the timeline shows at first, on full hours. */
  lo: number; hi: number
  empty: boolean
}

const MIN = 60e3, H = 3600e3
const hourDown = (t: number) => new Date(t).setMinutes(0, 0, 0)
const LATE = 7 * 24 * H

export function buildDay(o: DayInput): Day {
  const { now } = o
  const from = plusDays(o.day, 0), to = plusDays(o.day, 1)
  const today = now >= from && now < to
  const inDay = (t: number) => t >= from && t < to
  const timed: Row[] = [], allDay: Row[] = []

  for (const e of o.events) {
    if (e.start >= to || (e.end <= from && e.start < from)) continue
    const row: Row = { key: `e:${e.uid}`, id: e.uid, kind: e.uid.startsWith('class:') ? 'class' : 'event', title: e.title, at: Math.max(e.start, from), end: Math.min(e.end, to), note: e.location, url: /^https?:/.test(e.url ?? '') ? e.url : undefined }
    if (e.allDay || (e.start <= from && e.end >= to)) allDay.push(row)
    else timed.push(row)
  }
  for (const d of o.deadlines) if (inDay(d.at)) timed.push({ key: `d:${d.id}`, id: d.id, kind: 'deadline', title: d.title, at: d.at, done: !!d.doneAt, note: d.tag })
  for (const d of o.dates) if (inDay(d.at)) (d.day ? allDay : timed).push({ key: `o:${d.id}`, id: d.id, kind: 'date', title: d.title, at: d.at, note: d.of ?? d.from, url: d.url })
  for (const t of o.tasks) if (t.due && !t.dueDay && inDay(t.due)) timed.push({ key: `t:${t.id}`, id: t.id, kind: 'task', title: t.title, at: t.due, done: t.done })
  for (const r of o.reminders) {
    const x = r.before && (r.before.kind === 'task' ? o.tasks.find((t) => t.id === r.before!.id) : o.deadlines.find((d) => d.id === r.before!.id))
    if (r.before && (!x || ('done' in x ? x.done : x.doneAt))) continue
    // One that rings by the hour stands there once, with how often it comes.
    const at = r.repeat && r.at < from ? nextTime(r.at, r.repeat, from - 1) : r.at
    if (inDay(at)) timed.push({ key: `r:${r.id}`, id: r.id, kind: 'reminder', title: r.title, at, done: !!r.firedAt, ...(r.repeat && { repeats: true, note: repeatText(r.repeat) }), ...(r.before && { repeats: true, note: 'Goes by when it is due' }) })
  }
  let focus = 0
  for (const f of o.focusLog) {
    const start = f.at - f.minutes * MIN
    if (!inDay(f.at) && !inDay(start)) continue
    if (inDay(f.at)) focus += f.minutes
    timed.push({ key: `f:${f.at}`, id: String(f.at), kind: 'focus', title: f.label || 'Focus', at: Math.max(start, from), end: Math.min(f.at, to), done: true })
  }
  for (const p of o.plans) if (inDay(p.at)) timed.push({ key: `p:${p.id}`, id: p.id, kind: 'plan', title: p.label || 'Focus', at: p.at, end: Math.min(to, p.at + p.minutes * MIN) })
  if (o.timer?.kind === 'work' && o.timer.endsAt && today) timed.push({ key: 'running', id: 'running', kind: 'running', title: o.timer.label || 'Focus', at: Math.max(from, Math.min(now, o.timer.endsAt - o.timer.total)), end: Math.min(to, o.timer.endsAt) })
  timed.sort((a, b) => a.at - b.at || (a.end ?? a.at) - (b.end ?? b.at))

  const open = o.tasks.filter((t) => !t.done)
  const todo = [...open.filter((t) => t.due && t.dueDay && inDay(t.due)), ...open.filter((t) => !t.due)]
  const left: Row[] = !today ? [] : [
    ...open.filter((t) => t.due && t.due < from).map((t): Row => ({ key: `t:${t.id}`, id: t.id, kind: 'task', title: t.title, at: t.due! })),
    ...o.deadlines.filter((d) => !d.doneAt && d.at < from && d.at > from - LATE).map((d): Row => ({ key: `d:${d.id}`, id: d.id, kind: 'deadline', title: d.title, at: d.at })),
    ...o.plans.filter((p) => p.at < from && p.at > from - LATE).map((p): Row => ({ key: `p:${p.id}`, id: p.id, kind: 'plan', title: p.label || 'Focus', at: p.at })),
  ].sort((a, b) => a.at - b.at)
  const done = o.tasks.filter((t) => t.done && t.doneAt && inDay(t.doneAt))

  const on = today ? timed.filter((r) => r.end !== undefined && r.kind !== 'focus' && r.kind !== 'plan' && r.at <= now && r.end > now) : []
  const next = today ? timed.find((r) => !r.done && r.at > now) ?? null : timed.find((r) => !r.done) ?? null
  // What is long over does not make the day longer. "Show the whole day" still has it.
  const all = [...timed.filter((r) => !today || (r.end ?? r.at) > now - 2 * H).flatMap((r) => [r.at, r.end ?? r.at + 30 * MIN]), ...(today ? [now, now + H] : [])]
  const lo = Math.max(from, Math.min(new Date(from).setHours(8), ...all.map(hourDown)))
  const hi = Math.min(to, Math.max(new Date(from).setHours(22), ...all.map((t) => (hourDown(t) === t ? t : hourDown(t) + H))))
  return { from, to, today, timed, allDay, todo, done, left, on, next, focus, lo, hi, empty: !timed.length && !allDay.length && !todo.length && !left.length && !done.length }
}

/** The full hours from one moment to another. On the day the clocks change one is missing or there twice. */
export function hourMarks(lo: number, hi: number): number[] {
  const out: number[] = []
  for (let t = lo; t <= hi; t += H) out.push(t)
  return out
}
export const topOf = (t: number, lo: number, perHour: number) => ((t - lo) / H) * perHour
const QUARTER = 15 * MIN
export const snap = (t: number) => Math.round(t / QUARTER) * QUARTER
/** Keeps a time on its day. */
const within = (t: number, day: number) => Math.min(plusDays(day, 1) - QUARTER, Math.max(plusDays(day, 0), t))
export const timeAt = (y: number, lo: number, perHour: number, day: number) => within(snap(lo + (y / perHour) * H), day)
export const stepTime = (t: number, quarters: number, day: number) => within(snap(t) + quarters * QUARTER, day)

/** Whether it is over by the first hour in sight. */
export const isBefore = (r: Row, lo: number) => (r.end ?? r.at + 1) <= lo
/** Where each one goes, in pixels. What was over before the first hour is not on it. What only takes a moment still needs room for its words, so it counts as that tall. */
export function spread(rows: Row[], lo: number, perHour: number, least: number, hi = Infinity) {
  return lanes(rows.filter((r) => !isBefore(r, lo)).map((row) => { const y = Math.max(0, topOf(row.at, lo, perHour)); const height = Math.max(least, topOf(row.end ?? row.at, lo, perHour) - y); const top = Math.max(0, Math.min(y, topOf(hi, lo, perHour) - height)); return { row, top, height, from: top, to: top + height - 0.5 } }))
}

/** The first moment from now on that is free for so long. On another day it looks from nine on. */
export function roomFor(d: Day, minutes: number, now: number): number {
  const first = d.today ? Math.ceil(now / QUARTER) * QUARTER : new Date(d.from).setHours(9)
  const busy = d.timed.filter((r) => r.kind !== 'focus' && r.end !== undefined).map((r) => [r.at, r.end!] as const)
  let t = first
  for (let i = 0; i <= busy.length; i++) { const hit = busy.find(([a, b]) => a < t + minutes * MIN && b > t); if (!hit) break; t = Math.ceil(hit[1] / QUARTER) * QUARTER }
  return within(t, d.from)
}

/** "42 min", "2 h 15 min". Rounded up, so it never says zero while there is still time. */
export function leftText(ms: number): string {
  const m = Math.max(1, Math.ceil(ms / MIN)), h = Math.floor(m / 60)
  return h ? `${h} h${m % 60 ? ` ${m % 60} min` : ''}` : `${m} min`
}

export type Add = Exclude<Capture, { kind: 'before' }> | { kind: 'plan'; at: number; minutes?: number; label?: string }
const LONG = /\s(?:for\s+)?(\d{1,3})\s*(m|min|mins|minutes?|h|hours?)(?=\s*$)/i
/** What is typed on the page of a day. Words without a date mean that day. */
export function readAdd(text: string, day: number, now: number): Add | null {
  const s = text.trim()
  if (!s) return null
  // On another day "6pm" is that day's evening. What counts from now, or names a day itself, goes by today.
  const here = plusDays(day, 0) === plusDays(now, 0)
  const named = /\bin\s+(?:\d|an?\b|half)|\b(?:today|tonight|tomorrow)\b/i.test(s)
  const base = new Date(here || named ? now : plusDays(day, 0))
  const f = s.match(/^focus\s+(?:on\s+)?(.+)$/i)
  if (f) {
    const long = ` ${f[1]}`.match(LONG)
    const words = long ? ` ${f[1]}`.slice(0, long.index).trim() : f[1]!
    const w = words ? parseWhen(words, base) : null
    if (w?.timed) { const label = w.rest.replace(/^on\s+/i, '').trim(); return { kind: 'plan', at: w.at, ...(long && { minutes: Math.min(600, Math.max(1, +long[1]! * (/^h/i.test(long[2]!) ? 60 : 1))) }), ...(label && { label }) } }
  }
  const c = parseCapture(s, base)
  if (c && c.kind !== 'before' && !(c.kind === 'task' && !c.due)) return c
  const title = c?.kind === 'task' ? c.title : s
  const w = c ? null : parseWhen(s, base)
  if (w?.rest) return { kind: 'task', title: w.rest, due: w.at, ...(!w.timed && { dueDay: true }) }
  return { kind: 'task', title, due: plusDays(day, 0), dueDay: true }
}
