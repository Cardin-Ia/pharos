import { newBrain, THROW_GRAVITY, type Act, type Brain, type Dir } from '../buddies/brain'
import { newPose, type Pose } from '../buddies/pose'
import { BODY_IN, FEET } from '../buddies/space'
import type { BuddyId } from '../store/settings'

/** How the crew gets about. Places are in pixels of the page, `y` is where the feet are. No page in here. */
/** Something to stand on, from one side to the other. */
export interface Ledge { id: string; x0: number; x1: number; y: number; hang?: boolean; clock?: boolean; edges?: number[] }
export type Step =
  | { do: 'walk'; x: number; fast?: number }
  | { do: 'leap'; x: number; to: Ledge | null; high?: number }
  | { do: 'act'; act: Act; s: number; dir?: Dir; face?: number }
  | { do: 'say'; text: string; s: number }
  | { do: 'wait'; s: number }
  | { do: 'sleep'; s: number }
  | { do: 'face'; to: number }
  | { do: 'climb'; to: Ledge }
  | { do: 'slide'; to: Ledge }
  /** Waits for everybody who has the same one. */
  | { do: 'meet'; key: string; n: number }
  | { do: 'call'; run: () => void }
  | { do: 'cheer'; s: number }
export interface Mate {
  id: BuddyId
  b: Brain
  pose: Pose
  x: number
  y: number
  size: number
  on: Ledge | null
  todo: Step[]
  /** Seconds into the step on top of the list. */
  t: number
  from: { x: number; y: number } | null
  /** Being thrown. */
  v: { x: number; y: number } | null
  says: string | null
  /** The scene it is part of. */
  scene: string | null
  /** When it next does something by itself. */
  next: number
  energy: number
  spin: number
}
export const newMate = (id: BuddyId, x: number, on: Ledge, size: number): Mate => ({ id, b: newBrain(0.5, 1000), pose: newPose(), x, y: on.y, size, on, todo: [], t: 0, from: null, v: null, says: null, scene: null, next: 2 + Math.random() * 6, energy: 1, spin: 0 })

const go = (m: Mate, mood: Brain['mood'], act: Act | null = null) => { if (m.b.mood !== mood || m.b.act !== act) { m.b.mood = mood; m.b.act = act; m.b.age = 0 } }
export const idle = (m: Mate) => { m.b.goal = null; go(m, 'idle') }
/** Forgets its plans, and stands where it is. */
export function stop(m: Mate) { m.todo = []; m.t = 0; m.from = null; m.says = null; m.scene = null; if (m.b.mood !== 'dragged' && m.b.mood !== 'fall') idle(m) }
const keep = (x: number, l: Ledge | null) => (l ? Math.min(l.x1, Math.max(l.x0, x)) : x)

// A release over the digits can put the feet below the ledge already.
export function dropOnClock(m: Mate, ledges: Ledge[], x: number, y: number) {
  const seat = ledges.filter(l => l.clock && y >= l.y - m.size && y <= l.y + m.size &&
    Math.abs(x - keep(x, l)) <= m.size / 2)
    .sort((a, b) => Math.abs(x - keep(x, a)) - Math.abs(x - keep(x, b)))[0]
  if (!seat) return false
  m.on = seat
  m.x = keep(x, seat)
  m.y = seat.y
  m.v = null
  idle(m)
  m.todo = [{ do: 'act', act: 'sit', s: 60 }]
  m.t = 0
  return true
}

