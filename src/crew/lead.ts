import type { Act } from '../buddies/brain'
import type { BuddyId } from '../store/settings'
import { stop, type Mate } from './move'
import type { Tone } from './scenes'

/** What the crew may ask of the main buddy. It stays where it is, and whatever it does for itself comes first. */
export interface Lead {
  id: BuddyId
  /** It stands about with nothing to do or say. */
  free: () => boolean
  /** An alert, words of its own or a hand came in between. */
  cut: () => boolean
  play: (act: Act, seconds: number, face: number, why: 'greet' | 'scene') => void
  say: (text: string) => void
  /** Ends what the crew asked for, and nothing else. */
  stop: () => void
}
/** The one in this window, if there is one. */
export const leader: { now: Lead | null } = { now: null }

/** What it does from its place while the others play. The rest needs somebody who runs along. */
export const JOIN: Partial<Record<Tone, Act>> = { chat: 'listen', dance: 'dance', nap: 'sleepy', work: 'read', sunset: 'look', catch: 'look', race: 'look' }
export const GREET_EVERY = 4 * 60_000
const LINES = ['Hey, {name}.', 'Off somewhere, {name}?', 'Looking good, {name}.', 'Mind the edge, {name}.', 'Nice walk, {name}?']

export interface Company { scene: { tone: Tone; cast: Mate[]; on: boolean } | null; greeting: number; next: number; since: number }
export const newCompany = (now: number): Company => ({ scene: null, greeting: 0, next: now + 20_000, since: 0 })

/** A scene begins. It joins at most one in five, and only when it has nothing else to do. */
export function join(c: Company, tone: Tone, cast: Mate[], o: { lead: Lead | null; open: () => boolean; rand: () => number }) {
  c.since++
  if (c.since < 5 || c.scene || !JOIN[tone] || o.rand() > 0.6 || !o.lead?.free() || !o.open()) return
  c.since = 0
  c.scene = { tone, cast, on: false }
}
type Box = { left: number; width: number; bottom: number; height: number }
const passes = (m: Mate, r: Box) => m.b.mood === 'walk' && m.todo[0]?.do === 'walk' && !m.scene && Math.abs(m.x - r.left - r.width / 2) < r.width / 2 + m.size && Math.abs(m.y - r.bottom) < Math.max(r.height, m.size)

/** Looked at a few times a second. `open` says whether this is a moment for play at all. */
export function company(c: Company, o: { lead: Lead | null; at: Box | undefined; mates: Mate[]; now: number; open: () => boolean; rand: () => number; name: (id: BuddyId) => string; quiet: boolean; met: (tone: Tone, who: Mate) => void }) {
  const { lead } = o, s = c.scene, middle = o.at ? o.at.left + o.at.width / 2 : 0
  if (s) {
    const still = s.cast.filter((m) => m.scene === s.tone)
    if (!lead || !o.open() || lead.cut()) { c.scene = null; if (s.on) { lead?.stop(); still.forEach(stop) } return }
    if (!still.length) { c.scene = null; if (s.on) lead.stop(); return }
    // It begins together with the others, once they are where they want to be.
    const first = still.find((m) => m.b.mood === 'act')
    if (s.on || !first) return
    if (!lead.free()) { c.scene = null; return }
    s.on = true
    lead.play(JOIN[s.tone]!, 60, Math.sign(first.x - middle) || 1, 'scene')
    o.met(s.tone, first)
    return
  }
  if (c.greeting) { if (o.now >= c.greeting || !lead || lead.cut() || !o.open()) { c.greeting = 0; lead?.stop() } return }
  const at = o.at
  if (o.now < c.next || !lead || !at?.width) return
  const m = o.mates.find((x) => passes(x, at))
  if (!m || !lead.free() || !o.open()) return
  c.next = o.now + GREET_EVERY; c.greeting = o.now + 8000
  const side = Math.sign(m.x - middle) || 1
  lead.play('wave', 2.6, side, 'greet')
  if (!o.quiet && o.rand() < 0.35) lead.say(LINES[Math.floor(o.rand() * LINES.length)]!.replace('{name}', o.name(m.id)))
  // It waves back, and then walks on.
  m.todo.unshift({ do: 'act', act: 'wave', s: 1.6, face: -side }); m.t = 0
}
