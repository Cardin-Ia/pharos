import type { BuddyId } from '../store/settings'
import { gesture, isGesture, type Motion } from './gestures'
import { gait, walk } from './gait'
import type { NotifKind } from '../core/types'
import { ACTS, type Act, type Brain, type Mood } from './brain'

/** Everything a body needs to know for this frame. One object that changes in place, so nothing re-renders. */
export interface Pose {
  id?: BuddyId
  motion?: Motion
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
  /** How much of each act shows, from 0 to 1. The old one fades while the new one comes in. */
  do: Record<Act, number>
  /** Seconds since the act began. */
  since: number
  /** Points to the left (-1), to the right (1) or up (0). */
  dir: -1 | 0 | 1
  /** Asleep in the dark, with a nightcap on. */
  cap: number
  /** Up on a widget and not on the floor. */
  high: number
  talk: number
}
const NONE = Object.fromEntries(Object.keys(ACTS).map((a) => [a, 0])) as Record<Act, number>
export const doing = (act: Act): Record<Act, number> => ({ ...NONE, [act]: 1 })
/** Turns once in the first part of every round and then holds still to be looked at. */
const turn = (age: number, round: number, share: number) => { const k = Math.min(1, (age % round) / (round * share)); return k * k * k * (k * (k * 6 - 15) + 10) * Math.PI * 2 }
/** How a jump starts and ends: 0 on the floor, 1 at the top. */
const leapt = (age: number, time: number) => (age < time ? Math.sin((age / time) * Math.PI) : 0)
export const newPose = (): Pose => ({ t: 0, dt: 0.016, mood: 'idle', age: 0, walking: 0, carrying: 0, alarm: 0, joy: 0, nap: 0, hang: 0, shy: 0, stride: 0, look: { x: 0, y: 0 }, eyes: 1, thud: 0, kind: 'info', do: { ...NONE }, since: 0, dir: 1, cap: 0, high: 0, talk: 0 })
/** How the whole body hops, squashes and leans. Shared by the 3D figure and the sprites made from it. */
export function stance(pose: Pose, still: boolean) {
  const { t, do: a, since } = pose
  const start = still ? 0 : pose.mood === 'deliver' && pose.age < 0.55 ? Math.sin((pose.age / 0.55) * Math.PI) * 0.3 : 0
  const beat = Math.abs(Math.sin(t * 5.4))
  const hammerBeat = still ? 0 : Math.pow(Math.max(0, Math.sin(t * 7)), 4)
  const slipK = still ? 0.45 : Math.min(1, since / 0.35) * Math.max(0, 1 - Math.max(0, since - 0.85) / 0.5)
  const rollK = still ? 0 : Math.min(1, (since % 0.9) / 0.9)
  const wakeK = still ? 1 : Math.min(1, since / 2.2)
  const snoreK = still ? 0.6 : Math.sin(t * 2.4)
  const acted = still ? 0 : a.twirl * leapt(since % 1.4, 0.7) * 0.34 + a.dance * beat * 0.16 + a.toss * leapt((since % 1.5) - 0.2, 0.4) * 0.12 + a.startle * leapt(since, 0.38) * 0.4 + a.listen * Math.abs(Math.sin(t * 3.4)) * 0.05
    + a.slip * Math.sin(Math.min(1, since / 0.55) * Math.PI) * 0.22 + a.roll * Math.sin(rollK * Math.PI) * 0.26 + a.crawl * Math.abs(Math.sin(t * 6.5)) * 0.04
    + a.proud * 0.05 + a.wakeup * Math.sin(wakeK * Math.PI) * 0.1 + a.gaming * Math.abs(Math.sin(t * 11)) * 0.08
  const hop = acted + Math.max(pose.joy * Math.abs(Math.sin(t * 6.6)) * 0.42, pose.alarm * Math.abs(Math.sin(t * 11)) * 0.17, start)
  const flat = (pose.motion?.squash ?? 0) + (still ? 0 : Math.sin(Math.min(1, pose.thud) * Math.PI) * 0.26) + (pose.mood === 'poked' && !still ? Math.max(0, Math.sin(pose.age * 15)) * 0.13 * Math.max(0, 1 - pose.age * 1.4) : 0) + pose.nap * (0.04 + 0.02 * Math.sin(t * 1.5))
    + a.dance * (1 - beat) * 0.07 + a.sulk * 0.05 + a.worry * 0.03 + a.shiver * 0.04 - a.stretch * 0.1 * Math.sin(Math.min(1, still ? 0.5 : since / 2.6) * Math.PI)
    + a.typing * 0.03 + a.hammer * hammerBeat * 0.09 + a.draw * 0.03 + a.crawl * 0.14 + a.roll * 0.12
    + a.embarrassed * 0.06 - a.proud * 0.06 + a.wakeup * (0.08 * (1 - wakeK) - 0.1 * Math.sin(wakeK * Math.PI))
    + a.snore * (0.08 * snoreK) + a.gaming * 0.025
  const breath = 0.012 * Math.sin(t * 2.2) * (1 - pose.hang)
  const step = pose.id && !still ? walk(pose.id, pose.stride, pose.walking) : { lift: 0, roll: 0, turn: 0 }
  return {
    shift: (pose.motion?.shift ?? 0) * pose.dir,
    hop: hop + step.lift + (pose.motion?.lift ?? 0),
    wide: 1 + flat * 0.5 + a.snore * 0.09 * Math.max(0, snoreK),
    tall: 1 - flat + breath + pose.hang * 0.05,
    lean: (pose.motion?.lean ?? 0) * pose.dir + step.roll + Math.sin(t * 5) * 0.12 * pose.hang + 0.05 * Math.sin(t * 13) * pose.alarm
      + a.dance * 0.13 * Math.sin(t * 5.4) + a.shiver * 0.022 * Math.sin(t * 46) + a.dizzy * 0.13 * Math.sin(t * 4.6) + a.sleepy * (0.05 + 0.05 * Math.sin(t * 1.3)) - a.point * 0.06 * pose.dir + a.worry * 0.012 * Math.sin(t * 21) + a.wave * 0.035 * Math.sin(t * 10) + a.listen * 0.05 * Math.sin(t * 3.4) - a.think * 0.05
      + a.typing * (still ? 0 : 0.025 * Math.sin(t * 12)) + a.hammer * (still ? -0.06 : -0.09 * Math.sin(t * 7)) + a.draw * (still ? 0.05 : 0.05 + 0.03 * Math.sin(t * 4.2))
      + a.polish * (still ? 0.04 : 0.05 * Math.sin(t * 5.5)) + a.crawl * (still ? 0.06 : 0.11 * Math.sin(t * 6.5))
      + a.slip * (-0.52 * slipK + (still ? 0 : 0.08 * Math.sin(t * 22))) + a.roll * (still ? 0.35 : -rollK * Math.PI * 2)
      + a.sleepwalk * (still ? 0.05 : 0.09 * Math.sin(t * 2.1))
      + a.embarrassed * (still ? -0.06 : -0.06 + 0.045 * Math.sin(t * 4.2))
      + a.proud * (still ? 0.03 : 0.04 * Math.sin(t * 2.6))
      + a.confused * (still ? 0.18 : 0.16 + 0.06 * Math.sin(t * 2.6))
      + a.suspicious * (still ? -0.07 : -0.07 + 0.03 * Math.sin(t * 1.8))
      + a.wakeup * (still ? 0 : 0.06 * (1 - wakeK))
      + a.snore * (still ? 0.04 : 0.05 * snoreK)
      + a.gaming * (still ? 0.04 : 0.09 * Math.sin(t * 7.5)),
    // How far it has turned round its own middle.
    spin: (pose.motion?.turn ?? 0) * pose.dir + step.turn + (still ? 0 : a.twirl * turn(since, 1.4, 0.5)) + a.dance * 0.35 * Math.sin(t * 5.4) - a.sulk * 0.95
      - a.embarrassed * 0.24 + a.suspicious * (still ? 0.26 : 0.3 * Math.sin(t * 1.6)),
    // Pitch forward/back for crawling, slipping, proud, snoring, and gaming.
    pitch: a.crawl * 0.36 + a.typing * 0.08 + a.draw * 0.07 - a.slip * 0.24 * slipK
      - a.proud * 0.09 + a.suspicious * 0.11 + a.snore * (-0.16 * snoreK) + a.gaming * 0.12 + a.embarrassed * 0.08,
  }
}
/** How far the mouth is open: cheering, shouting, or a word when poked. */
export const said = (p: Pose) => Math.max(p.motion?.mouth ?? 0, p.joy, p.alarm * (0.6 + 0.4 * Math.sin(p.t * 17)), p.mood === 'poked' ? 1 - Math.min(1, p.age) : 0, p.hang * 0.7, p.talk * (0.35 + 0.45 * Math.sin(p.t * 19)) * (p.nap > 0.5 ? 0 : 1),
  p.do.twirl * 0.8, p.do.dance * 0.5, p.do.toss * 0.7, p.do.startle * 0.8, p.do.wave * 0.45, p.do.slip * 0.9, p.do.hammer * 0.25, p.do.roll * 0.5,
  p.do.proud * 0.35, p.do.wakeup * Math.max(0, Math.sin(Math.min(1, p.since / 2.2) * Math.PI)) * 0.95, p.do.snore * (0.35 + 0.45 * Math.max(0, Math.sin(p.t * 2.4))), p.do.gaming * 0.3, yawn(p) * 0.95)
