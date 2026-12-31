import { durations } from './gestures'
import type { Priority } from '../core/types'

/** What a buddy is doing. No drawing and no page in here, so it can be tested by itself. */
export type Mood = 'idle' | 'walk' | 'deliver' | 'urgent' | 'celebrate' | 'sleep' | 'dragged' | 'fall' | 'poked' | 'act' | 'leap'

/** Little performances, with how many seconds each lasts. The ones without an end stay until something else happens. */
export const ACTS = {
  ...durations,
  point: 6, wave: 2.6, think: 5, read: 9, twirl: 2.8, dance: 4, toss: 3, worry: 4.5, sleepy: 5, sit: Infinity, peek: Infinity, listen: 9,
  shiver: 4, umbrella: 9, sulk: 6, dizzy: 2.6, startle: 1, stretch: 2.8, look: 3.4,
  typing: 6, hammer: 3.2, draw: 6, polish: 4.5, crawl: 3.6, slip: 1.4, roll: 1.1, sleepwalk: 4.8,
  embarrassed: 3.4, proud: 3.2, confused: 3.6, suspicious: 3.8, wakeup: 2.4, snore: 5.2, gaming: 6,
} as const
export type Act = keyof typeof ACTS
export type Dir = 'left' | 'right' | 'up'
/** Ways to cheer. The plain hop is the mood `celebrate`. */
export const CHEERS = ['celebrate', 'twirl', 'dance', 'toss'] as const
export type Cheer = (typeof CHEERS)[number]

export interface Room {
  /** How far there is to walk, in pixels from the left. */
  width: number
  /** The stretch it may stand on, when something is in the way elsewhere. */
  from?: number
  to?: number
  /** Highest height above the floor so a throw never leaves the top of the screen. */
  ceiling?: number
  /** Holds still: no strolls, no running, no bouncing. */
  calm: boolean
  /** Movement setting is set to still: no throw arc, no bounce, no strolls. */
  still?: boolean
  /** Time to nap: quiet hours, do not disturb, or nobody around. */
  rest: boolean
  /** Somebody is concentrating: it stands still and does nothing that catches the eye. */
  hush?: boolean
  /** It is dark out, so it sleeps with a nightcap on. */
  night?: boolean
  music?: boolean
  air?: 'rain' | 'snow' | 'cold' | null
  rand: () => number
}
export interface Brain {
  mood: Mood
  /** Seconds since this mood began. */
  age: number
  x: number
  /** Height above the floor, in pixels. */
  y: number
  vx: number
  vy: number
  /** Which way it faces: -1 left, 1 right. Goes smoothly from one to the other. */
  face: number
  /** Where it likes to stand, from 0 to 1. */
  home: number
  goal: number | null
  nextStroll: number
  carrying: Priority | null
  /** The room's width when it last looked. */
  room: number
  /** How hard it last hit the floor, from 1 down to 0. */
  thud: number
  act: Act | null
  /** Where it points. */
  dir: Dir
  /** When the act is over, in seconds of `age`. */
  until: number
  /** Sitting on something: it goes back to that after every other thing it does. */
  seat: boolean
  /** What it does once it gets to where it is going. */
  then: { act: Act; dir?: Dir; seconds?: number } | null
  leap: { x: number; y: number; toX: number; toY: number; time: number } | null
  /** Pokes shortly after one another. */
  pokes: number
  /** Seconds since the last poke. */
  calmFor: number
  /** Seconds it stood about since it last went for a stroll, and when it will next do something small. */
  bored: number
  nextFidget: number
  night: boolean
  /** Seconds left of moving its mouth. */
  talk: number
  /** How fast it walks, in pixels a second. */
  pace: number
}

/** How each movement setting scales a gentle throw. */
export const THROW_SCALE = { still: 0, relaxed: 0.55, active: 0.85, energetic: 1.1 } as const
export type ThrowPace = keyof typeof THROW_SCALE
/** Gentle speed limits in pixels per second so a toss always arcs nicely. */
export const THROW_CAP = { x: 640, up: 540, down: 680 }
export const THROW_GRAVITY = 2200

/** Turns pointer velocity (px/s, screen y down) into a gentle throw velocity. */
export function gentleThrow(vx: number, vy: number, pace: ThrowPace = 'active', calm = false): { x: number; y: number } {
  if (calm || pace === 'still') return { x: 0, y: 0 }
  const k = THROW_SCALE[pace]
  const cap = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v))
  return {
    x: Math.abs(vx) < 90 ? 0 : cap(vx * k, -THROW_CAP.x * k, THROW_CAP.x * k),
    y: Math.abs(vy) < 90 ? 0 : cap(vy * k, -THROW_CAP.up * k, THROW_CAP.down * k),
  }
}

