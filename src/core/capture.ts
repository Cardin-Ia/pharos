import { MONTH, nextTime, readRepeat, type Trouble } from './repeat'
import type { Priority, Repeat } from './types'

export type Capture =
  | { kind: 'task'; title: string; due?: number; dueDay?: boolean; /** Also remind this long before it is due. */ remind?: number }
  | { kind: 'reminder'; title: string; at: number; priority: Priority; repeat?: Repeat }
  /** "remind me 2 hours before the essay is due". Which one is meant is looked up among the things that have a date. */
  | { kind: 'before'; ms: number; words: string }
  | { kind: 'timer'; minutes: number; label?: string; /** A focus block, which counts toward the statistics. */ work?: true }
  | { kind: 'note'; text: string }
  | { kind: 'deadline'; title: string; at: number; remind?: number }

const DAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday']
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec']

/** Pulls a time phrase out of plain text: "in 20m", "tomorrow 9am", "friday at 17:30", "jan 14". */
export function parseWhen(text: string, now = new Date()): { at: number; rest: string; /** A time was given, and not only a day. */ timed: boolean; /** A day was named. */ dated?: true; /** The time on the clock that was asked for, in minutes, also when that day skips it. */ clock?: number } | null {
  let s = ` ${text.replace(/[!.,;]+\s*$/, '')} `
    .replace(/\s(in\s+)half\s+an\s+hour(?=\s)/i, ' $130 minutes').replace(/\s(in\s+)an?\s+(?=(?:minute|hour|day|week)\s)/i, ' $11 ')
  const rel = s.match(/\s(?:in\s+)(\d+(?:\.\d+)?)\s*(m|min|mins|minutes?|h|hr|hrs|hours?|d|days?|w|weeks?)\s/i)
  if (rel) {
    const unit = rel[2]![0]!.toLowerCase()
    const ms = parseFloat(rel[1]!) * (unit === 'm' ? 60e3 : unit === 'h' ? 3600e3 : unit === 'd' ? 86400e3 : 604800e3)
    return { at: now.getTime() + ms, rest: s.replace(rel[0], ' ').trim(), timed: true }
  }
  let day: Date | null = null
  const take = (re: RegExp) => {
    const m = s.match(re)
    if (m) s = s.replace(m[0], ' ')
    return m
  }
  const base = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  /** Hours for the words people use in place of a time. */
  let part: number | null = null
  if (take(/\s(?:at\s+)?noon(?=\s)/i)) part = 12
  else if (take(/\s(?:at\s+)?midnight(?=\s)/i)) part = 24
  else if (take(/\stonight(?=\s)/i)) { part = 20; day = new Date(base) }
  else {
    const p = s.match(/\s(?:in\s+the|this|(?=\w+\s)(?:on\s+)?(tomorrow|today|(?:sun|mon|tues|wednes|thurs|fri|satur)day))\s+(morning|afternoon|evening|night)(?=\s)/i)
    if (p) { part = { morning: 9, afternoon: 15, evening: 19, night: 21 }[p[2]!.toLowerCase()]!; s = s.replace(p[0], p[1] ? ` ${p[1]} ` : ' ') }
  }
  if (day) { /* tonight */ }
  else if (take(/\s(?:on\s+)?today(?=\s)/i)) day = new Date(base)
  else if (take(/\s(?:on\s+)?tomorrow(?=\s)/i)) { day = new Date(base); day.setDate(day.getDate() + 1) }
  else {
    const wd = take(new RegExp(`\\s(?:on\\s+|by\\s+|next\\s+)?(${DAYS.join('|')}|sun|mon|tues?|wed|thu(?:rs)?|fri|sat)(?=\\s)`, 'i'))
    if (wd) {
      const target = DAYS.findIndex((d) => d.startsWith(wd[1]!.toLowerCase().slice(0, 3)))
      day = new Date(base)
      day.setDate(day.getDate() + (((target - day.getDay() + 7) % 7) || 7))
    } else {
      const md = take(new RegExp(`\\s(?:on\\s+|by\\s+)?(${MONTHS.join('|')})[a-z]*\\.?\\s+(\\d{1,2})(?:st|nd|rd|th)?(?:,?\\s+(\\d{4}))?(?=\\s)`, 'i'))
      if (md) {
        const month = MONTHS.indexOf(md[1]!.toLowerCase().slice(0, 3))
        // Without a year it is the next time that date comes round. February 30 never does.
        const first = md[3] ? +md[3] : now.getFullYear()
        for (let y = first; y <= (md[3] ? first : first + 8) && !day; y++) {
          const d = new Date(y, month, +md[2]!)
          if (d.getMonth() === month && (md[3] || d >= base)) day = d
        }
        if (!day) return null
      }
    }
  }
  const tm = take(/\s(?:at\s+|by\s+)?(\d{1,2})(?::(\d{2}))?\s*(am|pm)(?=\s)/i) ?? take(/\s(?:at\s+|by\s+)?(\d{1,2}):(\d{2})()(?=\s)/)
  // Something that looks like a time but is not one. Guessing would put the alert at the wrong hour.
  if (!tm && /\s\d{1,2}:(?=[\d\s])|\s(?:at|by)\s+\d{1,2}(?=[\s.,:h]|[ap]\b)/i.test(s)) return null
  if (!day && !tm && part === null) return null
  const at = day ?? new Date(base)
  let clock = part === null ? null : (part % 24) * 60
  if (tm) {
    let h = +tm[1]!
    const ap = tm[3]?.toLowerCase()
    if (ap === 'pm' && h < 12) h += 12
    if (ap === 'am' && h === 12) h = 0
    if (h > 23 || +(tm[2] || 0) > 59 || (ap && (+tm[1]! < 1 || +tm[1]! > 12))) return null
    const minutes = +(tm[2] || 0)
    clock = h * 60 + minutes
    at.setHours(h, minutes, 0, 0)
    if (!day && at.getTime() <= now.getTime()) {
      at.setDate(at.getDate() + 1)
      // Today may have skipped the requested hour when the clocks went forward.
      at.setHours(h, minutes, 0, 0)
    }
  } else {
    at.setHours(part ?? 9, 0, 0, 0)
    // "today" said in the afternoon means later today, not this morning.
    if (part === null && at.getTime() <= now.getTime() && at.toDateString() === now.toDateString() && day) { at.setHours(18, 0, 0, 0); if (at <= now) at.setTime(Math.min(now.getTime() + 3600e3, new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59).getTime())) }
    if (!day && at.getTime() <= now.getTime()) { at.setDate(at.getDate() + 1); if (part !== 24) at.setHours(part ?? 9, 0, 0, 0) }
  }
  return { at: at.getTime(), rest: s.replace(/\s+/g, ' ').trim(), timed: !!tm || part !== null, ...(day && { dated: true as const }), clock: clock ?? at.getHours() * 60 + at.getMinutes() }
}

