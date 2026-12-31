import { durations, gestures, isGesture, type Gesture } from './gestures'
import type { Act, Mood } from './brain'

/** One frame is this many cells square. */
export const CELLS = 72
export type Clip = 'idle' | 'walk' | 'hold' | 'urgent' | 'run' | 'cheer' | 'nap' | 'hang' | 'poke'
interface Play { n: number; fps: number; play: 'loop' | 'swing' | 'once' | 'stride'; rest: number }
/** `stride` clips follow the feet and not the clock. `rest` is the frame shown when nothing may move. */
export const CLIPS: Record<Clip, Play> = {
  idle: { n: 5, fps: 5, play: 'swing', rest: 2 },
  walk: { n: 8, fps: 0, play: 'stride', rest: 0 },
  hold: { n: 5, fps: 6, play: 'swing', rest: 2 },
  urgent: { n: 8, fps: 14, play: 'loop', rest: 0 },
  run: { n: 8, fps: 0, play: 'stride', rest: 0 },
  cheer: { n: 12, fps: 12, play: 'loop', rest: 2 },
  nap: { n: 4, fps: 2, play: 'swing', rest: 0 },
  hang: { n: 6, fps: 9, play: 'loop', rest: 0 },
  poke: { n: 6, fps: 9, play: 'once', rest: 0 },
}
export const ORDER = Object.keys(CLIPS) as Clip[]
/** Where each clip starts in the sheet. */
export const START = Object.fromEntries(ORDER.map((c, i) => [c, ORDER.slice(0, i).reduce((a, k) => a + CLIPS[k].n, 0)])) as Record<Clip, number>
export const FRAMES = ORDER.reduce((a, k) => a + CLIPS[k].n, 0)
export const COLUMNS = 10


/** The acts have a sheet of their own. It is only fetched when the first act is played, so a page that just opened stays light. */
export type MoreClip = 'typing' | 'hammer' | 'draw' | 'polish' | 'crawl' | 'slip' | 'roll' | 'sleepwalk' | 'embarrassed' | 'proud' | 'confused' | 'suspicious' | 'wakeup' | 'snore' | 'gaming'
export type ActClip = Exclude<Act, 'look' | 'point' | MoreClip> | 'pointSide' | 'pointUp' | 'dream'
const extra = Object.fromEntries(gestures.map(name => [name, {
  n: Math.round(durations[name] * 12) + 1, fps: 12, play: 'once', rest: 0,
}])) as Record<Gesture, Play>
export const ACT_CLIPS: Record<ActClip, Play> = {
  ...extra,
  pointSide: { n: 3, fps: 5, play: 'swing', rest: 1 }, pointUp: { n: 3, fps: 5, play: 'swing', rest: 1 }, wave: { n: 6, fps: 10, play: 'loop', rest: 1 }, think: { n: 4, fps: 3, play: 'swing', rest: 1 },
  read: { n: 4, fps: 2, play: 'swing', rest: 1 }, twirl: { n: 10, fps: 10 / 1.4, play: 'loop', rest: 9 }, dance: { n: 8, fps: 8 / 1.1636, play: 'loop', rest: 1 }, toss: { n: 9, fps: 6, play: 'loop', rest: 4 },
  worry: { n: 4, fps: 8, play: 'loop', rest: 0 }, sleepy: { n: 9, fps: 9 / 4.6, play: 'loop', rest: 0 }, sit: { n: 4, fps: 3, play: 'swing', rest: 1 }, peek: { n: 3, fps: 3, play: 'swing', rest: 1 },
  listen: { n: 8, fps: 8 / 1.848, play: 'loop', rest: 1 }, shiver: { n: 2, fps: 12, play: 'loop', rest: 0 }, umbrella: { n: 4, fps: 3, play: 'swing', rest: 1 }, sulk: { n: 3, fps: 2, play: 'swing', rest: 1 },
  dizzy: { n: 8, fps: 8, play: 'loop', rest: 0 }, startle: { n: 5, fps: 10, play: 'once', rest: 2 }, stretch: { n: 5, fps: 3.4, play: 'swing', rest: 4 }, dream: { n: 4, fps: 2, play: 'swing', rest: 0 },
}
export const ACT_ORDER = Object.keys(ACT_CLIPS).filter(c => !isGesture(c)) as ActClip[]
const offsets = (list: ActClip[]) => list.map((c, i) => [c, list.slice(0, i).reduce((a, k) => a + ACT_CLIPS[k].n, 0)])
export const ACT_START = Object.fromEntries([...offsets(ACT_ORDER), ...offsets(gestures)]) as Record<ActClip, number>
export const GESTURE_FRAMES = gestures.reduce((a, k) => a + extra[k].n, 0)
export const ACT_FRAMES = ACT_ORDER.reduce((a, k) => a + ACT_CLIPS[k].n, 0)

