export interface Weather {
  now: { temp: number; feels: number; code: number; wind: number; humidity: number; day: boolean }
  today: { hi: number; lo: number; rain: number; sunrise: number; sunset: number }
  hours: { at: number; temp: number; code: number; rain: number }[]
  days: { day: string; hi: number; lo: number; code: number; rain: number }[]
}

/** Weather from Open-Meteo (CC BY 4.0). Needs no key. Temperatures are Celsius, wind is km/h. */
export async function fetchWeather(lat: number, lon: number): Promise<Weather> {
  const q = new URLSearchParams({
    latitude: lat.toFixed(3), longitude: lon.toFixed(3), timezone: 'auto', timeformat: 'unixtime', forecast_days: '6',
    current: 'temperature_2m,apparent_temperature,weather_code,wind_speed_10m,relative_humidity_2m,is_day',
    hourly: 'temperature_2m,weather_code,precipitation_probability',
    daily: 'temperature_2m_max,temperature_2m_min,weather_code,precipitation_probability_max,sunrise,sunset',
  })
  const r = await fetch(`https://api.open-meteo.com/v1/forecast?${q}`, { signal: AbortSignal.timeout(20_000) })
  if (!r.ok) throw new Error(`The weather service answered ${r.status}.`)
  const j = await r.json()
  const from = Date.now() - 3600e3
  const d = j.daily
  return {
    now: { temp: j.current.temperature_2m, feels: j.current.apparent_temperature, code: j.current.weather_code, wind: j.current.wind_speed_10m, humidity: j.current.relative_humidity_2m, day: !!j.current.is_day },
    today: { hi: d.temperature_2m_max[0], lo: d.temperature_2m_min[0], rain: d.precipitation_probability_max[0] ?? 0, sunrise: d.sunrise[0] * 1000, sunset: d.sunset[0] * 1000 },
    hours: j.hourly.time.map((t: number, i: number) => ({ at: t * 1000, temp: j.hourly.temperature_2m[i], code: j.hourly.weather_code[i], rain: j.hourly.precipitation_probability[i] ?? 0 })).filter((h: { at: number }) => h.at > from).slice(0, 24),
    days: d.time.map((t: number, i: number) => ({ day: new Date((t + j.utc_offset_seconds) * 1000).toISOString().slice(0, 10), hi: d.temperature_2m_max[i], lo: d.temperature_2m_min[i], code: d.weather_code[i], rain: d.precipitation_probability_max[i] ?? 0 })),
  }
}

export interface PlaceHit { name: string; detail: string; lat: number; lon: number }
export async function findPlaces(name: string): Promise<PlaceHit[]> {
  const r = await fetch(`https://geocoding-api.open-meteo.com/v1/search?${new URLSearchParams({ name, count: '6', language: 'en' })}`, { signal: AbortSignal.timeout(20_000) })
  if (!r.ok) throw new Error('Place search is not answering right now.')
  const j = await r.json()
  return (j.results ?? []).map((x: any) => ({ name: x.name, detail: [x.admin1, x.country].filter(Boolean).join(', '), lat: x.latitude, lon: x.longitude }))
}

export function describeWeather(code: number): { text: string; icon: 'sun' | 'cloud-sun' | 'cloud' | 'cloud-fog' | 'cloud-drizzle' | 'cloud-rain' | 'cloud-snow' | 'cloud-lightning' } {
  if (code === 0) return { text: 'Clear', icon: 'sun' }
  if (code <= 2) return { text: 'Partly cloudy', icon: 'cloud-sun' }
  if (code === 3) return { text: 'Overcast', icon: 'cloud' }
  if (code <= 48) return { text: 'Fog', icon: 'cloud-fog' }
  if (code <= 57) return { text: 'Drizzle', icon: 'cloud-drizzle' }
  if (code <= 67) return { text: 'Rain', icon: 'cloud-rain' }
  if (code <= 77) return { text: 'Snow', icon: 'cloud-snow' }
  if (code <= 82) return { text: 'Showers', icon: 'cloud-rain' }
  if (code <= 86) return { text: 'Snow showers', icon: 'cloud-snow' }
  return { text: 'Thunderstorm', icon: 'cloud-lightning' }
}