const UNIT = { m: 60e3, h: 3600e3, d: 86400e3, w: 604800e3 }
const LONG = '(half\\s+an|an?|\\d+(?:\\.\\d+)?)\\s*(m|min|mins|minutes?|h|hr|hrs|hours?|d|days?|w|weeks?)'
const long = (n: string, u: string) => (/^half/i.test(n) ? 0.5 : /^an?$/i.test(n) ? 1 : parseFloat(n)) * UNIT[u[0]!.toLowerCase() as keyof typeof UNIT]
const AHEAD = new RegExp(`[,;.]?\\s+(?:and\\s+)?remind\\s+me\\s+${LONG}\\s+(?:before|ahead|earlier)(?:\\s+(?:it(?:'?s|\\s+is)?(?:\\s+due)?|that))?\\s*$`, 'i')

const STARTS = new RegExp(`\\s(?:starting|beginning|from)(?:\\s+(?:on|at|from))?(?=\\s+(?:next\\s+)?(?:\\d{1,2}(?::\\d|\\s*[ap]m\\b)|in\\s+\\d|(?:noon|midnight|today|tomorrow|tonight|${MONTH}|${DAYS.map((d) => d.slice(0, 3)).join('|')}|${DAYS.join('|')})\\b))`, 'i')
/** What is still in the title although it says when. Left there, it would ring at other times than were asked for. */
const SECOND = new RegExp(`\\s(\\d{1,2}(?::\\d\\d)?\\s*[ap]m)\\b|(?:,|&|-|\\band|\\bor|\\bto)\\s*(?:at\\s+)?(\\d{1,2}:\\d\\d)\\b|(?:\\s(?:and|or)|,|&)\\s*(${DAYS.join('|')})\\b`, 'i')
const DAYTWO = /(?:\s(?:and|or)|,|&)\s*(?:the\s+)?(\d{1,2}(?:st|nd|rd|th))\b/i
const DATE = new RegExp(`\\s(?:on\\s+)?(?:the\\s+)?\\d{1,2}(?:st|nd|rd|th)?\\s+(?:of\\s+)?${MONTH}\\b|\\s(?:in|on|of|during|starting|beginning)\\s+${MONTH}\\b|\\s(?:on|by)\\s+(?:\\d{1,2}/\\d{1,2}|the\\s+\\d{1,2}(?:st|nd|rd|th))\\b|\\s(?:starting|beginning)\\s+(?:next|in|on|the)\\s+\\w+`, 'i')
const ONDAY = new RegExp(`\\s(?:on|by|next)\\s+(${DAYS.join('|')}|mon|tues?|wed|thu(?:rs)?|fri|sat)(?=\\s)`, 'i')
const ANYDAY = new RegExp(`\\b(?:${DAYS.join('|')}|sun|mon|tues?|wed|thu(?:rs)?|fri|sat)\\b`, 'gi')
/** Takes no space and is taken out again. It keeps a word from being read as a day. */
const HIDE = '\u200b'
const quote = (s: string) => `"${s.replace(/^[\s,&]+/, '').trim()}"`

