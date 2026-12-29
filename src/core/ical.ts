import ICAL from 'ical.js'
import type { CalEvent } from './types'

/** Expands an .ics file, repeating events included, into plain events inside a time window. */
export function parseICal(text: string, from: number, to: number, calendar?: string): CalEvent[] {
  const root = new ICAL.Component(ICAL.parse(text))
  for (const tz of root.getAllSubcomponents('vtimezone')) ICAL.TimezoneService.register(tz)
  const name = calendar ?? (root.getFirstPropertyValue('x-wr-calname') as string | null) ?? undefined
  const events = root.getAllSubcomponents('vevent').map((c) => new ICAL.Event(c))
  const exceptions = new Map<string, InstanceType<typeof ICAL.Event>[]>()
  for (const e of events) if (e.isRecurrenceException()) exceptions.set(e.uid, [...(exceptions.get(e.uid) ?? []), e])
  const out: CalEvent[] = []
  const push = (e: InstanceType<typeof ICAL.Event>, start: Date, end: Date) => {
    if (end.getTime() < from || start.getTime() > to) return
    if (String(e.component.getFirstPropertyValue('status') ?? '').toUpperCase() === 'CANCELLED') return
    out.push({
      uid: `${e.uid}:${start.getTime()}`, title: e.summary || 'Untitled event', start: start.getTime(), end: end.getTime(),
      allDay: !!e.startDate?.isDate, location: e.location || undefined,
      url: (e.component.getFirstPropertyValue('url') as string | null) ?? undefined, calendar: name,
    })
  }
  for (const e of events) {
    if (e.isRecurrenceException() || !e.startDate) continue
    if (!e.isRecurring()) {
      push(e, e.startDate.toJSDate(), (e.endDate ?? e.startDate).toJSDate())
      continue
    }
    for (const x of exceptions.get(e.uid) ?? []) e.relateException(x)
    const it = e.iterator()
    for (let i = 0; i < 5000; i++) {
      const next = it.next()
      if (!next) break
      const d = e.getOccurrenceDetails(next)
      if (d.startDate.toJSDate().getTime() > to) break
      push(d.item, d.startDate.toJSDate(), d.endDate.toJSDate())
    }
  }
  return out.sort((a, b) => a.start - b.start)
}