/** Hand-made extra animations live in their own lazy sheet so phones only fetch them when used. */
export const MORE_CLIPS: Record<MoreClip, Play> = {
  typing: { n: 6, fps: 8, play: 'loop', rest: 1 },
  hammer: { n: 6, fps: 7, play: 'loop', rest: 0 },
  draw: { n: 6, fps: 5, play: 'loop', rest: 1 },
  polish: { n: 6, fps: 6, play: 'loop', rest: 1 },
  crawl: { n: 6, fps: 6, play: 'loop', rest: 1 },
  slip: { n: 6, fps: 7, play: 'once', rest: 2 },
  roll: { n: 8, fps: 8 / 0.9, play: 'loop', rest: 0 },
  sleepwalk: { n: 6, fps: 4, play: 'loop', rest: 1 },
  embarrassed: { n: 5, fps: 5, play: 'swing', rest: 2 },
  proud: { n: 5, fps: 4, play: 'swing', rest: 2 },
  confused: { n: 6, fps: 4, play: 'loop', rest: 1 },
  suspicious: { n: 6, fps: 4, play: 'swing', rest: 2 },
  wakeup: { n: 6, fps: 3.5, play: 'once', rest: 5 },
  snore: { n: 6, fps: 3, play: 'loop', rest: 2 },
  gaming: { n: 6, fps: 8, play: 'loop', rest: 1 },
}
export const MORE_ORDER = Object.keys(MORE_CLIPS) as MoreClip[]
export const MORE_START = Object.fromEntries(MORE_ORDER.map((c, i) => [c, MORE_ORDER.slice(0, i).reduce((a, k) => a + MORE_CLIPS[k].n, 0)])) as Record<MoreClip, number>
export const MORE_FRAMES = MORE_ORDER.reduce((a, k) => a + MORE_CLIPS[k].n, 0)
export const isMoreClip = (c: string | null): c is MoreClip => !!c && Object.hasOwn(MORE_CLIPS, c)
export const moreFrame = (clip: MoreClip, age: number, still: boolean) => frame(MORE_CLIPS[clip], age, 0, still)

/** Which act clip to show, if any. Looking about is only a matter of the eyes, and those are drawn live. */
export function actClip(b: { mood: Mood; act: Act | null; dir: string; night: boolean }): ActClip | MoreClip | null {
  if (b.mood === 'sleep') return b.night ? 'dream' : null
  if (b.mood !== 'act' || !b.act || b.act === 'look') return null
  return b.act === 'point' ? (b.dir === 'up' ? 'pointUp' : 'pointSide') : b.act
}

export function clipOf(mood: Mood, moving: boolean): Clip {
  if (mood === 'urgent') return moving ? 'run' : 'urgent'
  if (mood === 'deliver') return moving ? 'walk' : 'hold'
  return ({ idle: 'idle', walk: 'walk', celebrate: 'cheer', sleep: 'nap', dragged: 'hang', fall: 'hang', poked: 'poke', act: 'idle', leap: 'hang' } as const)[mood]
}
/** Which picture of a clip to show. `age` is seconds since the clip began, `stride` counts steps. */
export const frameOf = (clip: Clip, age: number, stride: number, still: boolean) => frame(CLIPS[clip], age, stride, still)
export const actFrame = (clip: ActClip, age: number, still: boolean) => frame(ACT_CLIPS[clip], age, 0, still)
function frame({ n, fps, play, rest }: Play, age: number, stride: number, still: boolean): number {
  if (still) return rest
  if (play === 'stride') return Math.floor((stride - Math.floor(stride)) * n) % n
  const at = Math.floor(Math.max(0, age) * fps)
  if (play === 'once') return Math.min(n - 1, at)
  if (play === 'loop') return at % n
  const round = at % (2 * n - 2)
  return round < n ? round : 2 * n - 2 - round
}