/** When a reminder that repeats rings first, or why that cannot be told. */
function firstTime(rest: string, repeat: Repeat, now: Date): { title: string; at: number; repeat: Repeat } | Trouble {
  const free = repeat.every === 'week' && !repeat.days
  let s = ` ${rest} `
  const starts = STARTS.test(s)
  if (starts) s = s.replace(STARTS, '')
  // Which days it rings is known by now, so "sunday" in "prep sunday school every day" belongs to the title.
  else if (!free) {
    const day = s.match(ONDAY)
    if (day) return { why: `${quote(day[0])} does not go with the rest of this repeat. If it is the first day, write "starting ${day[1]}".` }
    s = s.replace(ANYDAY, (d) => `${d[0]}${HIDE}${d.slice(1)}`)
  }
  const w = parseWhen(s.trim(), now)
  if (!w && /\s(?:at|by)\s+\d|\d:\d|\d\s*[ap]m\b/i.test(s)) return { why: BADTIME }
  const title = ` ${w ? w.rest : s} `.replaceAll(HIDE, '').replace(/\s+/g, ' ')
  const second = title.match(SECOND) ?? (/month|year/.test(repeat.every) ? title.match(DAYTWO) : null)
  if (second) return { why: `A reminder has one time, and ${quote(second[1] ?? second[2] ?? second[3]!)} is another. Set one for each.` }
  const date = title.match(DATE)
  if (date) return { why: `${quote(date[0])} does not go with this repeat. Write a date like "march 1", or leave it out.` }
  const base = w ? new Date(w.at) : new Date(now.getFullYear(), now.getMonth(), now.getDate(), 9)
  // Only a time was given, so the first one can still be today.
  if (w?.clock !== undefined && !w.dated && base.toDateString() !== now.toDateString()) base.setDate(base.getDate() - 1)
  const after = Math.max(now.getTime(), base.getTime() - 1)
  if (repeat.every === 'hour') return { title, at: w ? nextTime(base.getTime(), repeat, after) : now.getTime() + repeat.n * 3600e3, repeat }
  const r: Repeat = { ...repeat, clock: w ? w.clock ?? base.getHours() * 60 + base.getMinutes() : 540 }
  if (r.every === 'week' && !r.days) r.days = [base.getDay()]
  if (r.every === 'month') { r.day ??= base.getDate(); base.setDate(1); base.setDate(Math.min(r.day, new Date(base.getFullYear(), base.getMonth() + 1, 0).getDate())) }
  if (r.every === 'year') r.day = base.getDate()
  // The day itself has to be one that was asked for, so the count of weeks starts at the first real one.
  return { title, at: nextTime(base.getTime(), { ...r, n: 1 }, after), repeat: r }
}