const SPEED = { walk: 62, urgent: 330 }
export const newBrain = (home: number, width: number): Brain => ({ mood: 'idle', age: 0, x: home * width, y: 0, vx: 0, vy: 0, face: home > 0.5 ? -1 : 1, home, goal: null, nextStroll: 14, carrying: null, room: width, thud: 0, act: null, dir: 'right', until: 0, seat: false, then: null, leap: null, pokes: 0, calmFor: 99, bored: 0, nextFidget: 7, night: false, talk: 0, pace: SPEED.walk })

const go = (b: Brain, mood: Mood) => { if (b.mood !== mood) { b.mood = mood; b.age = 0 } }
const settle = (b: Brain, room: Room) => {
  b.goal = null
  b.act = null
  b.nextFidget = 5 + room.rand() * 9
  if (b.seat && !b.carrying && !room.rest) begin(b, 'sit')
  else go(b, b.carrying === 'urgent' ? 'urgent' : b.carrying ? 'deliver' : room.rest ? 'sleep' : 'idle')
}
const begin = (b: Brain, act: Act, dir?: Dir, seconds: number = ACTS[act]) => { b.mood = 'act'; b.act = act; b.age = 0; b.until = seconds; if (dir) b.dir = dir }
/** Being held or falling comes before everything else. */
const busy = (b: Brain) => b.mood === 'dragged' || b.mood === 'fall' || b.mood === 'leap'

export function arrive(b: Brain, p: Priority, room: Room) {
  b.carrying = p
  b.then = null
  if (busy(b)) return
  b.act = null
  go(b, p === 'urgent' ? 'urgent' : 'deliver')
  b.age = 0
  // An emergency is worth running to the middle of the screen for. A big one is worth a few steps.
  // Up on a widget it stays where it is: there is no floor to run on.
  b.goal = room.calm || b.y > 0 ? null : p === 'urgent' ? room.width / 2 : p === 'high' ? b.x + (room.width / 2 - b.x) * 0.25 : null
}
/** The last card was read or closed. */
export function delivered(b: Brain, room: Room) {
  b.carrying = null
  if (b.mood !== 'deliver' && b.mood !== 'urgent') return
  settle(b, room)
  if (!room.calm && !b.y && Math.abs(b.x - within(b.home * room.width, room)) > 4) { b.goal = b.home * room.width; b.pace = SPEED.walk; go(b, 'walk') }
}
export function celebrate(b: Brain) { if (!busy(b)) { b.act = null; go(b, 'celebrate'); b.age = 0 } }
/** Several pokes in a row make it dizzy. How many there were is in `pokes`. */
export function poke(b: Brain) {
  b.pokes = b.calmFor < 4 ? b.pokes + 1 : 1
  b.calmFor = 0
  if (busy(b)) return
  if (b.pokes >= 5) { b.goal = null; begin(b, 'dizzy'); return }
  b.act = null; go(b, 'poked'); b.age = 0
}
export function lift(b: Brain) { b.goal = null; b.act = null; b.then = null; b.leap = null; b.seat = false; b.vx = 0; b.vy = 0; go(b, 'dragged') }

