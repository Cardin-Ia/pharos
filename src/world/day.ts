import type { UsageBucket } from '../core/tokens/types'
import { localDay } from '../core/tokens/collector'

/** Something that is still to come today. On the radar it holds its course and gets nearer as its time does. */
export interface Echo { /** Its course, 0 to 1 over the part of the screen that is in view. The same thing always comes the same way. */ from: number; hours: number; /** 1 for something that is due, less for the rest. */ size: number }
export interface Ahead { id: string; at: number; due: boolean }
const HOUR = 3600e3
/** How far the radar sees, in hours, and how much one ring stands for. */
export const REACH = 12
export const RING = 2
export const MOST = 9

const hash = (s: string) => { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return (h >>> 0) / 2 ** 32 }
export function echoes(all: Ahead[], now: number): Echo[] {
  const near = all.filter((a) => a.at > now && a.at - now <= REACH * HOUR).sort((a, b) => a.at - b.at).slice(0, MOST)
  const taken: number[] = []
  return near.map((a) => {
    let from = hash(a.id)
    // Two on the same course would look like one.
    for (let i = 0; i < 12 && taken.some((t) => Math.abs(((from - t + 1.5) % 1) - 0.5) < 0.055); i++) from = (from + 0.618034) % 1
    taken.push(from)
    return { from, hours: (a.at - now) / HOUR, size: a.due ? 1 : 0.62 }
  })
}
/** Where the radar's middle is, as in its shader, and how far away an hour is. The picture is always 900 high. */
const MIDDLE = [0.76, 0.66] as const
export const PER_HOUR = 75
/** How far away an hour is on a screen of this shape. A narrow one has no room for all twelve at full size, so there everything moves closer together. */
export const perHour = (shape: number) => Math.min(PER_HOUR, (Math.hypot(MIDDLE[0] * shape * 900, MIDDLE[1] * 900) * 0.86) / REACH)
/** The courses on which even the furthest thing is still on a screen of this shape: the first angle, and how far it is to the last. */
export function courses(shape: number): [start: number, wide: number] {
  const w = shape * 900, x = MIDDLE[0] * w, y = MIDDLE[1] * 900
  const far = REACH * perHour(shape) + 14
  const seen = (a: number) => { const px = x + Math.cos(a) * far, py = y + Math.sin(a) * far; return px > 14 && px < w - 14 && py > 14 && py < 886 }
  // From the furthest corner outwards both ways, for as long as it is in view.
  const corner = Math.PI + Math.atan2(y, x)
  let a = corner, b = corner
  while (b - a < 5 && seen(a - 0.02)) a -= 0.02
  while (b - a < 5 && seen(b + 0.02)) b += 0.02
  return [a, b - a]
}
export const echoText = (e: Echo[]) => (e.length ? `${e.length === MOST ? 'The next' : 'Now'} ${e.length}, the nearest in ${Math.max(1, Math.round(e[0]!.hours * 60)) < 90 ? `${Math.max(1, Math.round(e[0]!.hours * 60))} minutes` : `${Math.round(e[0]!.hours)} hours`}.` : 'Nothing is coming up, so the screen is empty.')

/** One ray of the aurora for each thing that was finished today, up to this many. */
export const RAYS = 12
export interface Ray { at: number; /** A stretch of focus and not a task or deadline. */ focus: boolean }
const sameDay = (a: number, b: number) => localDay(a) === localDay(b)
export function raysOf(d: { tasks: { done: boolean; doneAt?: number }[]; deadlines: { doneAt?: number }[]; doneLog?: { at: number }[]; focusLog: { at: number }[] }, now: number): Ray[] {
  const done = [...d.tasks.flatMap((t) => (t.done && t.doneAt ? [t.doneAt] : [])), ...d.deadlines.flatMap((x) => (x.doneAt ? [x.doneAt] : [])), ...(d.doneLog ?? []).map((x) => x.at)]
  return [...done.map((at) => ({ at, focus: false })), ...d.focusLog.map((f) => ({ at: f.at, focus: true }))].filter((r) => r.at <= now && sameDay(r.at, now)).sort((a, b) => a.at - b.at).slice(-RAYS)
}
export function rayText(r: Ray[]) {
  const f = r.filter((x) => x.focus).length, t = r.length - f
  if (!r.length) return 'Nothing is finished yet today, so there are no extra rays.'
  return `Today so far: ${[t && `${t} finished`, f && `${f} focus block${f === 1 ? '' : 's'}`].filter(Boolean).join(' and ')}${r.length === RAYS ? ', which is as many as fit' : ''}.`
}

/** Today's tokens next to a usual day: 1 is the same. Null when nothing was used today or there are too few days to compare with. */
export function tideOf(buckets: UsageBucket[] | null | undefined, now: number): { today: number; times: number } | null {
  if (!buckets) return null
  const today = localDay(now)
  const from = localDay(now - 28 * 86400e3)
  const days = new Map<string, number>()
  for (const b of buckets) if (b.day >= from && b.day <= today) days.set(b.day, (days.get(b.day) ?? 0) + b.input + b.output + b.cacheRead + b.cacheWriteShort + b.cacheWriteLong)
  const mine = days.get(today) ?? 0
  days.delete(today)
  const others = [...days.values()].filter((n) => n > 0)
  if (!mine || others.length < 3) return null
  return { today: mine, times: mine / (others.reduce((a, n) => a + n, 0) / others.length) }
}
/** How far the water stands from its usual line, -1 to 1. Twice a usual day is most of the way up. */
export const waterLine = (times: number) => Math.max(-1, Math.min(1, Math.log2(Math.max(times, 1e-3)) / 1.6))
export const tideText = (t: { times: number } | null) => (t ? `Now ${t.times >= 0.95 && t.times <= 1.05 ? 'about the same as' : `${t.times < 1 ? Math.max(1, Math.round(t.times * 100)) + '% of' : `${t.times < 10 ? t.times.toFixed(1) : Math.round(t.times)} times`}`} a usual day.` : 'No data for today, so the water stands at its usual line.')
