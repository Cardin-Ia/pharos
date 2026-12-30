import { expect, test } from 'vitest'
import { mixerInput } from '../electron/mixer'
import { fitPanel, workspaceOf } from '../src/core/workspaces'

test('a workspace stays visible when an external monitor is gone', () => {
  const box = { show: 'buddy', x: -1600, y: 1000, width: 1800, height: 400 }
  expect(workspaceOf([box])).toEqual([box])
  expect(fitPanel(box, { x: 0, y: 40, width: 1200, height: 720 })).toEqual({ x: 0, y: 360, width: 1200, height: 400 })
  expect(workspaceOf([box, box])).toBeNull()
  expect(workspaceOf([{ ...box, width: 0 }])).toBeNull()
  expect(workspaceOf([{ ...box, show: 'other' }])).toBeNull()
  expect(workspaceOf(Array.from({ length: 7 }, (_, i) => ({ ...box, show: 'w:' + i })))).toBeNull()
})
test('app level changes need a process id with start time and a whole percentage', () => {
  const id = '812-638123456789012345'
  expect(mixerInput(undefined)).toEqual({ id: '', level: 0 })
  expect(mixerInput({ id, level: 0 })).toEqual({ id, level: 0 })
  for (const bad of ['812', '812-5 ', '-40', 1, '']) expect(mixerInput({ id: bad, level: 50 })).toBeNull()
  for (const level of [-1, 101, 0.5, '80', NaN]) expect(mixerInput({ id, level })).toBeNull()
})