/** Plays one act. `seconds` changes how long it lasts. False when it is being held or is in the air. */
export function perform(b: Brain, act: Act, o: { dir?: Dir; seconds?: number } = {}): boolean {
  if (busy(b)) return false
  b.goal = null
  b.then = null
  if (act === 'sit') b.seat = true
  begin(b, act, o.dir, o.seconds)
  return true
}
/** Points that way until `rest` is called, or for the given number of seconds. */
export const pointAt = (b: Brain, dir: Dir, seconds = Infinity) => perform(b, 'point', { dir, seconds })
/** Sits down where it is and stays there, also after it has cheered or waved, until `rise`. */
export const sit = (b: Brain) => perform(b, 'sit')
/** One of the ways to cheer, never the plain hop alone. */
export function cheer(b: Brain, how: Cheer) { if (how === 'celebrate') celebrate(b); else perform(b, how) }
/** Ends whatever act is on. Sitting stays sitting. */
export function rest(b: Brain, room: Room) { b.then = null; if (b.mood === 'act' || b.mood === 'walk') settle(b, room) }
/** Gets up. When it sits on something it jumps down to the floor. */
export function rise(b: Brain, room: Room) {
  b.seat = false
  if (busy(b)) return
  if (b.y > 0) leapTo(b, within(b.x, room), 0, room)
  else if (b.act === 'sit' || b.act === 'peek') settle(b, room)
}
/** Walks along the floor to a place, and does something once it is there. With reduced motion it is there at once. */
export function walkTo(b: Brain, x: number, room: Room, then?: Brain['then']): boolean {
  if (busy(b)) return false
  b.act = null
  b.seat = false
  b.then = then ?? null
  if (b.y > 0) { leapTo(b, x, 0, room, then ?? undefined); return true }
  if (room.calm || Math.abs(within(x, room) - b.x) < 2) { b.x = within(x, room); arriveAt(b, room) } else {
    b.goal = x
    // Sent somewhere it does not dawdle: what it is on about would be over before it got there.
    b.pace = clamp(Math.abs(within(x, room) - b.x) / 2.2, SPEED.walk, SPEED.urgent)
    go(b, 'walk')
  }
  return true
}
/** Jumps to a place above the floor, like the top edge of a widget. `y` is the height above the floor in pixels. */
export function leapTo(b: Brain, x: number, y: number, room: Room, then?: { act: Act; dir?: Dir; seconds?: number }): boolean {
  if (busy(b)) return false
  b.goal = null
  b.act = null
  b.then = then ?? null
  if (then?.act === 'sit') b.seat = true
  if (room.calm) { b.x = x; b.y = Math.max(0, y); arriveAt(b, room); return true }
  b.leap = { x: b.x, y: b.y, toX: x, toY: Math.max(0, y), time: Math.min(1.1, 0.42 + Math.hypot(x - b.x, y - b.y) / 1400) }
  b.mood = 'leap'; b.age = 0
  return true
}
function arriveAt(b: Brain, room: Room) {
  const { then } = b
  b.then = null
  if (then) begin(b, then.act, then.dir, then.seconds); else settle(b, room)
}
/** Moves its mouth while a line shows. */
export function chat(b: Brain, text: string) { b.talk = Math.min(4, 0.5 + text.length * 0.055) }
/** Small things it does by itself while it stands about. */
export function fidget(room: Room): Act {
  const now: Act[] = [...(room.music ? ['listen', 'dance'] as const : []), ...(room.air === 'rain' || room.air === 'snow' ? ['umbrella'] as const : []), ...(room.air === 'cold' || room.air === 'snow' ? ['shiver'] as const : []), ...(room.night ? ['sleepy', 'sleepwalk', 'snore'] as const : [])]
  const all: Act[] = [...now, ...now, 'look', 'look', 'stretch', 'think', 'read', 'polish', 'draw', 'confused', 'suspicious', 'gaming']
  return all[Math.min(all.length - 1, Math.floor(room.rand() * all.length))]!
}
export function carry(b: Brain, x: number, y: number, room: Room) { b.face += (Math.sign(x - b.x || b.face) - b.face) * 0.3; b.x = clamp(x, 0, room.width); b.y = clamp(y, 0, room.ceiling ?? Infinity) }
export function drop(b: Brain, room: Room, v?: { x?: number; y?: number }) {
  b.x = clamp(b.x, 0, room.width)
  b.home = room.width ? b.x / room.width : b.home
  if (room.calm) { b.vx = 0; b.vy = 0; b.y = 0; b.thud = 0; settle(b, room); return }
  if (room.still) { b.vx = 0; b.vy = 0; go(b, 'fall'); return }
  b.vx = v?.x ?? 0
  b.vy = v?.y ?? 0
  go(b, 'fall')
}
/** A nudge with the arrow keys. */
export function nudge(b: Brain, by: number, room: Room) { b.seat = false; b.act = null; b.then = null; b.y = 0; b.vx = 0; b.vy = 0; if (b.mood === 'act') go(b, 'idle'); b.x = within(b.x + by, room); b.home = room.width ? b.x / room.width : b.home; b.face = Math.sign(by) }

const clamp = (v: number, a: number, z: number) => Math.min(z, Math.max(a, v))
const within = (v: number, r: Room) => clamp(v, r.from ?? 0, r.to ?? r.width)

