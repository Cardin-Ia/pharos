import type { Priority } from './types'

export type Capture =
  | { kind: 'task'; title: string; due?: number; dueDay?: boolean }
  | { kind: 'reminder'; title: string; at: number; priority: Priority }
  | { kind: 'timer'; minutes: number; label?: string }
  | { kind: 'note'; text: string }
  | { kind: 'deadline'; title: string; at: number }

const DAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday']
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec']

/** Pulls a time phrase out of plain text: "in 20m", "tomorrow 9am", "friday at 17:30", "jan 14". */
export function parseWhen(text: string, now = new Date()): { at: number; rest: string; /** A time was given, and not only a day. */ timed: boolean } | null {
  let s = ` ${text.replace(/[!.,;]+\s*$/, '')} `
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
  if (take(/\s(?:on\s+)?today(?=\s)/i)) day = new Date(base)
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
  if (!day && !tm) return null
  const at = day ?? new Date(base)
  if (tm) {
    let h = +tm[1]!
    const ap = tm[3]?.toLowerCase()
    if (ap === 'pm' && h < 12) h += 12
    if (ap === 'am' && h === 12) h = 0
    if (h > 23 || +(tm[2] || 0) > 59 || (ap && (+tm[1]! < 1 || +tm[1]! > 12))) return null
    const minutes = +(tm[2] || 0)
    at.setHours(h, minutes, 0, 0)
    if (!day && at.getTime() <= now.getTime()) {
      at.setDate(at.getDate() + 1)
      // Today may have skipped the requested hour when the clocks went forward.
      at.setHours(h, minutes, 0, 0)
    }
  } else {
    at.setHours(9, 0, 0, 0)
    // "today" said in the afternoon means later today, not this morning.
    if (at.getTime() <= now.getTime() && at.toDateString() === now.toDateString()) { at.setHours(18, 0, 0, 0); if (at <= now) at.setTime(Math.min(now.getTime() + 3600e3, new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59).getTime())) }
  }
  return { at: at.getTime(), rest: s.replace(/\s+/g, ' ').trim(), timed: !!tm }
}

export function parseCapture(input: string, now = new Date()): Capture | null {
  // "add task read chapter 3" and "new note" mean what "task" and "note" mean.
  const s = input.trim().replace(/^(?:please\s+)?(?:add|new|create|make|set|start)\s+(?:an?\s+|the\s+|me\s+an?\s+)?(?=(?:task|to-?do|note|reminder|deadline|timer|focus)\b(?!\s+lists?\b))/i, '')
  if (/^(?:tasks?|to[- ]?do)\s+lists?$/i.test(s)) return null
  const first = s.match(/^(?:(?:start|set|make|begin)\s+)?(?:an?\s+)?(\d+(?:\.\d+)?)\s*-?(minutes?|mins?|m|hours?|hrs?|h)\s+(?:timer|focus)(?:\s+(?:on|for)?\s*(.+))?$/i)
  if (first) {
    const minutes = parseFloat(first[1]!) * (first[2]!.toLowerCase().startsWith('h') ? 60 : 1)
    return minutes > 0 && minutes <= 1440 ? { kind: 'timer', minutes, label: first[3] || undefined } : null
  }
  let m = s.match(/^(?:timer|focus)\s+(?:for\s+)?(\d+(?:\.\d+)?)(?:\s*(minutes?|mins?|m|hours?|hrs?|h)(?=\s|$))?(?:\s+(.*))?$/i)
  if (m) {
    const minutes = parseFloat(m[1]!) * (m[2]?.toLowerCase().startsWith('h') ? 60 : 1)
    return minutes > 0 && minutes <= 1440 ? { kind: 'timer', minutes, label: m[3] || undefined } : null
  }
  m = s.match(/^note[:\s]\s*(.+)$/is)
  if (m) return { kind: 'note', text: m[1]!.trim() }
  m = s.match(/^(?:remind(?: me)?(?: to)?|reminder)[:\s]\s*(.+)$/i)
  if (m) {
    const w = parseWhen(m[1]!, now)
    if (!w) return null
    const urgent = /!!+$/.test(s)
    return { kind: 'reminder', title: w.rest.replace(/^to\s+/i, '').replace(/!+$/, '').trim() || 'Reminder', at: w.at, priority: urgent ? 'urgent' : 'high' }
  }
  m = s.match(/^(?:deadline|due)[:\s]\s*(.+)$/i)
  if (m) {
    const w = parseWhen(m[1]!, now)
    return w ? { kind: 'deadline', title: w.rest || 'Deadline', at: w.at } : null
  }
  m = s.match(/^(?:(?:task|to-?do)(?!\s+lists?\b)[:\s]\s*(?:to\s+)?|add[:\s]\s*)(.+)$/i)
  if (m) {
    const w = parseWhen(m[1]!, now)
    return w ? { kind: 'task', title: w.rest || m[1]!, due: w.at, ...(!w.timed && { dueDay: true }) } : { kind: 'task', title: m[1]! }
  }
  return null
}
