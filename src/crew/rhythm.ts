import { dayKey } from '../core/numbers'
import type { BuddyId } from '../store/settings'
import type { CrewState, One } from './state'
import type { Tone } from './scenes'

export interface Hours { time: string; days: number[]; last?: string }
export function due(h: Hours | undefined, now: number) {
  if (!h || !/^([01]\d|2[0-3]):[0-5]\d$/.test(h.time) || !Array.isArray(h.days)) return false
  const d = new Date(now)
  return h.days.includes(d.getDay()) && h.last !== dayKey(d) && d.getHours() === Number(h.time.slice(0, 2)) && d.getMinutes() === Number(h.time.slice(3))
}

export const favorites: Record<BuddyId, Tone> = {
  wick: 'help', gus: 'prank', pinch: 'trade', bob: 'fish', otto: 'work', pip: 'race', finn: 'tag', mochi: 'nap',
  pearl: 'dance', rusty: 'work', skipper: 'fish', nova: 'dance', inky: 'photobomb', pebble: 'catch', echo: 'chat', barnaby: 'help', wisp: 'chat',
}
export function recall(s: Pick<CrewState, 'one' | 'log'>, id: BuddyId, now: number) {
  const one: One = s.one[id] ?? {}
  const memory = one.memory
  const age = memory ? Math.max(0, now - memory.at) : Infinity
  const energy = memory ? Math.min(1, memory.energy + age / 1800000) : 1
  const last = s.log.find((x) => x.who === id && x.state !== 'no' && x.state !== 'undone')
  const mood = energy < 0.25 ? 'Sleepy' : last && last.at > (memory?.at ?? 0) && now - last.at < 600000
    ? last.state === 'offer' ? 'Thinking' : last.state === 'done' ? 'Proud' : 'Puzzled'
    : age > 900000 ? 'Curious' : memory?.tone === 'fight' || memory?.tone === 'race' ? 'Competitive'
    : memory?.tone === 'nap' || memory?.tone === 'sunset' ? 'Relaxed' : 'Playful'
  return { energy, mood, last, favorite: one.favorite ?? favorites[id] }
}
