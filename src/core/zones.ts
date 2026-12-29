/** Names people look for that are not in the list of time zones. */
const ALSO: Record<string, string> = {
  'San Francisco': 'America/Los_Angeles', Seattle: 'America/Los_Angeles', 'Las Vegas': 'America/Los_Angeles', 'San Diego': 'America/Los_Angeles', Berkeley: 'America/Los_Angeles', Austin: 'America/Chicago', Dallas: 'America/Chicago', Houston: 'America/Chicago',
  Boston: 'America/New_York', Washington: 'America/New_York', Miami: 'America/New_York', Atlanta: 'America/New_York', Philadelphia: 'America/New_York', Montreal: 'America/Toronto', Rio: 'America/Sao_Paulo',
  Barcelona: 'Europe/Madrid', Milan: 'Europe/Rome', Munich: 'Europe/Berlin', Frankfurt: 'Europe/Berlin', Hamburg: 'Europe/Berlin', Geneva: 'Europe/Zurich', Lyon: 'Europe/Paris', Edinburgh: 'Europe/London', Manchester: 'Europe/London', Porto: 'Europe/Lisbon', Kyiv: 'Europe/Kiev',
  Alexandria: 'Africa/Cairo', 'Cape Town': 'Africa/Johannesburg', 'Abu Dhabi': 'Asia/Dubai', Mumbai: 'Asia/Kolkata', Delhi: 'Asia/Kolkata', Bangalore: 'Asia/Kolkata', Beijing: 'Asia/Shanghai', Shenzhen: 'Asia/Shanghai', Hanoi: 'Asia/Ho_Chi_Minh', Osaka: 'Asia/Tokyo', Kyoto: 'Asia/Tokyo', Canberra: 'Australia/Sydney', UTC: 'UTC',
}
export interface Zone { id: string; zone: string; name: string }

export const isZone = (z: unknown): z is string => { if (typeof z !== 'string' || z.length > 60) return false; try { new Intl.DateTimeFormat('en', { timeZone: z }); return true } catch { return false } }
export const cityOf = (zone: string) => zone.split('/').at(-1)!.replace(/_/g, ' ')
let known: { name: string; zone: string }[] | null = null
const all = () => (known ??= [...Object.entries(ALSO).map(([name, zone]) => ({ name, zone })), ...Intl.supportedValuesOf('timeZone').filter((z) => z.includes('/')).map((zone) => ({ name: cityOf(zone), zone }))])
export function findZones(text: string, most = 6): { name: string; zone: string }[] {
  const q = text.trim().toLowerCase()
  if (!q) return []
  const score = (n: string) => (n.startsWith(q) ? 2 : n.includes(` ${q}`) ? 1 : 0)
  return all().map((x) => ({ x, n: score(x.name.toLowerCase()) || (x.zone.toLowerCase().startsWith(q) ? 0.5 : 0) })).filter((r) => r.n).sort((a, b) => b.n - a.n).slice(0, most).map((r) => r.x)
}

/** How many minutes that place is ahead of UTC at that moment. */
export function offsetOf(zone: string, at: number): number {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: zone, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric' }).formatToParts(at).map((x) => [x.type, x.value]))
  return Math.round((Date.UTC(+p.year!, +p.month! - 1, +p.day!, +p.hour!, +p.minute!) - Math.floor(at / 60e3) * 60e3) / 60e3)
}
/** The time there, next to the time here. */
export function there(zone: string, at: number, here = Intl.DateTimeFormat().resolvedOptions().timeZone): { ahead: number; day: -1 | 0 | 1; hour: number } {
  const off = offsetOf(zone, at)
  const mine = offsetOf(here, at)
  const day = (o: number) => Math.floor((at + o * 60e3) / 86400e3)
  return { ahead: off - mine, day: Math.sign(day(off) - day(mine)) as -1 | 0 | 1, hour: Math.floor((((at + off * 60e3) % 86400e3) + 86400e3) % 86400e3 / 3600e3) }
}
/** "+9 h", "-3 h 30", "Same time". */
export function aheadText(min: number): string {
  if (!min) return 'Same time'
  const a = Math.abs(min)
  return `${min > 0 ? '+' : '-'}${Math.floor(a / 60)} h${a % 60 ? ` ${a % 60}` : ''}`
}