/** Who stands on one of the keys, so that nobody starts before the others are there. */
export type Meet = Map<string, Set<BuddyId>>
export function step(m: Mate, dt: number, o: { calm: boolean; still?: boolean; meet: Meet; ledges: Ledge[]; floor: number; wide: number; speed: number }) {
  const { b } = m
  b.age += dt
  b.talk = Math.max(0, b.talk - dt)
  b.thud = o.calm ? 0 : Math.max(0, b.thud - dt * 3.2)
  b.y = m.on?.id === 'deck' ? 0 : 1
  if (b.mood === 'dragged') return
  if (m.v) {
    const pad = Math.min(o.wide / 2, Math.max(20, m.size * (0.5 - BODY_IN.left)))
    const topPad = Math.max(20, m.size * (FEET - BODY_IN.top))
    if (o.calm) {
      m.x = Math.min(o.wide - pad, Math.max(pad, m.x))
      const below = o.ledges.filter((l) => !l.hang && l.y >= m.y - 1 && m.x > l.x0 - 8 && m.x < l.x1 + 8).sort((p, q) => p.y - q.y)[0]
      m.y = below?.y ?? o.floor; b.thud = 0; m.v = null; m.on = below ?? null; idle(m)
      return
    }
    // Thrown or let go: it arcs gently inside the screen, lands below it, and bounces once.
    m.v.y += THROW_GRAVITY * dt
    const was = m.y
    m.x += m.v.x * dt
    if (m.x < pad) { m.x = pad; m.v.x = Math.abs(m.v.x) * 0.45 }
    else if (m.x > o.wide - pad) { m.x = o.wide - pad; m.v.x = -Math.abs(m.v.x) * 0.45 }
    m.y += m.v.y * dt
    if (m.y < topPad) { m.y = topPad; if (m.v.y < 0) m.v.y *= -0.3 }
    if (Math.abs(m.v.x) > 30) b.face += (Math.sign(m.v.x) - b.face) * Math.min(1, dt * 8)
    const land = m.v.y > 0 ? o.ledges.filter((l) => !l.hang && was <= l.y + 1 && m.y >= l.y && m.x > l.x0 - 8 && m.x < l.x1 + 8).sort((p, q) => p.y - q.y)[0] : undefined
    const hit = land?.y ?? (m.y >= o.floor ? o.floor : null)
    if (hit === null) return
    m.y = hit
    const impactVx = Math.abs(m.v.x), impactVy = m.v.y
    b.thud = Math.max(b.thud, Math.min(0.95, Math.max(0.32, impactVy / 860)))
    if (m.v.y > 360 && !o.still) { m.v.y *= -0.32; m.v.x *= 0.55; return }
    m.v = null; m.on = land ?? null; idle(m)
    if (land?.clock) { b.act = 'sit'; b.seat = true; b.mood = 'act'; b.until = 45 }
    else if (!o.calm && !o.still) {
      if (impactVx > 160) m.todo = [{ do: 'act', act: 'roll', s: 0.95 }]
      else if (impactVy > 280) m.todo = [{ do: 'act', act: 'slip', s: 1.1 }, { do: 'act', act: 'crawl', s: 1.8 }]
    }
    return
  }
  const s = m.todo[0]
  if (!s) return
  if (!m.t) begin(m, s, o)
  m.t += dt
  const face = (to: number, k = 12) => { b.face += (to - b.face) * Math.min(1, dt * k) }
  let over = false
  switch (s.do) {
    case 'walk': {
      const to = keep(s.x, m.on), left = to - m.x, most = o.speed * (s.fast ?? 1) * dt
      if (o.calm || Math.abs(left) <= most) { m.x = to; over = true } else { m.x += Math.sign(left) * most; face(Math.sign(left)) }
      break
    }
    case 'leap': case 'climb': case 'slide': {
      const to = s.to, y = to ? to.y : m.y, x = s.do === 'leap' ? keep(s.x, to) : keep(m.from!.x, to), a = m.from!
      const time = o.calm ? 0.01 : s.do === 'leap' ? Math.min(1.15, 0.45 + Math.hypot(x - a.x, y - a.y) / 1100) : Math.max(0.5, Math.abs(y - a.y) / (s.do === 'climb' ? 90 : 210))
      const k = Math.min(1, m.t / time)
      m.x = a.x + (x - a.x) * k
      if (s.do === 'leap') { m.y = a.y + (y - a.y) * k - 4 * k * (1 - k) * ((s.high ?? 40) + Math.abs(y - a.y) * 0.28); face(Math.sign(x - a.x) || b.face, 10) } else m.y = a.y + (y - a.y) * (s.do === 'slide' ? k * k : k) + (s.do === 'climb' && !o.calm ? Math.sin(m.t * 9) * 2 : 0)
      if (k >= 1) { m.y = y; m.on = to ?? m.on; b.thud = s.do === 'climb' ? 0 : 0.45; over = true }
      break
    }
    case 'act': if (s.face !== undefined) face(s.face, 6); over = m.t >= s.s; break
    case 'cheer': case 'say': over = m.t >= s.s; break
    case 'sleep': case 'wait': over = m.t >= s.s; break
    case 'face': face(s.to, 9); over = m.t > 0.3; break
    // Nobody waits for ever for somebody who was picked up on the way.
    case 'meet': over = (o.meet.get(s.key)?.size ?? 0) >= s.n || m.t > 14; break
    case 'call': s.run(); over = true
  }
  if (over) { if (s.do === 'say') m.says = null; m.todo.shift(); m.t = 0; m.from = null; b.goal = null; const n = m.todo[0]; if (!n || (n.do !== 'walk' && n.do !== 'act')) idle(m); if (!m.todo.length) m.scene = null }
}
function begin(m: Mate, s: Step, o: { meet: Meet }) {
  const { b } = m
  b.goal = null
  if (s.do === 'walk') { b.goal = s.x; b.pace = 62 * (s.fast ?? 1); go(m, 'walk') } else if (s.do === 'leap' || s.do === 'slide') { m.from = { x: m.x, y: m.y }; go(m, 'leap'); b.age = 0 } else if (s.do === 'climb') { m.from = { x: m.x, y: m.y }; b.goal = m.x; go(m, 'walk') }
  else if (s.do === 'act') { b.act = null; go(m, 'act', s.act); b.until = s.s; if (s.dir) b.dir = s.dir } else if (s.do === 'cheer') { go(m, 'celebrate'); b.age = 0 }
  else if (s.do === 'sleep') { go(m, 'sleep') }
  else if (s.do === 'say') { m.says = s.text; b.talk = Math.min(3, 0.4 + s.text.length * 0.05); if (b.mood === 'walk') idle(m) } else if (s.do === 'meet') { const all = o.meet.get(s.key) ?? new Set(); all.add(m.id); o.meet.set(s.key, all) }
}

/** What is left of the way between where it is drawn and where it is. Gone in about 200 ms, and never a big jump in one frame. */
export function glide(x: number, y: number, dt: number): [x: number, y: number] {
  const far = Math.hypot(x, y)
  if (far < 0.5) return [0, 0]
  const left = 1 - Math.min(1 - Math.exp(-dt / 0.06), 28 / far)
  return [x * left, y * left]
}

/** Walk to the side of the higher card, then travel vertically. Only use an
 * edge shared by two open landing areas. A gap calls for a jump instead. */
export function edgeTrip(from: Ledge, to: Ledge, x: number): Step[] | null {
  const upper = from.y > to.y ? to : from
  const edge = upper.edges?.filter((v) => v >= from.x0 && v <= from.x1 && v >= to.x0 && v <= to.x1)
    .sort((a, b) => Math.abs(a - x) - Math.abs(b - x))[0]
  if (edge === undefined) return null
  return [{ do: 'walk', x: edge }, { do: to.y < from.y ? 'climb' : 'slide', to }]
}
