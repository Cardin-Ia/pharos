import type { Course } from './classes'
import type { CountTo } from './counts'
import { toUrl } from './embed'
import type { Column } from './life'
import { GOAL_FROM, GOAL_SPAN, type Goal } from './goals'
import type { Habit } from './habits'
import { safeUrl } from './notify'
import { dayKey } from './numbers'
import type { Countdown, Watch } from './timers'
import { isZone, type Zone } from './zones'

/** Everything the everyday widgets keep, and how it is checked when it comes out of a file. */
export const STAGES = ['saved', 'applied', 'interview', 'offer', 'no'] as const
export type Stage = (typeof STAGES)[number]
export const STAGE: Record<Stage, { name: string; date: string }> = { saved: { name: 'Saved', date: 'Saved on' }, applied: { name: 'Applied', date: 'Applied on' }, interview: { name: 'Interview', date: 'Interview on' }, offer: { name: 'Offer', date: 'Offer on' }, no: { name: 'No', date: 'Answer on' } }
export interface Job { id: string; company: string; role: string; stage: Stage; /** The day of each stage it has been in, like 2026-12-29. */ dates: Partial<Record<Stage, string>>; /** Last day to apply. */ due?: string; /** The day to write again. */ follow?: string; url?: string; notes?: string; createdAt: number }

export interface Item { id: string; text: string; done: boolean }
/** What one widget holds. It goes by the id of the widget, so it follows it from page to page. */
export type Paper =
  | { id: string; kind: 'sticky'; text: string; tint: number; updatedAt: number }
  | { id: string; kind: 'pad'; text: string; tint: number; updatedAt: number }
  | { id: string; kind: 'check'; items: Item[]; updatedAt: number }
  | { id: string; kind: 'links'; links: Shortcut[]; updatedAt: number }
  | { id: string; kind: 'board'; /** Empty while it still has the first three. */ columns: Column[]; cards: BoardCard[]; /** The column of each task on it, by the id of the task. */ at: Record<string, string>; updatedAt: number }
export interface BoardCard { id: string; title: string; col: string; note?: string; tint?: number }
export interface Shortcut { id: string; title: string; url: string }
export type Clip = { id: string; at: number; pinned?: true } & ({ kind: 'text' | 'link'; text: string } | { kind: 'picture'; name: string })
/** The picture itself is kept apart, under the same id, or under `of` when this is a copy of another. */
export interface Photo { id: string; frame: string; name: string; of?: string }
export interface Cup { water?: number; breaks?: number }

export interface ThingsData {
  classes: Course[]
  jobs: Job[]
  habits: Habit[]
  goals: Goal[]
  counts: CountTo[]
  papers: Paper[]
  zones: Zone[]
  timers: Countdown[]
  watch: Watch
  clips: Clip[]
  photos: Photo[]
  /** Glasses and breaks per day. */
  cups: Record<string, Cup>
  /** When the last glass or break was, and when it was last mentioned. */
  cupAt: Partial<Record<keyof Cup, number>>
  nudged: Partial<Record<keyof Cup, number>>
}
export const EMPTY: ThingsData = { classes: [], jobs: [], habits: [], goals: [], counts: [], papers: [], zones: [], timers: [], watch: { had: 0, laps: [] }, clips: [], photos: [], cups: {}, cupAt: {}, nudged: {} }

/** Gives widgets that were copied a copy of what the first ones hold: pairs of the old id and the new one. */
export const heldToo = ({ papers, photos }: Pick<ThingsData, 'papers' | 'photos'>, pairs: [string, string][]): Pick<ThingsData, 'papers' | 'photos'> => ({
  papers: [...papers, ...pairs.flatMap(([a, b]) => papers.filter((p) => p.id === a).map((p) => ({ ...p, id: b })))],
  photos: [...photos, ...pairs.flatMap(([a, b]) => photos.filter((p) => p.frame === a).map((p) => ({ ...p, id: `${p.id}-${b}`, frame: b, of: p.of ?? p.id })))],
})

export const jobName = (j: Pick<Job, 'company' | 'role'>) => [j.company, j.role].filter(Boolean).join(', ')
/** Follow-up dates that still matter, in the shape of a date from a connection. They are for the day, so they stand at nine. */
export const followUps = (jobs: Job[]) => jobs.filter((j) => j.follow && j.stage !== 'no' && j.stage !== 'offer').map((j) => ({ id: j.id, title: `Follow up with ${j.company}`, at: new Date(`${j.follow}T09:00`).getTime(), of: j.role || undefined, day: j.follow!, url: j.url })).sort((a, b) => a.at - b.at)
/** Last days to apply to what is still only saved. */
export const applyBy = (jobs: Job[]) => jobs.filter((j) => j.due && j.stage === 'saved').map((j) => ({ id: j.id, title: `Apply to ${j.company}`, at: new Date(`${j.due}T23:59`).getTime(), of: j.role || undefined, day: j.due!, url: j.url })).sort((a, b) => a.at - b.at)
/** Moves one on. The day of a stage is put down once, and can be changed later. */
export const moveTo = (j: Job, stage: Stage, now: number): Job => (j.stage === stage ? j : { ...j, stage, dates: { ...j.dates, [stage]: j.dates[stage] ?? dayKey(now) } })

