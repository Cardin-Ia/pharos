export interface Countdown { id: string; label: string; total: number; /** While it runs. */ endsAt?: number; /** While it is paused. */ left?: number; /** When it went off. */ rang?: number }
export interface Watch { /** While it runs. */ since?: number; /** What it had before that. */ had: number; /** The time on the watch at each lap. */ laps: number[] }

export const watchTime = (w: Watch, now: number) => w.had + (w.since ? Math.max(0, now - w.since) : 0)
export const timeLeft = (t: Countdown, now: number) => (t.endsAt ? Math.max(0, t.endsAt - now) : t.rang ? 0 : (t.left ?? t.total))

/** "4:05", "1:04:05", with tenths when asked. */
export function span(ms: number, tenths = false): string {
  const s = Math.floor(ms / 1000)
  const two = (n: number) => String(n).padStart(2, '0')
  const h = Math.floor(s / 3600)
  return `${h ? `${h}:${two(Math.floor((s % 3600) / 60))}` : Math.floor(s / 60)}:${two(s % 60)}${tenths ? `.${Math.floor((ms % 1000) / 100)}` : ''}`
}

const UNIT = { h: 3600e3, m: 60e3, s: 1000 }
const LONG = /(\d+(?:[.,]\d+)?)\s*(hours?|hrs?|h|minutes?|mins?|min|m|seconds?|secs?|sec|s)(?![a-z])/gi
/** "tea 4 min", "1h 30m laundry", "4:30 eggs", "12". What is left over is its name. */
export function readTimer(text: string): { total: number; label: string } | null {
  let total = 0
  let rest = text.replace(LONG, (_, n: string, u: string) => { total += Number(n.replace(',', '.')) * UNIT[u[0]!.toLowerCase() as 'h' | 'm' | 's']; return ' ' })
  if (!total) rest = text.replace(/\b(?:(\d{1,2}):)?(\d{1,3}):(\d{2})\b/, (_, h, m, s) => { total = +(h ?? 0) * 3600e3 + +m * 60e3 + +s * 1000; return ' ' })
  if (!total) rest = text.replace(/(?:^|\s)(\d{1,4}(?:[.,]\d+)?)\s*$/, (_, n: string) => { total = Number(n.replace(',', '.')) * 60e3; return ' ' })
  total = Math.round(total / 1000) * 1000
  if (total < 1000 || total > 100 * 3600e3) return null
  return { total, label: rest.replace(/\s+/g, ' ').replace(/^\s*(?:for|and)\s+|\s+(?:for|and)\s*$/gi, '').trim().slice(0, 60) }
}
