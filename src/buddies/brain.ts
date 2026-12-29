import type { Priority } from '../core/types'

/** What a buddy is doing. No drawing and no page in here, so it can be tested by itself. */
export type Mood = 'idle' | 'walk' | 'deliver' | 'urgent' | 'celebrate' | 'sleep' | 'dragged' | 'fall' | 'poked'

export interface Room {
  /** How far there is to walk, in pixels from the left. */
  width: number
  /** The stretch it may stand on, when something is in the way elsewhere. */
  from?: number
  to?: number
  /** Holds still: no strolls, no running, no bouncing. */
  calm: boolean
  /** Time to nap: quiet hours, do not disturb, or nobody around. */
  rest: boolean
  rand: () => number
}
export interface Brain {
  mood: Mood
  /** Seconds since this mood began. */
  age: number
  x: number
  /** Height above the floor, in pixels. */
  y: number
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
}

export const newBrain = (home: number, width: number): Brain => ({ mood: 'idle', age: 0, x: home * width, y: 0, vy: 0, face: home > 0.5 ? -1 : 1, home, goal: null, nextStroll: 14, carrying: null, room: width, thud: 0 })

const go = (b: Brain, mood: Mood) => { if (b.mood !== mood) { b.mood = mood; b.age = 0 } }
const settle = (b: Brain, room: Room) => { b.goal = null; b.nextStroll = 12 + room.rand() * 30; go(b, b.carrying === 'urgent' ? 'urgent' : b.carrying ? 'deliver' : room.rest ? 'sleep' : 'idle') }
const SPEED = { walk: 62, urgent: 330 }

export function arrive(b: Brain, p: Priority, room: Room) {
  b.carrying = p
  if (b.mood === 'dragged' || b.mood === 'fall') return
  go(b, p === 'urgent' ? 'urgent' : 'deliver')
  b.age = 0
  // An emergency is worth running to the middle of the screen for. A big one is worth a few steps.
  b.goal = room.calm ? null : p === 'urgent' ? room.width / 2 : p === 'high' ? b.x + (room.width / 2 - b.x) * 0.25 : null
}
/** The last card was read or closed. */
export function delivered(b: Brain, room: Room) {
  b.carrying = null
  if (b.mood !== 'deliver' && b.mood !== 'urgent') return
  settle(b, room)
  if (!room.calm && Math.abs(b.x - within(b.home * room.width, room)) > 4) { b.goal = b.home * room.width; go(b, 'walk') }
}
export function celebrate(b: Brain) { if (b.mood !== 'dragged' && b.mood !== 'fall') { go(b, 'celebrate'); b.age = 0 } }
export function poke(b: Brain) { if (b.mood !== 'dragged' && b.mood !== 'fall') { go(b, 'poked'); b.age = 0 } }
export function lift(b: Brain) { b.goal = null; go(b, 'dragged') }
export function carry(b: Brain, x: number, y: number, room: Room) { b.face += (Math.sign(x - b.x || b.face) - b.face) * 0.3; b.x = clamp(x, 0, room.width); b.y = Math.max(0, y) }
export function drop(b: Brain, room: Room) { b.x = clamp(b.x, 0, room.width); b.home = room.width ? b.x / room.width : b.home; b.vy = 0; go(b, 'fall'); if (room.calm) { b.y = 0; settle(b, room) } }
/** A nudge with the arrow keys. */
export function nudge(b: Brain, by: number, room: Room) { b.x = within(b.x + by, room); b.home = room.width ? b.x / room.width : b.home; b.face = Math.sign(by) }

const clamp = (v: number, a: number, z: number) => Math.min(z, Math.max(a, v))
const within = (v: number, r: Room) => clamp(v, r.from ?? 0, r.to ?? r.width)

export function step(b: Brain, dt: number, room: Room) {
  b.age += dt
  // When the window changes size it keeps its place in it, instead of being swept into a corner for good.
  if (room.width !== b.room) {
    const by = b.room > 0 ? room.width / b.room : 0
    if (by && b.mood !== 'dragged') { b.x *= by; if (b.goal !== null) b.goal *= by } else if (!by) b.x = b.home * room.width
    b.room = room.width
  }
  if (room.calm) {
    b.goal = null
    if (b.mood === 'fall') { b.y = b.vy = 0; settle(b, room) }
  }
  b.thud = Math.max(0, b.thud - dt * 3.2)
  if (b.mood === 'dragged') return
  if (b.mood === 'fall') {
    b.vy -= 2600 * dt
    b.y += b.vy * dt
    if (b.y > 0) return
    b.y = 0
    b.thud = Math.max(b.thud, Math.min(1, -b.vy / 1100))
    if (b.vy < -420) { b.vy *= -0.32; return }
    b.vy = 0
    settle(b, room)
    return
  }
  b.x = within(b.x, room)
  if (b.goal !== null) {
    const goal = within(b.goal, room)
    const left = goal - b.x
    const most = SPEED[b.mood === 'urgent' ? 'urgent' : 'walk'] * dt
    if (Math.abs(left) <= most) { b.x = goal; b.goal = null; if (b.mood === 'walk') settle(b, room) } else { b.x += Math.sign(left) * most; b.face += (Math.sign(left) - b.face) * Math.min(1, dt * 12) }
  } else if (b.mood !== 'walk') {
    // Standing still, it turns towards the room.
    const to = b.x > room.width * 0.5 ? -0.45 : 0.45
    b.face += (to - b.face) * Math.min(1, dt * 5)
  }
  if (b.mood === 'walk' && b.goal === null) settle(b, room)
  if (b.mood === 'celebrate' && b.age > 2.8) settle(b, room)
  if (b.mood === 'poked' && b.age > 1.1) settle(b, room)
  if (b.mood === 'idle' && room.rest && b.age > 2) go(b, 'sleep')
  if (b.mood === 'sleep' && !room.rest) go(b, 'idle')
  if (b.mood === 'idle' && !room.calm && b.age > b.nextStroll) {
    const home = b.home * room.width
    b.goal = within(Math.abs(b.x - within(home, room)) > 30 ? home : home + (room.rand() - 0.5) * 320, room)
    b.nextStroll = 12 + room.rand() * 30
    go(b, 'walk')
  }
}