const isDay = (v: unknown): v is string => { if (typeof v !== 'string' || !/^\d{4}-\d\d-\d\d$/.test(v)) return false; const t = new Date(`${v}T12:00`); return !Number.isNaN(t.getTime()) && dayKey(t) === v }
const isTime = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && Math.abs(v) < 8.64e15
const within = (v: unknown, lo: number, hi: number): v is number => typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi
const line = (v: unknown, max = 200) => (typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, max) : '')
const weekdays = (v: unknown) => (Array.isArray(v) ? [...new Set(v.filter((d) => Number.isInteger(d) && d >= 0 && d <= 6) as number[])].sort() : [])
const tint = (v: unknown) => (Number.isInteger(v) && within(v, 0, 5) ? v : 0)
const web = (v: unknown) => (typeof v === 'string' && v.length <= 2000 ? safeUrl(v) : undefined)

type Lists = 'classes' | 'jobs' | 'habits' | 'goals' | 'counts' | 'papers' | 'zones' | 'clips'
/** What of it goes into a file. Timers, today's glasses and pictures stay on the device they are on. */
export const CARRIED: Record<Lists, string> = { classes: 'class', jobs: 'application', habits: 'habit', goals: 'goal', counts: 'countdown', papers: 'list or sticky note', zones: 'clock', clips: 'clip' }
export const MANY: Partial<Record<Lists, string>> = { classes: 'classes', papers: 'lists and sticky notes' }
export type Carried = Partial<Pick<ThingsData, Lists>>

const MOST: Record<Lists, number> = { classes: 200, jobs: 2000, habits: 200, goals: 200, counts: 500, papers: 500, zones: 50, clips: 200 }

