import type { NotifKind } from '../core/types'
import type { Brain, Mood } from './brain'

/** Everything a body needs to know for this frame. One object that changes in place, so nothing re-renders. */
export interface Pose {
  t: number
  dt: number
  mood: Mood
  age: number
  /** Each eases between 0 and 1. */
  walking: number
  carrying: number
  alarm: number
  joy: number
  nap: number
  hang: number
  shy: number
  /** Which foot is forward, in turns. */
  stride: number
  look: { x: number; y: number }
  /** 1 open, 0 shut. */
  eyes: number
  thud: number
  kind: NotifKind
}
export const newPose = (): Pose => ({ t: 0, dt: 0.016, mood: 'idle', age: 0, walking: 0, carrying: 0, alarm: 0, joy: 0, nap: 0, hang: 0, shy: 0, stride: 0, look: { x: 0, y: 0 }, eyes: 1, thud: 0, kind: 'info' })
/** How the whole body hops, squashes and leans. Shared by the 3D figure and the sprites made from it. */
export function stance(pose: Pose, still: boolean) {
  const { t } = pose
  const start = still ? 0 : pose.mood === 'deliver' && pose.age < 0.55 ? Math.sin((pose.age / 0.55) * Math.PI) * 0.3 : 0
  const hop = Math.max(pose.joy * Math.abs(Math.sin(t * 6.6)) * 0.42, pose.alarm * Math.abs(Math.sin(t * 11)) * 0.17, start)
  const flat = Math.sin(Math.min(1, pose.thud) * Math.PI) * 0.24 + (pose.mood === 'poked' && !still ? Math.max(0, Math.sin(pose.age * 15)) * 0.13 * Math.max(0, 1 - pose.age * 1.4) : 0) + pose.nap * (0.04 + 0.02 * Math.sin(t * 1.5))
  const breath = 0.012 * Math.sin(t * 2.2) * (1 - pose.hang)
  return { hop, wide: 1 + flat * 0.5, tall: 1 - flat + breath + pose.hang * 0.05, lean: Math.sin(t * 5) * 0.12 * pose.hang + 0.05 * Math.sin(t * 13) * pose.alarm }
}
/** How far the mouth is open: cheering, shouting, or a word when poked. */
export const said = (p: Pose) => Math.max(p.joy, p.alarm * (0.6 + 0.4 * Math.sin(p.t * 17)), p.mood === 'poked' ? 1 - Math.min(1, p.age) : 0, p.hang * 0.7)

/** What it is holding tells you what sort of signal came in, before you have read a word. */
export const THING: Record<NotifKind, 'letter' | 'clock' | 'coin' | 'star' | 'parcel' | 'cloud'> = { info: 'letter', mail: 'letter', deadline: 'clock', event: 'clock', focus: 'clock', money: 'coin', success: 'star', warning: 'parcel', code: 'parcel', system: 'parcel', weather: 'cloud' }

const near = (from: number, to: number, speed: number, dt: number) => from + (to - from) * Math.min(1, dt * speed)

/** Turns what the brain decided into how the body moves. */
export function feel(pose: Pose, b: Brain, dt: number, calm: boolean, look: { x: number; y: number }) {
  const ease = (from: number, to: boolean | number, speed = 9) => (calm ? +to : near(from, +to, speed, dt))
  pose.dt = dt
  // With reduced motion the clock stands still, so nothing sways, flickers or bounces. Only the pose changes.
  if (!calm) pose.t += dt
  pose.mood = b.mood
  pose.age = calm ? 9 : b.age
  const moving = !calm && b.goal !== null
  pose.walking = ease(pose.walking, moving)
  if (moving) pose.stride += dt * (b.mood === 'urgent' ? 3.6 : 1.55)
  pose.carrying = ease(pose.carrying, !!b.carrying && b.mood !== 'celebrate', 7)
  pose.alarm = ease(pose.alarm, b.mood === 'urgent')
  pose.joy = ease(pose.joy, b.mood === 'celebrate')
  pose.nap = ease(pose.nap, b.mood === 'sleep', 2.5)
  pose.hang = ease(pose.hang, b.mood === 'dragged' || b.mood === 'fall', 12)
  pose.thud = b.thud
  const up = b.carrying ? 0.7 : 0
  pose.look.x = ease(pose.look.x, b.mood === 'sleep' ? 0 : look.x * (1 - up), 7)
  pose.look.y = ease(pose.look.y, b.mood === 'sleep' ? 0 : Math.max(up, look.y), 7)
  // Two sines that rarely meet make blinks that never feel like a metronome.
  const blink = Math.sin(pose.t * 1.31) + Math.sin(pose.t * 2.17 + 1) > 1.93
  pose.eyes = calm ? (b.mood === 'sleep' ? 0.08 : 1) : near(pose.eyes, b.mood === 'sleep' ? 0.08 : b.mood === 'celebrate' ? 0.25 : blink ? 0.06 : 1, blink ? 34 : 18, dt)
}
