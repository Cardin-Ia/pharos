/** When something is on this device. A day is the same day everywhere, so it counts from midnight here and not from midnight at the computer. */
export const atOf = (at: number, day?: string) => (day ? new Date(`${day}T00:00`).getTime() : at)
const midnight = (t: number) => new Date(t).setHours(0, 0, 0, 0)
/** Something for a day is late once that day is over. */
export const lateNow = (at: number, o: { day?: string; dueDay?: boolean }, now: number) => (o.day || o.dueDay ? atOf(at, o.day) < midnight(now) : at < now)
/** A day is over when it is over here, whatever day it is at the computer. */
export const dayOver = (d: { last?: string }, now: number) => !!d.last && atOf(0, d.last) < midnight(now)
/** The computer asks for new weather every 20 minutes. */
export const OLD_WEATHER = 30 * 60e3

export function dayText(t: number, now: number) {
  const n = Math.round((midnight(t) - midnight(now)) / 86400e3)
  return n === 0 ? 'Today' : n === 1 ? 'Tomorrow' : n === -1 ? 'Yesterday' : new Date(t).toLocaleDateString(undefined, { weekday: Math.abs(n) < 7 ? 'long' : 'short', ...(Math.abs(n) >= 7 && { month: 'short', day: 'numeric' }) })
}
