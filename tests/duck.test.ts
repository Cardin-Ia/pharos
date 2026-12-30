import { expect, it } from 'vitest'
import { DOWN, makesRoom } from '../src/core/makes-room'

it('the island makes room only for a pointer above it, and until that has left', () => {
  const at = { left: 200, right: 480, top: 8, bottom: 50 }
  expect(makesRoom(false, at, 300, 3)).toBe(true)
  // On it, beside it or far below it is no reason to move.
  for (const [x, y] of [[300, 20], [100, 3], [300, 200]] as const) expect(makesRoom(false, at, x, y)).toBe(false)
  // Down, the room it made and the island itself keep it there.
  for (const [x, y] of [[300, 30], [170, 10], [300, 50 + DOWN]] as const) expect(makesRoom(true, at, x, y)).toBe(true)
  for (const [x, y] of [[100, 10], [300, 51 + DOWN], [170, 90]] as const) expect(makesRoom(true, at, x, y)).toBe(false)
})