const BADTIME = 'That time cannot be read. Write it like "5pm" or "17:30".'
type Remind = Extract<Capture, { kind: 'reminder' }>
/** "take pills every day at 9am", without the "remind me to" in front. */
function readReminder(text: string, now: Date): Remind | Trouble {
  const words = text.replace(/\s*!+\s*$/, '')
  const priority = /!!+\s*$/.test(text) ? 'urgent' : 'high'
  const name = (s: string) => s.replace(/^[\s,]+|[\s,]+$/g, '').replace(/^to\s+/i, '') || 'Reminder'
  const every = readRepeat(words)
  if (every && 'why' in every) return every
  if (every) {
    const f = firstTime(every.rest, every.repeat, now)
    return 'why' in f ? f : { kind: 'reminder', title: name(f.title), at: f.at, priority, repeat: f.repeat }
  }
  const w = parseWhen(words, now)
  if (w) return { kind: 'reminder', title: name(w.rest), at: w.at, priority }
  return { why: /\s(?:at|by)\s+\d|\d:\d|\d\s*[ap]m\b/i.test(` ${words}`) ? BADTIME : 'Say when, like "in 20m", "tomorrow 9am" or "every day at noon".' }
}
const REMIND = /^(?:remind(?: me)?(?: to)?|reminder)[:\s]\s*(.+)$/i
const BEFORE = new RegExp(`^remind(?:\\s+me)?\\s+${LONG}\\s+(?:before|ahead of)\\s+(.+)$`, 'i')
/** "add task read chapter 3" and "new note" mean what "task" and "note" mean. */
const plain = (input: string) => input.trim().replace(/^(?:please\s+)?(?:add|new|create|make|set|start)\s+(?:an?\s+|the\s+|me\s+an?\s+)?(?=(?:task|to-?do|note|reminder|deadline|timer|focus)\b(?!\s+lists?\b))/i, '')

/** What is typed where everything is a reminder, with or without "remind me" in front. */
export const asReminder = (text: string) => (/^(?:remind me|reminder)\b/i.test(text.trim()) ? text.trim() : `remind me ${text.trim()}`)

/** A reminder that was asked for but cannot be set as it was said. */
export interface Unclear { /** What is in the way, as a sentence. */ why: string; /** What may have been meant. Nothing is set until one is picked. */ offer: Remind[] }
/** Why `parseCapture` gave nothing for a reminder. Null for everything else, and for a reminder it can read. */
export function unclear(input: string, now = new Date()): Unclear | null {
  const s = plain(input)
  const text = BEFORE.test(s) ? null : s.match(REMIND)?.[1]
  if (!text || /^(?:me|to)$/i.test(text)) return null
  const r = readReminder(text, now)
  if (!('why' in r)) return null
  const again = (words: string) => { const x = readReminder(words, now); return 'why' in x ? [] : [x] }
  const half = text.match(/\s(?:at|by)\s+(?:1[0-2]|[1-9])(?=[\s,!]|\.?$)/i) ?? ` ${text}`.match(/^\s(?:at|by)\s+(?:1[0-2]|[1-9])(?=[\s,!]|\.?$)/i)
  if (r.why === BADTIME && half) {
    const offer = ['am', 'pm'].flatMap((x) => again(` ${text}`.replace(half[0], `${half[0]}${x}`).trim()))
    if (offer.length === 2) return { why: `${quote(half[0])} can be in the morning or in the evening.`, offer }
  }
  return { why: r.why, offer: r.instead ? again(r.instead) : [] }
}

