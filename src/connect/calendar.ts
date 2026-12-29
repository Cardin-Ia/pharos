import { dayKey, plusDays } from '../core/numbers'
import { safeUrl } from '../core/notify'
import type { CalEvent } from '../core/types'
import type { CalendarData } from '../store/live'
import { odd, type Source } from './types'

export interface Agenda extends CalendarData { limit?: string }
export const pages = 10
export const pageNote = 'Some events may be missing after the first 10 pages.'

// A calendar day runs between two local midnights, including when the clocks change.
// `day` is the one somebody is looking at.
export const span = (now: number, day = now) => ({ from: plusDays(Math.min(day, now), -35), to: plusDays(Math.max(day, now), 91) })
/** A calendar knows from when to when it has everything. Matches and the like have a date too, but say nothing about the other days. */
export const isCalendar = (s?: Pick<Source, 'group' | 'events'>) => !!s?.events && s.group === 'Calendars'
export function midnight(date: string) {
  if (!/^\d{4}-\d\d-\d\d$/.test(date)) return NaN
  const t = new Date(date + 'T00:00:00').getTime()
  return dayKey(t) === date ? t : NaN
}

export function event(name: string, e: CalEvent): CalEvent {
  if (!e.uid || !Number.isFinite(e.start) || !Number.isFinite(e.end) || e.end < e.start) throw odd(name)
  // A whole series shares one iCalendar UID. Use the same occurrence key as parseICal.
  return { ...e, uid: e.uid + ':' + e.start, title: String(e.title || 'Untitled event'), url: safeUrl(e.url) }
}

export function distinct(events: CalEvent[], known: CalEvent[] = []) {
  const ids = new Set<string>(), times = new Set<string>()
  const fresh = (e: CalEvent) => {
    const key = e.start + ':' + e.end + ':' + e.title.trim().toLowerCase()
    const show = !ids.has(e.uid) && !times.has(key)
    ids.add(e.uid)
    times.add(key)
    return show
  }
  known.forEach(fresh)
  return events.filter(fresh).sort((a, b) => a.start - b.start)
}

export function byDay(times: number[]) {
  const days = new Map<string, number>()
  for (const t of times) {
    const day = dayKey(t)
    days.set(day, (days.get(day) ?? 0) + 1)
  }
  return days
}

export function eventCount(events: CalEvent[]) {
  return { name: 'Events', days: byDay(events.map((e) => e.start)), unit: (n: number) => n + (n === 1 ? ' event' : ' events') }
}

export const agenda = {
  group: 'Calendars', icon: 'calendar', web: true, every: 10 * 60e3,
  found: (d) => `Found ${d.events.length} event${d.events.length === 1 ? '' : 's'}${d.limit ? '. ' + d.limit : ''}`,
  events: (d) => d.events,
  // The event reminder in the engine already sends the signal at the chosen time.
  facts: (d, _, now) => {
    const tomorrow = plusDays(now, 1)
    const e = d.events.find((e) => !e.allDay && e.start > now && e.start < tomorrow)
    return e ? [{ id: e.uid, text: `${e.title} starts at ${new Date(e.start).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}.`, weight: 6, url: e.url }] : []
  },
  counts: (d) => [eventCount(d.events)],
} satisfies Partial<Source<Agenda>>

export function sample(now: number, title: string, hours: number): Agenda {
  const start = now + hours * 3600e3
  return { ...span(now), events: [{ uid: title, title, start, end: start + 3600e3, allDay: false }] }
}
