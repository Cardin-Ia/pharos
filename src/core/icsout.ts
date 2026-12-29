import type { Deadline, Reminder, Repeat, Task } from './types'

export interface Dated { reminders?: Reminder[]; deadlines?: Deadline[]; tasks?: Task[] }
export interface OutOptions {
  /** How many minutes before a deadline or task the calendar should ring. More than one is fine, none keeps it silent. */
  leads?: number[]
  now?: number
}

const two = (n: number) => String(n).padStart(2, '0')
const date = (d: Date) => `${String(d.getFullYear()).padStart(4, '0')}${two(d.getMonth() + 1)}${two(d.getDate())}`
const utc = (at: number) => `${new Date(at).toISOString().replace(/[-:]|\.\d+/g, '')}`
/**
 * A time without a zone, which means "whatever the clock on the wall says". A daily repeat at 9 AM stays at 9 AM
 * when the clocks change. In UTC it would drift to 8 or 10 for half of the year.
 */
const floating = (at: number, clock?: number) => { const d = new Date(at); return `${date(d)}T${clock === undefined ? `${two(d.getHours())}${two(d.getMinutes())}${two(d.getSeconds())}` : `${two(Math.floor(clock / 60))}${two(clock % 60)}00`}` }

const escape = (s: string) => s.replace(/\r\n?/g, '\n').replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, ' ').replace(/[\\;,]/g, '\\$&').replace(/\n/g, '\\n')

/** Lines may hold 75 bytes. Longer ones go on in the next line after a space, and never break inside a character. */
export function fold(line: string): string {
  let out = ''
  let used = 0
  for (const c of line) {
    const p = c.codePointAt(0)!
    const size = p < 0x80 ? 1 : p < 0x800 ? 2 : p < 0x10000 ? 3 : 4
    if (used + size > 75) { out += '\r\n '; used = 1 }
    out += c
    used += size
  }
  return out
}

const DAYS = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA']
/** When a repeat starts and how it goes on, in the words of a calendar file. Now and then it takes two of them. */
export function repeatRules(r: Repeat, at: number): { at: number; rule: string; not?: number[] }[] {
  const d = new Date(at)
  const n = Math.max(1, Math.floor(r.n))
  const every = n > 1 ? `;INTERVAL=${n}` : ''
  const day = r.day ?? d.getDate()
  const one = (rule: string) => [{ at, rule }]
  if (r.every === 'hour') return one(`FREQ=HOURLY${every}`)
  if (r.every === 'day') return one(`FREQ=DAILY${every}`)
  if (r.every === 'week') return one(`FREQ=WEEKLY${every};WKST=SU;BYDAY=${[...new Set(r.days?.length ? r.days : [d.getDay()])].sort().map((x) => DAYS[x]).join(',')}`)
  if (r.every === 'year') {
    // Only February 29 is missing in some years. The last day of the month is the 28th then.
    const month = d.getMonth()
    return one(`FREQ=YEARLY${every};BYMONTH=${month + 1};BYMONTHDAY=${month === 1 && day > 28 ? -1 : day}`)
  }
  if (day <= 28) return one(`FREQ=MONTHLY${every};BYMONTHDAY=${day}`)
  if (day >= 31) return one(`FREQ=MONTHLY${every};BYMONTHDAY=-1`)
  // The 29th and 30th are only missing in February. One rule can say that too, but several calendars read it wrong
  // and ring three times a month, so February gets an entry of its own.
  const step = (k: number) => { const x = new Date(at); x.setDate(1); x.setMonth(x.getMonth() + k * n); x.setDate(x.getMonth() === 1 ? new Date(x.getFullYear(), 2, 0).getDate() : day); return x }
  const steps = Array.from({ length: 12 }, (_, k) => step(k))
  const feb = steps.find((x) => x.getMonth() === 1)
  const rest = steps.find((x) => x.getMonth() !== 1)
  let years = 1
  while ((years * 12) % n) years++
  // In a leap year the 29th is there after all, and would come twice. Sixty years of those is plenty.
  const leap = Array.from({ length: day === 29 ? 61 : 0 }, (_, i) => new Date(d.getFullYear() + i, 1, 29, d.getHours(), d.getMinutes(), d.getSeconds())).filter((x) => x.getMonth() === 1 && +x > at)
  return [
    ...(rest ? [{ at: +rest, rule: `FREQ=MONTHLY${every};BYMONTHDAY=${day}`, ...(leap.length && { not: leap.map(Number) }) }] : []),
    ...(feb ? [{ at: +feb, rule: `FREQ=YEARLY${years > 1 ? `;INTERVAL=${years}` : ''};BYMONTH=2;BYMONTHDAY=-1` }] : []),
  ].sort((a, b) => a.at - b.at)
}

