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