/** One long yawn in every round. */
export const yawn = (p: Pose) => p.do.sleepy * (p.since > 8.9 ? 0 : Math.max(0, Math.sin(Math.min(1, Math.max(0, ((p.since % 4.6) - 0.6) / 2)) * Math.PI)))

/** Eyes that curve up because something is good. */
export const glad = (p: Pose) => Math.max(p.joy, p.do.twirl, p.do.dance, p.do.roll * 0.8, p.do.proud * 0.9)
export const fret = (p: Pose) => Math.max(p.do.worry, p.do.shiver * 0.7, p.do.slip, p.do.embarrassed * 0.5, p.do.confused * 0.45)
export const sad = (p: Pose) => Math.max(fret(p), p.do.sulk * 0.8)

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
  if (moving) pose.stride += dt * (pose.id ? gait[pose.id][0] : 1) * (b.mood === 'urgent' ? 3.6 : Math.min(3.6, 1.55 * Math.sqrt(b.pace / 62)))
  pose.carrying = ease(pose.carrying, !!b.carrying && b.mood !== 'celebrate' && b.mood !== 'act', 7)
  pose.alarm = ease(pose.alarm, b.mood === 'urgent')
  pose.joy = ease(pose.joy, b.mood === 'celebrate')
  pose.nap = ease(pose.nap, b.mood === 'sleep', 2.5)
  pose.hang = ease(pose.hang, b.mood === 'dragged' || b.mood === 'fall', 12)
  pose.thud = b.thud
  const act = b.mood === 'act' ? b.act : null
  for (const k of Object.keys(pose.do) as Act[]) pose.do[k] = ease(pose.do[k], k === act, k === 'startle' || k === 'slip' ? 20 : 8)
  pose.since = calm ? 9 : act ? b.age : pose.since
  if (act && isGesture(act)) {
    pose.dir = b.face < 0 ? -1 : 1
    pose.motion = calm ? undefined : gesture(act, b.age, pose.do[act])
  } else if (pose.motion) {
    // Ease out if a press or a signal interrupts the scene.
    const m = pose.motion, k = calm ? 0 : Math.exp(-16 * dt)
    m.shift *= k; m.reach *= k; m.turn *= k; m.lean *= k; m.lift *= k; m.squash *= k; m.shut *= k; m.mouth *= k
    if (m.reach + m.lift + Math.abs(m.lean) < .001) pose.motion = undefined
  }
  if (act === 'point') pose.dir = b.dir === 'left' ? -1 : b.dir === 'right' ? 1 : 0
  pose.cap = ease(pose.cap, (b.night && b.mood === 'sleep') || act === 'sleepwalk' || act === 'snore', 5)
  pose.high = ease(pose.high, b.y > 0 && b.mood !== 'dragged' && b.mood !== 'fall', 9)
  pose.talk = calm ? 0 : ease(pose.talk, b.talk > 0, 14)
  if (b.mood === 'leap') pose.hang = ease(pose.hang, 0.35, 14)
  const up = b.carrying ? 0.7 : 0
  const gaze = act ? GAZE[act]?.(calm ? 0 : b.age, pose.dir) : null
  pose.look.x = ease(pose.look.x, b.mood === 'sleep' ? 0 : gaze ? gaze[0] : look.x * (1 - up), 7)
  pose.look.y = ease(pose.look.y, b.mood === 'sleep' ? 0 : gaze ? gaze[1] : Math.max(up, look.y), 7)
  // Two sines that rarely meet make blinks that never feel like a metronome.
  const blink = Math.sin(pose.t * 1.31) + Math.sin(pose.t * 2.17 + 1) > 1.93
  const shutEyes = b.mood === 'sleep' || act === 'sleepwalk' || act === 'snore'
  pose.eyes = calm ? (shutEyes ? 0.08 : 1) : near(pose.eyes, shutEyes ? 0.08 : b.mood === 'celebrate' || act === 'twirl' || act === 'dance' || act === 'roll' || act === 'proud' ? 0.25 : blink ? 0.06 : act === 'sleepy' ? (yawn(pose) > 0.5 ? 0.06 : HALF) : 1, blink ? 34 : 18, dt)
  if (!calm) {
    if (pose.motion) pose.eyes *= 1 - pose.motion.shut
    if (act === 'think') pose.eyes *= 0.78 + 0.15 * Math.sin(b.age * 3)
    if (act === 'listen') pose.eyes *= 0.7 + 0.3 * Math.cos(b.age * 3.4)
    if (act === 'sulk') pose.eyes *= 0.5
    if (act === 'polish') pose.eyes *= 0.74
    if (act === 'suspicious') pose.eyes *= 0.46
    if (act === 'wakeup') pose.eyes = b.age < 0.7 ? 0.08 : b.age < 1.3 ? 0.5 : 1
    if (act === 'startle' || act === 'slip') pose.eyes *= 1 + 0.24 * Math.exp(-b.age * 3)
  }
  if (calm && act) pose.eyes = act === 'sleepwalk' || act === 'snore' ? 0.08 : act === 'sleepy' ? HALF : act === 'twirl' || act === 'dance' || act === 'roll' || act === 'proud' ? 0.25 : act === 'polish' ? 0.74 : act === 'suspicious' ? 0.46 : 1
}
/** Eyes that can hardly stay open. */
export const HALF = 0.55
/** Where the eyes go during an act. The ones that are missing keep following the pointer. */
const GAZE: Partial<Record<Act, (age: number, dir: number) => [x: number, y: number]>> = {
  point: (_, dir) => (dir ? [dir, 0.15] : [0.1, 1]), think: () => [0.6, 0.9], read: (age) => [0.35 * Math.sin(age * 1.7), -0.95], toss: () => [0.2, 0.9],
  look: (age) => [age < 1.1 ? -1 : age < 2.2 ? 1 : 0, 0.2], sulk: () => [0.7, 0], sleepy: () => [0, -0.5], umbrella: () => [0, 0.8], dizzy: (age) => [Math.cos(age * 9), Math.sin(age * 9)], worry: (age) => [0.5 * Math.sin(age * 3), 0.2], startle: () => [0, 0.4],
  typing: (age) => [0.18 * Math.sin(age * 4), -0.75], hammer: () => [0.25, -0.35], draw: (age) => [0.25 * Math.sin(age * 3.8), -0.65], polish: () => [0.1, -0.45], crawl: () => [0.2, 0.1], slip: () => [0, 0.7], roll: () => [0, 0], sleepwalk: () => [0, 0],
  embarrassed: () => [-0.45, -0.5], proud: () => [0.05, 0.38], confused: (age) => [0.55 * Math.sin(age * 2.2), 0.35], suspicious: (age) => [0.85 * Math.sin(age * 1.9), 0.05], wakeup: () => [0, 0.25], snore: () => [0, 0], gaming: (age) => [0.32 * Math.sin(age * 6), -0.5],
}
