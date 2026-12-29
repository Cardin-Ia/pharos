/** Where the day stands, from the clock on this device. 0 to 1 each. */
export function daylight(hour: number) {
  const ramp = (a: number, b: number) => { const t = Math.min(1, Math.max(0, (hour - a) / (b - a))); return t * t * (3 - 2 * t) }
  const day = ramp(5.6, 8) - ramp(17.6, 20)
  const near = (h: number, w: number) => Math.exp(-(((hour - h) / w) ** 2))
  return { day, night: 1 - day, glow: Math.min(1, near(6.6, 1.1) + near(18.9, 1.2)), evening: hour > 12 }
}
export const hourNow = (d = new Date()) => d.getHours() + d.getMinutes() / 60
