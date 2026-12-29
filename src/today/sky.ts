import { dayKey, plusDays } from '../core/numbers'
import { describeWeather, type Weather } from '../core/weather'
import { STALE } from '../world/sky'

/** What to say about the weather of a day. A forecast that is too old says nothing about now, and only counts for the days it names. */
export function weatherOn(w: Weather | null | undefined, okAt: number, now: number, day: number) {
  if (!w) return null
  const old = now - okAt > STALE
  const today = plusDays(day, 0) === plusDays(now, 0)
  const x = today && !old ? { ...w.today, code: w.now.code, now: w.now.temp } : w.days.find((d) => d.day === dayKey(day))
  return x ? { ...describeWeather(x.code), hi: x.hi, lo: x.lo, rain: x.rain, now: 'now' in x ? x.now : undefined, old } : null
}

/** The color of the sky down one side of the day, from when the sun really comes up and goes down. */
const H = 3600e3
export function skyOf(sunrise: number, sunset: number, lo: number, hi: number): string {
  const at = (t: number) => `${Math.round(Math.min(100, Math.max(0, ((t - lo) / (hi - lo)) * 100)) * 10) / 10}%`
  const stops: [string, number][] = [
    ['--sky-night', sunrise - 1.2 * H], ['--sky-dawn', sunrise], ['--sky-day', sunrise + 1.5 * H],
    ['--sky-day', sunset - 1.6 * H], ['--sky-dusk', sunset], ['--sky-night', sunset + 1.2 * H],
  ]
  return `linear-gradient(${stops.map(([c, t]) => `var(${c}) ${at(t)}`).join(', ')})`
}
