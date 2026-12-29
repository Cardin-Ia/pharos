const day0 = (t: number) => new Date(new Date(t).setHours(0, 0, 0, 0)).getTime()
/** Whole days from now to then by the calendar, so a clock change does not count as a day. */
export const daysTo = (at: number, now: number) => Math.round((day0(at) - day0(now)) / 86400e3)

/** "6 PM", "6:30 PM" or "18:00". */
export const clockText = (at: number, h24 = false) => {
  const d = new Date(at)
  return d.toLocaleTimeString(undefined, { hour: 'numeric', ...((h24 || d.getMinutes()) && { minute: '2-digit' }), hour12: !h24 })
}

/** How a date reads next to a task: "6 PM", "Tomorrow 6 PM", "Sat 6 PM", "Fri, Jan 1". Without a time it names the day alone. */
export function dueText(at: number, now: number, o: { h24?: boolean; allDay?: boolean } = {}): string {
  const n = daysTo(at, now)
  const time = o.allDay ? '' : clockText(at, o.h24)
  if (n === 0) return time || 'Today'
  if (n === 1 || n === -1) return `${n === 1 ? 'Tomorrow' : 'Yesterday'}${time && ` ${time}`}`
  const d = new Date(at)
  if (n > 1 && n < 7 && time) return `${d.toLocaleDateString(undefined, { weekday: 'short' })} ${time}`
  const date = d.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric', ...(d.getFullYear() !== new Date(now).getFullYear() && Math.abs(n) > 180 && { year: 'numeric' }) })
  return time ? `${date}, ${time}` : date
}
/** The same words inside a sentence: "today at 6 PM", "tomorrow at 6 PM", "on Fri, Jan 1". */
export function dueWordsAt(at: number, now: number, o: { h24?: boolean; allDay?: boolean } = {}): string {
  const n = daysTo(at, now)
  const time = o.allDay ? '' : ` at ${clockText(at, o.h24)}`
  if (n === 0) return `today${time}`
  if (n === 1) return `tomorrow${time}`
  if (n === -1) return `yesterday${time}`
  return `on ${new Date(at).toLocaleDateString(undefined, n > 1 && n < 7 ? { weekday: 'long' } : { weekday: 'short', month: 'short', day: 'numeric' })}${time}`
}