const alarm = (title: string, minutes: number) => ['BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${escape(title)}`, `TRIGGER:${minutes ? `${minutes < 0 ? '-' : ''}PT${Math.abs(minutes)}M` : 'PT0S'}`, 'END:VALARM']
/** For a day without a time, "before" counts back from 9 in the morning. Midnight would ring while people sleep. */
const MORNING = 9 * 60

/**
 * Reminders, deadlines and dated tasks as the text of an .ics file. What is done or has already rung stays out.
 * Every entry keeps its UID, so bringing a newer file into the same calendar updates it instead of adding it twice.
 */
export function toICal({ reminders = [], deadlines = [], tasks = [] }: Dated, { leads = [60], now = Date.now() }: OutOptions = {}): string {
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Pharos//Pharos//EN', 'CALSCALE:GREGORIAN', 'X-WR-CALNAME:Pharos']
  const add = (uid: string, title: string, when: string[], alarms: number[], more: string[] = []) => {
    lines.push('BEGIN:VEVENT', `UID:${escape(uid)}@pharos`, `DTSTAMP:${utc(now)}`, ...when, `SUMMARY:${escape(title)}`, ...more,
      // Nothing here takes up time, so it should not make anyone look busy.
      'TRANSP:TRANSPARENT', ...[...new Set(alarms)].flatMap((m) => alarm(title, m)), 'END:VEVENT')
  }
  const done = {
    task: new Set(tasks.filter((t) => t.done).map((t) => t.id)),
    deadline: new Set(deadlines.filter((d) => d.doneAt).map((d) => d.id)),
  }
  const open = reminders.filter((r) => (!r.firedAt || r.repeat) && (!r.before || !done[r.before.kind].has(r.before.id)))
  const dated = [
    ...deadlines.filter((d) => !d.doneAt).map((d) => ({ kind: 'deadline' as const, id: d.id, title: d.title, at: d.at, day: false, tag: d.tag })),
    ...tasks.flatMap((t) => (!t.done && t.due ? [{ kind: 'task' as const, id: t.id, title: t.title, at: t.due, day: !!t.dueDay, tag: undefined }] : [])),
  ]
  const joined = new Set<Reminder>()
  for (const x of dated) {
    // A reminder that goes by this one rings as part of it, rather than being an entry of its own.
    const mine = open.filter((r) => r.before?.kind === x.kind && r.before.id === x.id)
    for (const r of mine) joined.add(r)
    add(`${x.kind}-${x.id}`, x.title, [x.day ? `DTSTART;VALUE=DATE:${date(new Date(x.at))}` : `DTSTART:${utc(x.at)}`],
      [...leads.map((m) => (x.day ? MORNING : 0) - Math.round(m)), ...mine.map((r) => Math.round((r.at - (x.day ? new Date(x.at).setHours(0, 0, 0, 0) : x.at)) / 60e3))], x.tag ? [`CATEGORIES:${escape(x.tag)}`] : [])
  }
  for (const r of open) {
    if (joined.has(r)) continue
    if (!r.repeat) { add(`reminder-${r.id}`, r.title, [`DTSTART:${utc(r.at)}`], [0]); continue }
    // Every so many hours is a stretch of real time, which a clock change does not make longer or shorter.
    const time = (at: number) => (r.repeat!.every === 'hour' ? utc(at) : floating(at, r.repeat!.clock))
    repeatRules(r.repeat, r.at).forEach((x, i) => add(`reminder-${r.id}${i ? `-${i + 1}` : ''}`, r.title, [`DTSTART:${time(x.at)}`, `RRULE:${x.rule}`, ...(x.not ? [`EXDATE:${x.not.map(time).join(',')}`] : [])], [0]))
  }
  lines.push('END:VCALENDAR')
  return `${lines.map(fold).join('\r\n')}\r\n`
}
