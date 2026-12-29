import type { Mood } from './brain'

/** One frame is this many cells square. */
export const CELLS = 72
export type Clip = 'idle' | 'walk' | 'hold' | 'urgent' | 'run' | 'cheer' | 'nap' | 'hang' | 'poke'
/** `stride` clips follow the feet and not the clock. `rest` is the frame shown when nothing may move. */
export const CLIPS: Record<Clip, { n: number; fps: number; play: 'loop' | 'swing' | 'once' | 'stride'; rest: number }> = {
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

export function clipOf(mood: Mood, moving: boolean): Clip {
  if (mood === 'urgent') return moving ? 'run' : 'urgent'
  if (mood === 'deliver') return moving ? 'walk' : 'hold'
  return ({ idle: 'idle', walk: 'walk', celebrate: 'cheer', sleep: 'nap', dragged: 'hang', fall: 'hang', poked: 'poke' } as const)[mood]
}
/** Which picture of a clip to show. `age` is seconds since the clip began, `stride` counts steps. */
export function frameOf(clip: Clip, age: number, stride: number, still: boolean): number {
  const { n, fps, play, rest } = CLIPS[clip]
  if (still) return rest
  if (play === 'stride') return Math.floor((stride - Math.floor(stride)) * n) % n
  const at = Math.floor(Math.max(0, age) * fps)
  if (play === 'once') return Math.min(n - 1, at)
  if (play === 'loop') return at % n
  const round = at % (2 * n - 2)
  return round < n ? round : 2 * n - 2 - round
}
