import type { BuddyId } from '../store/settings'

/** Step rate, lift, side roll and shoulder turn. */
export const gait: Record<BuddyId, [number, number, number, number]> = {
  wick: [1, .065, .04, .06], gus: [1.27, .11, .08, .12], pinch: [1.45, .02, .03, .21], bob: [.83, .09, .12, .02],
  otto: [1.12, .03, .05, .16], pip: [1.32, .055, .16, .04], finn: [1.15, .07, .04, .19], mochi: [.75, .04, .13, .09],
  pearl: [.62, .14, .025, .06], rusty: [.98, .035, .09, .14], skipper: [.7, .02, .06, .09], nova: [1.03, .12, .08, .1],
  inky: [.88, .08, .06, .2], pebble: [1.38, .095, .14, .07], echo: [1.08, .13, .04, .15], barnaby: [.65, .06, .055, .13], wisp: [.57, .105, .045, .09],
}
export function walk(id: BuddyId, stride: number, weight: number) {
  const [, lift, roll, turn] = gait[id], beat = stride * Math.PI * 2
  return { lift: lift * weight * Math.abs(Math.sin(beat)), roll: roll * weight * Math.cos(beat), turn: turn * weight * Math.sin(beat) }
}
