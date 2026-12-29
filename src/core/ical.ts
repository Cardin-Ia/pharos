import ICAL from 'ical.js'
import type { CalEvent } from './types'

/** Enough for an event every hour for 25 years. */
const MOST = 220_000
/** More copies of one event than this in the window is not something anyone can read. */
const SHOWN = 3000

type Series = InstanceType<typeof ICAL.Event>
/**
 * An event that repeats by the minute or second would take a long walk from its first day to today. When its rule
 * does not count its copies, starting a whole number of repeats later gives the same ones.
 */
function startNear(e: Series, from: number): InstanceType<typeof ICAL.Time> | undefined {
  const rules = e.component.getAllProperties('rrule').map((p) => p.getFirstValue() as any)
  const [r] = rules
  const size = r?.freq === 'MINUTELY' ? 60 : r?.freq === 'SECONDLY' ? 1 : 0
  if (rules.length !== 1 || !size || r.count) return undefined
  // Whole days that are also a whole number of repeats, so every other part of the rule still falls the same way.
  const every = size * (r.interval || 1)
  const gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : a)
  const days = every / gcd(every, 86400)
  const ahead = Math.floor((from / 1000 - e.startDate.toUnixTime()) / 86400) - 2
  const jump = Math.floor(ahead / days) * days
  if (jump <= 0) return undefined
  const t = e.startDate.clone()
  t.addDuration(ICAL.Duration.fromSeconds(jump * 86400))
  return t
}

/** Expands an .ics file, repeating events included, into plain events inside a time window. */
export function parseICal(text: string, from: number, to: number, calendar?: string, cut: (title: string) => void = () => {}): CalEvent[] {
  const root = new ICAL.Component(ICAL.parse(text))
  for (const tz of root.getAllSubcomponents('vtimezone')) ICAL.TimezoneService.register(tz)
  const name = calendar ?? (root.getFirstPropertyValue('x-wr-calname') as string | null) ?? undefined
  const events = root.getAllSubcomponents('vevent').map((c) => new ICAL.Event(c))
  // An occurrence that was moved or changed is an event of its own. The series only has to leave its old place empty.
  const changed = new Map<string, Series[]>()
  for (const e of events) if (e.isRecurrenceException()) changed.set(e.uid, [...(changed.get(e.uid) ?? []), e])
  const out: CalEvent[] = []
  const series = new Set(events.filter((e) => e.isRecurring()).map((e) => e.uid))
  const push = (e: Series, start: Date, end: Date) => {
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
    // "This and everything after" comes out of its series below, and is not an event of its own on top of that.
    if (e.isRecurrenceException() && e.modifiesFuture() && series.has(e.uid)) continue
    if (!e.isRecurring()) {
      push(e, e.startDate.toJSDate(), (e.endDate ?? e.startDate).toJSDate())
      continue
    }
    const mine = changed.get(e.uid) ?? []
    const skip = new Set(mine.filter((x) => !x.modifiesFuture()).map((x) => x.recurrenceId.toUnixTime()))
    for (const x of mine) if (x.modifiesFuture()) e.relateException(x)
    const long = Math.max(0, (e.endDate ?? e.startDate).toUnixTime() - e.startDate.toUnixTime()) + 86400
    const it = e.iterator(startNear(e, from))
    let shown = 0
    for (let i = 0; i < MOST; i++) {
      const next = it.next()
      if (!next) break
      const at = next.toUnixTime()
      if (at * 1000 > to) break
      if ((at + long) * 1000 < from || skip.has(at)) continue
      if (++shown > SHOWN) { cut(e.summary || 'Untitled event'); break }
      const d = e.getOccurrenceDetails(next)
      push(d.item, d.startDate.toJSDate(), d.endDate.toJSDate())
    }
  }
  return out.sort((a, b) => a.start - b.start)
}
