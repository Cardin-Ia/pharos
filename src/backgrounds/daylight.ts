const wrap = (h: number) => ((((h + 12) % 24) + 24) % 24) - 12
/** Without a place the sun comes up and goes down when it does on most days in most places. */
const SUN = { rise: 6.4, set: 18.8 }
/** Where the day stands, from the clock on this device and, when it is known, the sun at the place that was set. 0 to 1 each. */
export function daylight(hour: number, sun?: { rise: number; set: number } | null) {
  const { rise, set } = sun ?? SUN
  const ramp = (a: number, b: number, h: number) => { const t = Math.min(1, Math.max(0, (h - a) / (b - a))); return t * t * (3 - 2 * t) }
  // Counted from the sunrise or sunset that is nearer, so a day may run past midnight.
  const up = wrap(hour - rise), down = wrap(hour - set)
  const day = Math.abs(up) < Math.abs(down) ? ramp(-0.8, 1.6, up) : 1 - ramp(-1.2, 1.2, down)
  const near = (h: number, w: number) => Math.exp(-((h / w) ** 2))
  return { day, night: 1 - day, glow: Math.min(1, near(up - 0.2, 1.1) + near(down - 0.1, 1.2)), evening: Math.abs(down) < Math.abs(up) }
}
export const hourNow = (d = new Date()) => d.getHours() + d.getMinutes() / 60
