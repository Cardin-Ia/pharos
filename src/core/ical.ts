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
function startNear(e: Series, from: number): { at?: InstanceType<typeof ICAL.Time>; last?: number } {
  const rules = e.component.getAllProperties('rrule').map((p) => p.getFirstValue() as any)
  const [r] = rules
  const size = r?.freq === 'MINUTELY' ? 60 : r?.freq === 'SECONDLY' ? 1 : 0
  if (rules.length !== 1 || !size) return {}
  // With a count, the last copy can only be worked out when nothing else in the rule leaves any out.
  if (r.count && Object.keys(r.parts ?? {}).length) return {}
  // Whole days that are also a whole number of repeats, so every other part of the rule still falls the same way.
  const every = size * (r.interval || 1)
  const end = e.startDate.clone()
  if (r.count) end.addDuration(ICAL.Duration.fromSeconds(every * (r.count - 1)))
  const last = r.count ? end.toUnixTime() : undefined
  const gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : a)
  const days = every / gcd(every, 86400)
  const ahead = Math.floor((from / 1000 - e.startDate.toUnixTime()) / 86400) - 2
  const jump = Math.floor(ahead / days) * days
  if (jump <= 0) return { last }
  const t = e.startDate.clone()
  t.addDuration(ICAL.Duration.fromSeconds(jump * 86400))
  // Settles the date once. Left as January 1 plus 400 days, it would be worked out again for every copy.
  t.toString()
  return { at: t, last }
}

/** Expands an .ics file, repeating events included, into plain events inside a time window. */
export function parseICal(text: string, from: number, to: number, calendar?: string, cut: (title: string) => void = () => {}): CalEvent[] {
  // ical.js resolves VTIMEZONE from this calendar. Global registration would affect later files.
  const root = new ICAL.Component(ICAL.parse(text))
  const name = calendar ?? (root.getFirstPropertyValue('x-wr-calname') as string | null) ?? undefined
  const events = root.getAllSubcomponents('vevent').map((c) => new ICAL.Event(c))
  // An occurrence that was moved or changed is an event of its own. The series only has to leave its old place empty.
  const changed = new Map<string, Series[]>()
  for (const e of events) if (e.isRecurrenceException()) changed.set(e.uid, [...(changed.get(e.uid) ?? []), e])
  const out: CalEvent[] = []
  const series = new Set(events.filter((e) => e.isRecurring()).map((e) => e.uid))
  const push = (e: Series, start: Date, end: Date) => {
    if (end.getTime() < from || start.getTime() > to) return false
    if (String(e.component.getFirstPropertyValue('status') ?? '').toUpperCase() === 'CANCELLED') return false
    out.push({
      uid: `${e.uid}:${start.getTime()}`, title: e.summary || 'Untitled event', start: start.getTime(), end: end.getTime(),
      allDay: !!e.startDate?.isDate, location: e.location || undefined,
      url: (e.component.getFirstPropertyValue('url') as string | null) ?? undefined, calendar: name,
    })
    return true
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
    // "All after this" can move the rest earlier or later than the series itself says.
    const moved = mine.filter((x) => x.modifiesFuture()).map((x) => x.startDate.toUnixTime() - x.recurrenceId.toUnixTime())
    const early = Math.max(0, ...moved.map((m) => -m))
    const long = Math.max(0, ...[e, ...mine].map((x) => (x.endDate ?? x.startDate).toUnixTime() - x.startDate.toUnixTime())) + Math.max(0, ...moved) + 86400
    const near = startNear(e, from - long * 1000)
    if (near.last !== undefined && (near.last + long) * 1000 < from) continue
    const it = e.iterator(near.at)
    let shown = 0
    for (let i = 0; ; i++) {
      const next = it.next()
      if (!next) break
      const at = next.toUnixTime()
      // Floating dates use local time on screen, but toUnixTime treats their fields as UTC.
      const instant = next.zone === ICAL.Timezone.localTimezone ? next.toJSDate().getTime() : at * 1000
      if (instant - early * 1000 > to || at > (near.last ?? Infinity)) break
      // Gone through as many as is reasonable and still not there: say so instead of showing an empty day.
      if (i >= MOST) { cut(e.summary || 'Untitled event'); break }
      if (instant + long * 1000 < from || skip.has(at)) continue
      const d = e.getOccurrenceDetails(next)
      if (push(d.item, d.startDate.toJSDate(), d.endDate.toJSDate()) && ++shown > SHOWN) { out.pop(); cut(e.summary || 'Untitled event'); break }
    }
  }
  return out.sort((a, b) => a.start - b.start)
}
