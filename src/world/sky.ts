import type { Weather } from '../core/weather'

/** The weather as the scenes need it, each from 0 to 1. */
export interface Sky { cloud: number; rain: number; snow: number; fog: number; wind: number; storm: boolean; /** Hours on this device's clock when the sun comes up and goes down there. */ sun: { rise: number; set: number } | null }

const HOUR = 3600e3
/** Older than this, the weather outside is anybody's guess. */
export const STALE = 3 * HOUR

const none = { cloud: 0, rain: 0, snow: 0, fog: 0, storm: false }
type Air = typeof none
/** The weather codes that Open-Meteo uses, from the World Meteorological Organization. */
const AIR: Record<number, Partial<Air>> = {
  0: {}, 1: { cloud: 0.25 }, 2: { cloud: 0.5 }, 3: { cloud: 1 },
  45: { cloud: 0.7, fog: 0.85 }, 48: { cloud: 0.7, fog: 1 },
  51: { cloud: 0.8, rain: 0.15 }, 53: { cloud: 0.85, rain: 0.25 }, 55: { cloud: 0.9, rain: 0.35 }, 56: { cloud: 0.85, rain: 0.2 }, 57: { cloud: 0.9, rain: 0.35 },
  61: { cloud: 0.9, rain: 0.45 }, 63: { cloud: 1, rain: 0.7 }, 65: { cloud: 1, rain: 1 }, 66: { cloud: 0.9, rain: 0.45 }, 67: { cloud: 1, rain: 0.9 },
  71: { cloud: 0.9, snow: 0.4 }, 73: { cloud: 1, snow: 0.7 }, 75: { cloud: 1, snow: 1 }, 77: { cloud: 0.9, snow: 0.35 },
  80: { cloud: 0.7, rain: 0.45 }, 81: { cloud: 0.8, rain: 0.7 }, 82: { cloud: 0.95, rain: 1 }, 85: { cloud: 0.8, snow: 0.45 }, 86: { cloud: 0.95, snow: 0.9 },
  95: { cloud: 1, rain: 0.85, storm: true }, 96: { cloud: 1, rain: 0.9, storm: true }, 99: { cloud: 1, rain: 1, storm: true },
}
/** A breeze under 5 km/h leaves the sea flat, and a gale of 55 is as rough as it gets here. */
export const windOf = (kmh: number) => (Number.isFinite(kmh) ? Math.min(1, Math.max(0, (kmh - 5) / 50)) : 0)
const clockOf = (ms: number) => { const d = new Date(ms); return d.getHours() + d.getMinutes() / 60 }

/** What the scene shows, or null when there is nothing true to show: no place, no answer yet, or one that is too old. */
export function skyOf(w: Weather | null, okAt: number, now: number): Sky | null {
  const air = w && AIR[w.now.code]
  if (!w || !air || now - okAt > STALE) return null
  const { sunrise, sunset } = w.today
  const long = sunset - sunrise
  // Near the poles there are days without either, and then the clock has to do.
  return { ...none, ...air, wind: windOf(w.now.wind), sun: long > HOUR && long < 23 * HOUR ? { rise: clockOf(sunrise), set: clockOf(sunset) } : null }
}

/** How far the moon is on its way round, 0 at new moon and 0.5 when it is full. Good to about half a day. */
export const moonAge = (now: number) => { const k = (now - Date.UTC(2000, 0, 6, 18, 14)) / (29.530588853 * 86400e3); return k - Math.floor(k) }
