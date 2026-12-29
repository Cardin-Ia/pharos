import ICAL from 'ical.js'
import type { CalEvent } from './types'

/** Enough for an event every hour for 25 years. */
const MOST = 220_000

/** Expands an .ics file, repeating events included, into plain events inside a time window. */
export function parseICal(text: string, from: number, to: number, calendar?: string): CalEvent[] {
  const root = new ICAL.Component(ICAL.parse(text))
  for (const tz of root.getAllSubcomponents('vtimezone')) ICAL.TimezoneService.register(tz)
  const name = calendar ?? (root.getFirstPropertyValue('x-wr-calname') as string | null) ?? undefined
  const events = root.getAllSubcomponents('vevent').map((c) => new ICAL.Event(c))
  // An occurrence that was moved or changed is an event of its own. The series only has to leave its old place empty.
  const changed = new Map<string, InstanceType<typeof ICAL.Event>[]>()
  for (const e of events) if (e.isRecurrenceException()) changed.set(e.uid, [...(changed.get(e.uid) ?? []), e])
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
    if (!e.startDate) continue
    if (!e.isRecurring()) {
      push(e, e.startDate.toJSDate(), (e.endDate ?? e.startDate).toJSDate())
      continue
    }
    const mine = changed.get(e.uid) ?? []
    const skip = new Set(mine.filter((x) => !x.modifiesFuture()).map((x) => x.recurrenceId.toUnixTime()))
    for (const x of mine) if (x.modifiesFuture()) e.relateException(x)
    const long = Math.max(0, (e.endDate ?? e.startDate).toUnixTime() - e.startDate.toUnixTime()) + 86400
    const it = e.iterator()
    for (let i = 0; i < MOST; i++) {
      const next = it.next()
      if (!next) break
      const at = next.toUnixTime()
      if (at * 1000 > to) break
      if ((at + long) * 1000 < from || skip.has(at)) continue
      const d = e.getOccurrenceDetails(next)
      push(d.item, d.startDate.toJSDate(), d.endDate.toJSDate())
    }
  }
  return out.sort((a, b) => a.start - b.start)
}
