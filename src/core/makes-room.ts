/** How far it goes down: past the tabs of a browser that fills the screen. */
export const DOWN = 50
const SIDE = 50

export interface Spot { left: number; right: number; top: number; bottom: number }
/**
 * Whether the island makes room. `at` is where it is when it does not. A pointer above it wants what is behind, so it goes
 * down, and it stays there while the pointer is in the room it made or on the island itself.
 */
export function makesRoom(down: boolean, at: Spot, x: number, y: number): boolean {
  if (!down) return y < at.top && x >= at.left && x <= at.right
  const wide = x >= at.left - SIDE && x <= at.right + SIDE
  return wide && y < at.top + DOWN ? true : x >= at.left && x <= at.right && y <= at.bottom + DOWN
}