/** Rebuilds what a file holds, one known field at a time. What does not fit is left out and counted. */
export function cleanThings(x: unknown, uid: () => string): { things: Carried; lost: number } {
  const file = (x && typeof x === 'object' && !Array.isArray(x) ? x : {}) as Record<string, unknown>
  let lost = 0
  const seen = new Set<string>()
  const id = (v: unknown) => { const k = typeof v === 'string' && /^[\w-]{1,80}$/.test(v) && !seen.has(v) ? v : uid(); seen.add(k); return k }
  const rows = <T,>(v: unknown, most: number, make: (o: any) => T | null): T[] => {
    const out: T[] = []
    for (const o of Array.isArray(v) ? v : []) { const r = o && typeof o === 'object' && out.length < most ? make(o) : null; if (r) out.push(r); else lost++ }
    return out
  }
  const now = Date.now()
  const born = (o: any) => (isTime(o.createdAt) ? o.createdAt : now)
  const make: { [K in Lists]: (o: any) => ThingsData[K][number] | null } = {
    classes: (o) => { const title = line(o.title, 120); const days = weekdays(o.days); return title && days.length && Number.isInteger(o.from) && Number.isInteger(o.to) && o.from >= 0 && o.to <= 1440 && o.from < o.to
      ? { id: id(o.id), title, ...(line(o.room) && { room: line(o.room, 120) }), days, from: o.from, to: o.to, ...(isDay(o.start) && { start: o.start }), ...(isDay(o.end) && { end: o.end }), tint: tint(o.tint) } : null },
    jobs: (o) => { const company = line(o.company, 120); return company && STAGES.includes(o.stage) ? {
      id: id(o.id), company, role: line(o.role, 160), stage: o.stage, dates: Object.fromEntries(STAGES.filter((s) => isDay(o.dates?.[s])).map((s) => [s, o.dates[s]])), ...(isDay(o.due) && { due: o.due }), ...(isDay(o.follow) && { follow: o.follow }),
      ...(web(o.url) && { url: web(o.url) }), ...(typeof o.notes === 'string' && o.notes && { notes: o.notes.slice(0, 20_000) }), createdAt: born(o) } : null },
    habits: (o) => { const title = line(o.title, 120); return title ? { id: id(o.id), title, days: weekdays(o.days), done: Array.isArray(o.done) ? [...new Set((o.done as unknown[]).filter(isDay))].sort().slice(-4000) : [], createdAt: born(o) } : null },
    goals: (o) => { const title = line(o.title, 120); return title && within(o.target, 0.001, 1e9) && Object.hasOwn(GOAL_FROM, String(o.from)) && Object.hasOwn(GOAL_SPAN, String(o.span)) ? {
      id: id(o.id), title, target: o.target, ...(line(o.unit, 20) && { unit: line(o.unit, 20) }), from: o.from, span: o.span, since: isTime(o.since) ? o.since : now, ...(isDay(o.by) && { by: o.by }), step: within(o.step, 0.001, 1e9) ? o.step : 1,
      days: Object.fromEntries(Object.entries(o.days && typeof o.days === 'object' && !Array.isArray(o.days) ? o.days : {}).filter(([k, n]) => isDay(k) && within(n, -1e9, 1e9)).slice(-4000)) as Record<string, number> } : null },
    counts: (o) => { const title = line(o.title, 120); return title && isTime(o.at) ? { id: id(o.id), title, at: o.at, allDay: o.allDay === true, ...(o.allDay === true && isDay(o.day) && { day: o.day }), ...(o.yearly === true && { yearly: true }), createdAt: born(o) } : null },
    papers: (o) => {
      const base = { id: id(o.id), updatedAt: isTime(o.updatedAt) ? o.updatedAt : now }
      if (o.kind === 'check') return { ...base, kind: 'check', items: rows(o.items, 1000, (i): Item | null => (line(i.text, 500) ? { id: id(i.id), text: line(i.text, 500), done: i.done === true } : null)) }
      if (o.kind === 'links') return { ...base, kind: 'links', links: rows(o.links, 200, (i): Shortcut | null => { const url = web(i.url); return url ? { id: id(i.id), title: line(i.title, 80) || url, url } : null }) }
      if (o.kind === 'board') {
        // Every board may have a column "todo", so these ids only have to differ within one board.
        const key = (v: unknown): v is string => typeof v === 'string' && /^[\w-]{1,80}$/.test(v)
        const [cols, had] = [new Set<string>(), new Set<string>()]
        const own = (v: unknown, all: Set<string>) => { const k = key(v) && !all.has(v) ? v : uid(); all.add(k); return k }
        return { ...base, kind: 'board',
          columns: rows(o.columns, 12, (c): Column | null => (line(c.title, 40) ? { id: own(c.id, cols), title: line(c.title, 40), tint: tint(c.tint), ...(c.done === true && { done: true }) } : null)),
          cards: rows(o.cards, 1000, (c): BoardCard | null => (line(c.title, 300) ? { id: own(c.id, had), title: line(c.title, 300), col: key(c.col) ? c.col : '', ...(typeof c.note === 'string' && c.note && { note: c.note.slice(0, 5000) }), ...(tint(c.tint) && { tint: tint(c.tint) }) } : null)),
          at: Object.fromEntries(Object.entries(o.at && typeof o.at === 'object' && !Array.isArray(o.at) ? o.at : {}).filter((e): e is [string, string] => key(e[0]) && e[0] !== '__proto__' && key(e[1])).slice(-5000)) }
      }
      return (o.kind === 'sticky' || o.kind === 'pad') && typeof o.text === 'string' && o.text.length <= 1_000_000 ? { ...base, kind: o.kind, text: o.text, tint: tint(o.tint) } : null
    },
    zones: (o) => (isZone(o.zone) && line(o.name, 60) ? { id: id(o.id), zone: o.zone, name: line(o.name, 60) } : null),
    clips: (o) => ((o.kind === 'text' || o.kind === 'link') && typeof o.text === 'string' && o.text && o.text.length <= 100_000 && (o.kind === 'text' || web(o.text)) ? { id: id(o.id), at: isTime(o.at) ? o.at : now, kind: o.kind, text: o.text, ...(o.pinned === true && { pinned: true }) } : null),
  }
  const things: Record<string, unknown> = {}
  for (const k of Object.keys(CARRIED) as Lists[]) if (Object.hasOwn(file, k)) { const got = rows<unknown>(file[k], MOST[k], make[k]); if (got.length) things[k] = got }
  return { things: things as Carried, lost }
}

/** Text that came in from outside: a link when all of it is one, otherwise text. */
export const asClip = (raw: string): { kind: 'text' | 'link'; text: string } | null => { const t = raw.trim(); if (!t) return null; const u = /^https?:\/\//i.test(t) ? toUrl(t) : undefined; return u ? { kind: 'link', text: u } : { kind: 'text', text: raw.slice(0, 100_000) } }