export function step(b: Brain, dt: number, room: Room) {
  b.age += dt
  b.calmFor += dt
  b.talk = Math.max(0, b.talk - dt)
  b.night = !!room.night
  // When the window changes size it keeps its place in it, instead of being swept into a corner for good.
  if (room.width !== b.room) {
    const by = b.room > 0 ? room.width / b.room : 0
    if (by && b.mood !== 'dragged') { b.x *= by; if (b.goal !== null) b.goal *= by } else if (!by) b.x = b.home * room.width
    b.room = room.width
  }
  if (room.calm) {
    b.goal = null
    if (b.mood === 'fall') { b.y = b.vx = b.vy = b.thud = 0; settle(b, room) }
    if (b.mood === 'leap') land(b, room)
  }
  b.thud = room.calm ? 0 : Math.max(0, b.thud - dt * 3.2)
  if (b.mood === 'dragged') return
  if (b.mood === 'fall') {
    b.vy -= THROW_GRAVITY * dt
    b.x += b.vx * dt
    b.y += b.vy * dt
    if (b.x < 0) { b.x = 0; b.vx = Math.abs(b.vx) * 0.45 }
    else if (b.x > room.width) { b.x = room.width; b.vx = -Math.abs(b.vx) * 0.45 }
    if (room.ceiling !== undefined && b.y > room.ceiling) { b.y = room.ceiling; if (b.vy > 0) b.vy *= -0.3 }
    if (Math.abs(b.vx) > 30) b.face += (Math.sign(b.vx) - b.face) * Math.min(1, dt * 8)
    if (b.y > 0) return
    b.y = 0
    const impactVx = Math.abs(b.vx), impactVy = Math.abs(b.vy)
    b.thud = room.calm ? 0 : Math.max(b.thud, Math.min(0.95, Math.max(0.32, impactVy / 860)))
    if (b.vy < -360 && !room.calm && !room.still) { b.vy *= -0.32; b.vx *= 0.55; return }
    b.vx = 0
    b.vy = 0
    b.home = room.width ? b.x / room.width : b.home
    if (!room.calm && !room.still && !b.carrying && !room.rest) {
      if (impactVx > 160) begin(b, 'roll')
      else if (impactVy > 280) begin(b, 'slip')
      else settle(b, room)
    } else settle(b, room)
    return
  }
  if (b.mood === 'leap') {
    const l = b.leap!
    const k = Math.min(1, b.age / l.time)
    b.x = l.x + (l.toX - l.x) * k
    // Always clears the higher of the two places.
    b.y = l.y + (l.toY - l.y) * k + 4 * k * (1 - k) * (46 + Math.abs(l.toY - l.y) * 0.3)
    b.face += ((Math.sign(l.toX - l.x) || b.face) - b.face) * Math.min(1, dt * 10)
    if (k >= 1) land(b, room)
    return
  }
  // The free stretches are about the floor. On top of a widget they mean nothing.
  if (!b.y) b.x = within(b.x, room)
  if (b.goal !== null) {
    const goal = within(b.goal, room)
    const left = goal - b.x
    const most = (b.mood === 'urgent' ? SPEED.urgent : b.pace) * dt
    if (Math.abs(left) <= most) { b.x = goal; b.goal = null; if (b.mood === 'walk') arriveAt(b, room) } else { b.x += Math.sign(left) * most; b.face += (Math.sign(left) - b.face) * Math.min(1, dt * 12) }
  } else if (b.mood !== 'walk') {
    // Standing still, it turns towards the room.
    const aim = b.act === 'point' && b.dir !== 'up' ? (b.dir === 'left' ? -1 : 1) : b.x > room.width * 0.5 ? -1 : 1
    const to = aim * 0.45
    b.face += (to - b.face) * Math.min(1, dt * 5)
  }
  if (b.mood === 'walk' && b.goal === null) settle(b, room)
  if (b.mood === 'act' && b.age > b.until) settle(b, room)
  if (b.mood === 'celebrate' && b.age > 2.8) settle(b, room)
  if (b.mood === 'poked' && b.age > 1.1) settle(b, room)
  if (b.mood === 'idle' && room.rest && b.age > 2) go(b, 'sleep')
  if (b.mood === 'sleep' && !room.rest) {
    if (!room.calm && !room.still && !b.carrying && !b.seat) begin(b, 'wakeup')
    else settle(b, room)
  }
  if (b.mood === 'act' && b.act === 'sit' && room.rest && b.age > 2) { b.act = null; go(b, 'sleep') }
  if (b.mood === 'idle' || b.mood === 'act') b.bored += dt
  if (b.mood !== 'idle' || room.calm || room.hush || room.still) return
  if (b.bored > b.nextStroll && !b.y) {
    const home = b.home * room.width
    b.goal = within(Math.abs(b.x - within(home, room)) > 30 ? home : home + (room.rand() - 0.5) * 320, room)
    b.nextStroll = 9 + room.rand() * 20
    b.pace = SPEED.walk
    b.bored = 0
    go(b, 'walk')
  } else if (b.age > b.nextFidget) begin(b, fidget(room))
}
function land(b: Brain, room: Room) {
  const l = b.leap
  if (l) { b.x = l.toX; b.y = l.toY }
  b.leap = null
  b.thud = room.calm ? 0 : 0.45
  if (!b.y) b.x = within(b.x, room)
  arriveAt(b, room)
}
