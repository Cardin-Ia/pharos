import { dayKey } from './numbers'
import { daysTo } from './when'

export interface CountTo { id: string; title: string; at: number; /** The day itself, like 2026-12-29, when it goes by the day. It is the same day in every time zone. */ day?: string; /** Without a time it goes by the day. */ allDay: boolean; /** Comes back on the same date. */ yearly?: true; createdAt: number }

/** The moment it counts to. One that comes back every year moves on the day after. */
export function countAt(c: Pick<CountTo, 'at' | 'day' | 'yearly' | 'allDay'>, now: number): number {
  const at = c.allDay && c.day ? new Date(`${c.day}T00:00`).getTime() : c.at
  if (!c.yearly) return at
  const d = new Date(at)
  const n = new Date(now)
  for (let y = n.getFullYear(); ; y++) {
    const leap = d.getMonth() === 1 && d.getDate() === 29 && new Date(y, 1, 29).getMonth() !== 1
    const t = new Date(y, d.getMonth(), leap ? 28 : d.getDate(), d.getHours(), d.getMinutes()).getTime()
    if (dayKey(t) >= dayKey(now)) return t
  }
}
export const inOrder = (all: CountTo[], now: number) => all.map((c) => ({ ...c, to: countAt(c, now) })).sort((a, b) => (a.to >= now ? 0 : 1) - (b.to >= now ? 0 : 1) || Math.abs(a.to - now) - Math.abs(b.to - now))

export interface Gap { past: boolean; /** Whole days by the calendar. */ days: number; d: number; h: number; m: number; s: number }
export function gap(to: number, now: number): Gap {
  const ms = Math.abs(to - now)
  const s = Math.floor(ms / 1000)
  return { past: to < now, days: Math.abs(daysTo(to, now)), d: Math.floor(s / 86400), h: Math.floor((s % 86400) / 3600), m: Math.floor((s % 3600) / 60), s: s % 60 }
}
/** How far along it is, from the day it was added, or over the year for one that comes back. */
export function partDone(c: CountTo, now: number): number {
  const to = countAt(c, now)
  const d = new Date(to)
  const from = c.yearly ? new Date(d.getFullYear() - 1, d.getMonth(), d.getDate()).getTime() : c.createdAt
  return to <= now ? 1 : Math.min(1, Math.max(0, (now - from) / Math.max(1, to - from)))
}
