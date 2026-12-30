import { expect, it } from 'vitest'
import type { Goal } from '../src/core/goals'
import { harborOf } from '../src/world/harbor'

const now = new Date(2026, 11, 12, 10).getTime()
const data = { tasks: [], deadlines: [], focusLog: [] }
const goal: Goal = { id: 'a', title: 'Read', target: 2, from: 'hand', step: 1, since: now - 864000000, span: 'day', days: { '2026-12-08': 2 } }

it('keeps cleared tasks and counts a restored task once', () => {
  const task = { id: '1', title: 'Pack', done: true, createdAt: 1, doneAt: 3 }
  const doneLog = ['1', '2'].map((id) => ({ id, kind: 'task' as const, at: 3, title: 'Pack' }))
  expect(harborOf({ ...data, tasks: [task], doneLog }, [], [], [], now).ships).toBe(2)
})

it('grows buildings from all focus minutes', () => {
  const port = (minutes: number) => harborOf({ ...data, focusLog: [{ at: 1, minutes }] }, [], [], [], now)
  expect(port(24).stages).toEqual([0, 0, 0, 0, 0])
  expect(port(150).stages).toEqual([2, 1, 1, 1, 1])
  expect(port(900).stages).toEqual([3, 3, 3, 3, 3])
})

it('remembers a finished day without adding different days together', () => {
  const other = { ...goal, days: { '2026-12-08': 1, '2026-12-09': 1 } }
  expect(harborOf(data, [goal, other], [], [], now).flags).toBe(1)
})

it('shows available mail and orders upcoming departures', () => {
  const events = [50, -1, 5].map((n) => ({ title: 'Trip', uid: String(n), allDay: false, start: now + n }))
  const port = harborOf(data, [], [{ read: false }, { read: true }, { read: false, snoozedUntil: now + 1 }], events, now)
  expect(port.mail).toBe(1)
  expect(port.departures.map((d) => d.uid)).toEqual(['5', '50'])
})

it('keeps all-day departures and goals earned through focus', () => {
  const events = [{ uid: 'holiday', allDay: true, start: now + 86400000, title: 'Holiday' }]
  const port = harborOf({ ...data, focusLog: [{ at: now - 86400000, minutes: 25 }] }, [{ ...goal, from: 'focus', target: 25 }], [], events, now)
  expect(port.departures).toEqual(events)
  expect(port.flags).toBe(1)
})
