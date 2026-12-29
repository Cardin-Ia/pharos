import type { Sky } from './sky'

/** The weather while it changes. The scenes draw this, so nothing ever switches from one picture to the next. */
export type Air = { cloud: number; rain: number; snow: number; fog: number; wind: number }
/** How the scenes look when no weather is known: a few clouds and a light breeze. */
export const FAIR: Air = { cloud: 0.4, rain: 0, snow: 0, fog: 0, wind: 0.3 }
export const airNow = (s: Sky | null): Air => (s ? { cloud: s.cloud, rain: s.rain, snow: s.snow, fog: s.fog, wind: s.wind } : { ...FAIR })

/** A step of `dt` seconds towards `to`. True while there is still some way to go. */
export function drift(a: Air, to: Air, dt: number): boolean {
  let going = false
  const k = 1 - Math.exp(-dt / 2)
  for (const n of Object.keys(a) as (keyof Air)[]) {
    if (a[n] === to[n]) continue
    a[n] += (to[n] - a[n]) * k
    if (Math.abs(a[n] - to[n]) < 0.004) a[n] = to[n]
    going = true
  }
  return going
}
/** How closed the clouds are, from a few to no blue left. */
export const overcast = (cloud: number) => { const t = Math.min(1, Math.max(0, (cloud - 0.45) / 0.55)); return t * t * (3 - 2 * t) }

/** Far-off lightning: now and then the clouds light up from inside, softly. Never quick, and never two close together. */
export function sheetLight() {
  let next = -1, at = -9
  return (t: number, on: boolean) => {
    if (!on) next = -1
    else if (next < 0) next = t + 5
    else if (t > next) { at = t; next = t + 14 + 16 * Math.abs(Math.sin(t * 12.9898)) }
    const a = t - at
    return a < 0 || a > 3 ? 0 : a < 0.25 ? a / 0.25 : Math.exp(-(a - 0.25) * 2.2)
  }
}
