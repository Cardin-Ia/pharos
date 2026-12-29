import ICAL from 'ical.js'
import type { CalEvent } from './types'

/** Enough for an event every hour for 25 years. */
const MOST = 220_000
/** More copies of one event than this in the window is not something anyone can read. */
const SHOWN = 3000

type Series = InstanceType<typeof ICAL.Event>
type Time = InstanceType<typeof ICAL.Time>
/** What ical.js asks of a rule: the copy it is at, and a way to the one after that. */
interface Steps { completed: boolean; last: Time; next(): Time | null }

const UNIT: Record<string, number> = { SECONDLY: 1, MINUTELY: 60, HOURLY: 3600 }
const DAY = 86400
const gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : a)
/** The time on the event's own clock, as seconds. Its zone is left out, because repeats step along that clock. */
const wall = (t: Time) => Date.UTC(t.year, t.month - 1, t.day, t.hour, t.minute, t.second) / 1000
const timeAt = (s: number, like: Time) => {
  const d = new Date(s * 1000)
  return new ICAL.Time({ year: d.getUTCFullYear(), month: d.getUTCMonth() + 1, day: d.getUTCDate(), hour: d.getUTCHours(), minute: d.getUTCMinutes(), second: d.getUTCSeconds(), isDate: like.isDate }, like.zone)
}

/** What the event's own clock says at this moment, in milliseconds like any other. */
const clockAt = (ms: number, { zone }: Time) => wall(zone === ICAL.Timezone.localTimezone ? ICAL.Time.fromJSDate(new Date(ms), false) : ICAL.Time.fromJSDate(new Date(ms), true).convertToZone(zone))

/**
 * Repeats by the hour, minute or second, worked out with plain numbers from `from` on. Whole hours and days that the
 * rule leaves out are stepped over at once, and so is everything before `from`, which is only counted.
 * Null when the rule has a part that does not simply leave copies out.
 */
function steps(r: any, start: Time, from: number, to: number): Steps | null {
  const by: Record<string, any[]> = r.parts ?? {}
  const size = UNIT[r.freq]
  const may = ['BYDAY', 'BYMONTHDAY', 'BYMONTH', ...(size === 3600 ? [] : ['BYHOUR']), ...(size === 1 ? ['BYMINUTE'] : [])]
  if (!size || start.isDate || Object.keys(by).some((p) => !may.includes(p))) return null
  const every = size * (r.interval || 1)
  const s0 = wall(start)
  const only = (p: string) => by[p] && new Set(by[p].map(Number))
  const [hours, minutes, dates, months] = ['BYHOUR', 'BYMINUTE', 'BYMONTHDAY', 'BYMONTH'].map(only)
  const days = by.BYDAY
  let known = NaN, fits = true
  const dayFits = (n: number) => {
    if (n === known) return fits
    known = n
    const d = new Date(n * DAY * 1000)
    const date = d.getUTCDate()
    const left = () => new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate() - date
    return (fits = (!months || months.has(d.getUTCMonth() + 1)) && (!dates || dates.has(date) || dates.has(-1 - left())) && (!days || days.includes(['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'][d.getUTCDay()])))
  }
  /** Whether the rule lets this second through, and until when that answer holds. */
  const look = (t: number): [boolean, number] => {
    const end = (unit: number) => (Math.floor(t / unit) + 1) * unit
    if ((days || dates || months) && !dayFits(Math.floor(t / DAY))) return [false, end(DAY)]
    if (hours && !hours.has(Math.floor(t / 3600) % 24)) return [false, end(3600)]
    if (minutes && !minutes.has(Math.floor(t / 60) % 60)) return [false, end(60)]
    return [true, minutes ? end(60) : hours ? end(3600) : days || dates || months ? end(DAY) : Infinity]
  }
  const reach = (t: number) => Math.ceil((t - s0) / every)
  const most = r.count || Infinity
  // The first copy is the event itself. It counts even when the rule would leave its day out.
  let k = 0, n = 1
  if (from > s0) {
    if (r.count) for (k = 1; n < most && s0 + k * every < from;) {
      const [ok, end] = look(s0 + k * every)
      const next = reach(Math.min(end, from))
      if (ok) n += next - k
      k = next
    }
    else k = Math.max(1, reach(from))
    n++
  }
  const it: Steps = {
    completed: false, last: start,
    next() {
      for (; n <= most; ) {
        const t = s0 + k * every
        if (t > to) break
        const [ok, end] = k ? look(t) : [true, 0]
        if (!ok) { k = reach(end); continue }
        k++; n++
        const at = timeAt(t, start)
        if (r.until && at.compare(r.until) > 0) break
        return (it.last = at)
      }
      it.completed = true
      return null
    },
  }
  it.next()
  return it
}

/**
 * Walks through the copies of an event. A repeat by the hour, minute or second would take a long walk from its first
 * day to the first one that matters, so it starts close to there, with the same ones left.
 */
function walk(e: Series, from: number, to: number): { next(): Time | null } {
  const rules = e.component.getAllProperties('rrule').map((p) => p.getFirstValue() as any)
  const [r] = rules
  const size = UNIT[r?.freq]
  if (rules.length !== 1 || !size) return e.iterator()
  const s0 = wall(e.startDate)
  // Two hours to spare, for a clock that is put forward or back on the way.
  let near = clockAt(from, e.startDate) - 7200
  // From midnight, because a day that is left out as a whole is only recognised at its first copy.
  if (e.component.hasProperty('exdate')) near = Math.floor(near / DAY) * DAY
  const quick = steps(r, e.startDate, near, clockAt(to, e.startDate) + 7200)
  if (quick) {
    const it = e.iterator(near > s0 ? timeAt(near, e.startDate) : undefined)
    Object.assign(it, { ruleIterators: [quick] })
    return it
  }
  if (r.count) return e.iterator()
  // Whole days that are also a whole number of repeats, so every other part of the rule still falls the same way.
  const every = size * (r.interval || 1)
  const days = every / gcd(every, DAY)
  const jump = Math.floor(Math.floor((near - s0) / DAY) / days) * days
  return e.iterator(jump > 0 ? timeAt(s0 + jump * DAY, e.startDate) : undefined)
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
    const long = Math.max(0, ...[e, ...mine].map((x) => (x.endDate ?? x.startDate).toUnixTime() - x.startDate.toUnixTime())) + Math.max(0, ...moved) + DAY
    const it = walk(e, from - (long - DAY) * 1000, to + early * 1000)
    let shown = 0
    for (let i = 0; ; i++) {
      const next = it.next()
      if (!next) break
      const at = next.toUnixTime()
      // Floating dates use local time on screen, but toUnixTime treats their fields as UTC.
      const instant = next.zone === ICAL.Timezone.localTimezone ? next.toJSDate().getTime() : at * 1000
      if (instant - early * 1000 > to) break
      // Gone through as many as is reasonable and still not there: say so instead of showing an empty day.
      if (i >= MOST) { cut(e.summary || 'Untitled event'); break }
      if (instant + long * 1000 < from || skip.has(at)) continue
      const d = e.getOccurrenceDetails(next)
      if (push(d.item, d.startDate.toJSDate(), d.endDate.toJSDate()) && ++shown > SHOWN) { out.pop(); cut(e.summary || 'Untitled event'); break }
    }
  }
  return out.sort((a, b) => a.start - b.start)
}
