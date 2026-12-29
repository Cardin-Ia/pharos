import type { NowPlaying, PlayerCommand } from '../platform/types'

/** One place that knows what is playing: this computer, or a connection. */
export interface Heard { /** 'system', or the id of a connection. */ from: string; name: string; now: NowPlaying | null; error: string | null; okAt: number; /** How long its word counts, in milliseconds. */ good: number }
/** What is on show, put together from everyone who knows something about it. */
export interface Shown {
  track: NowPlaying
  from: string
  /** Who does what. A command that nobody can do is not in here. */
  via: Partial<Record<PlayerCommand, string>>
  okAt: number
  /** It has not been heard from for a while, so this may no longer be true. */
  stale: boolean
}

/** What a player can do when it does not say. */
const BASIC: PlayerCommand[] = ['toggle', 'next', 'previous']
const plain = (s: string) => s.toLowerCase().normalize('NFKD').replace(/[^\p{L}\p{N}]+/gu, '')
/** As far apart as the two sides may be in one song. The clocks and the news of both are never quite even. */
const NEAR = 10e3
/** The same player seen from two sides, like Spotify on this computer and in the account. The same song alone is not enough: the account may be playing it somewhere else. */
const twins = (x: Heard & { now: NowPlaying }, y: Heard & { now: NowPlaying }, now: number) => {
  const [a, b] = [x.now, y.now]
  if (a.playing !== b.playing) return false
  const [at, bt] = [x, y].map((h) => placeOf({ ...h.now, positionAt: h.now.positionAt ?? h.okAt }, now))
  if (typeof at === 'number' && typeof bt === 'number' && Math.abs(at - bt) > NEAR) return false
  if (![a, b].every((x) => plain(x.app).includes('spotify')) || plain(a.title) !== plain(b.title)) return false
  const known = !!a.length && !!b.length
  if (known && Math.abs(a.length! - b.length!) > 3000) return false
  // The program on a Mac names only the first of several artists. That is enough when the length says the same.
  const first = (x: NowPlaying) => plain(x.artist.split(', ')[0]!)
  return plain(a.artist) === plain(b.artist) || (known && !!first(a) && first(a) === first(b) && [a, b].some((x) => plain(x.artist) === first(x)))
}
export const isStale = (h: Heard, now: number) => now - h.okAt > h.good

/**
 * Which player to show. The one that plays goes first, then the one that was shown before, so that pausing does not make
 * room for another. With `want` it is that one or nothing.
 */
export function choose(all: Heard[], want = '', last = '', now = Date.now()): Shown | null {
  const on = all.filter((h): h is Heard & { now: NowPlaying } => !!h.now)
  const rank = (h: Heard & { now: NowPlaying }) => (isStale(h, now) ? 0 : 4) + (h.now.playing ? 2 : 0) + (h.from === last ? 1 : 0)
  const main = want ? on.find((h) => h.from === want) : [...on].sort((a, b) => rank(b) - rank(a))[0]
  if (!main) return null
  const twin = on.find((h) => h !== main && !isStale(h, now) && twins(h, main, now))
  const via: Shown['via'] = {}
  // The second one only does what the first cannot, since the account may lag behind the computer, or not allow it.
  for (const h of [twin, main]) for (const c of h ? (h.now.can ?? BASIC) : []) via[c] = h!.from
  const a = main.now
  const b = twin?.now
  const place = a.position !== undefined ? a : b?.position !== undefined ? b : a
  return {
    from: main.from, via, okAt: main.okAt, stale: isStale(main, now),
    track: { ...b, ...clean(a), cover: a.cover || b?.cover, volume: (twin && via.volume === twin.from ? b : a)?.volume ?? null, position: place.position, positionAt: place.positionAt, length: place.length ?? a.length, cannot: a.cannot ?? b?.cannot },
  }
}
const clean = (n: NowPlaying): NowPlaying => Object.fromEntries(Object.entries(n).filter(([, v]) => v !== undefined && v !== null)) as unknown as NowPlaying

/** Where the track is by now, in milliseconds, or null when the player does not say. */
export function placeOf(t: NowPlaying, now: number): number | null {
  if (t.position === undefined) return null
  const at = t.position + (t.playing ? Math.max(0, now - (t.positionAt ?? now)) : 0)
  return Math.max(0, t.length ? Math.min(at, t.length) : at)
}
/** 3:06, and 1:02:09 for something long. */
export const clockOf = (ms: number) => { const s = Math.floor(ms / 1000); const h = Math.floor(s / 3600); const m = Math.floor(s / 60) % 60; return `${h ? `${h}:${String(m).padStart(2, '0')}` : m}:${String(s % 60).padStart(2, '0')}` }
export const spoken = (ms: number) => { const s = Math.floor(ms / 1000); const m = Math.floor(s / 60); return [m && `${m} minute${m === 1 ? '' : 's'}`, `${s % 60} second${s % 60 === 1 ? '' : 's'}`].filter(Boolean).join(' ') }