export function parseCapture(input: string, now = new Date()): Capture | null {
  const s = plain(input)
  if (/^(?:tasks?|to[- ]?do)\s+lists?$/i.test(s)) return null
  let m = s.match(/^(?:(?:start|set|make|begin)\s+)?(?:an?\s+)?(\d+(?:\.\d+)?)\s*-?(minutes?|mins?|m|hours?|hrs?|h)(?:\s+(?:of\s+)?(timer|focus|break))?(?:\s+(?:on|for|of)?\s*(.+))?$/i)
  if (m && (/^start\s/i.test(s) || m[3] || !m[4])) {
    const minutes = parseFloat(m[1]!) * (m[2]!.toLowerCase().startsWith('h') ? 60 : 1)
    return minutes > 0 && minutes <= 1440 ? { kind: 'timer', minutes, label: m[3]?.toLowerCase() === 'break' ? 'Break' : m[4] || undefined, ...(!/timer|break/i.test(m[3] ?? '') && { work: true as const }) } : null
  }
  m = s.match(/^(?:timer|focus)\s+(?:for\s+)?(\d+(?:\.\d+)?)(?:\s*(minutes?|mins?|m|hours?|hrs?|h)(?=\s|$))?(?:\s+(.*))?$/i)
  if (m) {
    const minutes = parseFloat(m[1]!) * (m[2]?.toLowerCase().startsWith('h') ? 60 : 1)
    return minutes > 0 && minutes <= 1440 ? { kind: 'timer', minutes, label: m[3] || undefined, ...(/^focus/i.test(s) && { work: true as const }) } : null
  }
  m = s.match(/^note[:\s]\s*(.+)$/is)
  if (m) return { kind: 'note', text: m[1]!.trim() }
  m = s.match(BEFORE)
  if (m) {
    const words = m[3]!.replace(/[\s?!.]+$/, '').replace(/^(?:the|my|when)\s+/i, '').replace(/^it(?:'?s|\s+is)?(?:\s+due)?$/i, '').replace(/(?:'s|\s+is)?\s+(?:due|deadline|starts?|begins?)$/i, '').trim()
    return { kind: 'before', ms: long(m[1]!, m[2]!), words }
  }
  m = s.match(REMIND)
  // One that cannot be kept as it was said is not set at all. `unclear` tells why.
  if (m) { const r = readReminder(m[1]!, now); return 'why' in r ? null : r }
  m = s.match(/^(?:deadline|due)[:\s]\s*(.+)$/i)
  if (m) {
    const ahead = m[1]!.match(AHEAD)
    const w = parseWhen(m[1]!.replace(AHEAD, ''), now)
    return w ? { kind: 'deadline', title: w.rest || 'Deadline', at: w.at, ...(ahead && { remind: long(ahead[1]!, ahead[2]!) }) } : null
  }
  m = s.match(/^(?:(?:task|to-?do)(?!\s+lists?\b)[:\s]\s*(?:to\s+)?|add[:\s]\s*)(.+)$/i)
  if (m) {
    const ahead = m[1]!.match(AHEAD)
    const w = parseWhen(ahead ? m[1]!.replace(AHEAD, '') : m[1]!, now)
    return w ? { kind: 'task', title: w.rest || m[1]!, due: w.at, ...(!w.timed && { dueDay: true }), ...(ahead && { remind: long(ahead[1]!, ahead[2]!) }) } : { kind: 'task', title: m[1]! }
  }
  return null
}
