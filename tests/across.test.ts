// @vitest-environment happy-dom
import { beforeEach, expect, it } from 'vitest'
import { dayKey, plusDays } from '../src/core/numbers'
import { EMPTY_LIFE } from '../src/core/life'
import { EMPTY } from '../src/core/things'
import { useData } from '../src/store/data'
import { activePage, useLayout, upgradeBoard, type WidgetRef } from '../src/store/layout'
import { useLife } from '../src/store/life'
import { useThings } from '../src/store/things'
import { useUi } from '../src/store/ui'
import { WIDGETS } from '../src/widgets'
import { placesFor, put, spotsOf, TAKES, taskThing, webThing, would, type Thing } from '../src/widgets/across'

const w = (type: string, set?: WidgetRef['set']): WidgetRef => upgradeBoard({ id: `my-${type}`, type, ...(set && { set }) })
const data = useData.getState
const day = (n: number) => dayKey(plusDays(Date.now(), n))
/** All that a drop may change, without what only says when it was touched. */
const all = () => { const { tasks, deadlines, notes, reminders, timer } = data(), { papers, clips, photos } = useThings.getState(), { cards, quads } = useLife.getState(); return JSON.parse(JSON.stringify({ tasks, deadlines, notes, reminders, timer, papers: papers.map(({ updatedAt: _, ...p }) => p).filter((p) => Object.values(p).some((v) => Array.isArray(v) && v.length)), clips, photos, cards, quads })) }
const undo = () => useUi.getState().toasts.at(-1)!.action!.run()
let task: Thing
beforeEach(() => {
  useData.setState({ tasks: [], deadlines: [], notes: [], reminders: [], timer: null, doneLog: [] })
  useThings.setState({ ...EMPTY }); useLife.setState({ ...EMPTY_LIFE }); useUi.setState({ toasts: [] })
  task = taskThing(data().addTask('Essay', plusDays(Date.now(), 2) + 15 * 3600e3))!
})
const link: Thing = webThing('Tides', 'https://example.com/tides'), note: Thing = { kind: 'note', id: 'n', title: 'Rope', text: 'Rope\nTen meters' }, picture: Thing = { kind: 'picture', id: 'p', title: 'Boat.png', from: 'shelf' }

it('only names widgets that there are', () => { for (const t of Object.keys(TAKES)) expect(Object.hasOwn(WIDGETS, t), t).toBe(true) })

it.each([
  ['tasks', link, null], ['tasks', note, null], ['notes', 0, null], ['notes', link, null], ['checklist', 0, null], ['checklist', note, null], ['shelf', 0, null], ['shelf', link, null], ['quicklinks', link, null], ['photos', picture, null],
  ['weekplan', 0, 4], ['weekplan', 0, ''], ['weekplan', note, 1], ['calendar', 0, 4], ['today', 0, null], ['kanban', 0, 'doing'], ['kanban', 0, 'done'], ['kanban', link, 'doing'], ['eisenhower', 0, '3'], ['eisenhower', note, '1'],
  ['ownboard', 0, 'doing'], ['ownboard', link, 'done'], ['focus', 0, null], ['reminders', 0, null], ['deadlines', 0, null],
] as [string, Thing | 0, string | number | null][])('%s takes it and gives it back', (type, x, spot) => {
  const was = all()
  expect(put(x || task, w(type), typeof spot === 'number' ? day(spot) : spot)).toBe(true)
  expect(all()).not.toEqual(was)
  undo()
  expect(all()).toEqual(was)
})
it('undoes a drop on a board of tasks as well, with the tick', () => {
  const was = all(), b = w('ownboard', { from: 'tasks' })
  put(task, b, 'done'); expect(data().tasks[0]!.done).toBe(true); expect(data().tasks).toHaveLength(1)
  undo(); expect({ ...all(), papers: [] }).toEqual({ ...was, papers: [] })
})
it('keeps the time of a task on its new day, and does not make a second one', () => {
  put(task, w('weekplan'), day(5))
  const [t, ...more] = data().tasks
  expect(more).toHaveLength(0); expect(dayKey(t!.due!)).toBe(day(5)); expect(new Date(t!.due!).getHours()).toBe(new Date(task.at!).getHours()); expect(t!.dueDay).toBeFalsy()
})
it.each([
  [task0, 'tasks', null, /already/], [task0, 'photos', null, /Only pictures/], [task0, 'quicklinks', null, /Only links/], [task0, 'weekplan', null, /one of the days/], [task0, 'calendar', null, /Connect a calendar/], [task0, 'kanban', null, /columns/], [task0, 'kanban', 'todo', /already/], [task0, 'clock', null, /Clock.* does not take tasks/i],
  [() => picture, 'tasks', null, /Pictures/], [() => picture, 'weekplan', '2030-01-01', /Pictures/], [() => note, 'reminders', null, /day or a time/], [() => note, 'deadlines', null, /day first/], [() => note, 'notes', null, /already/],
] as [() => Thing, string, string | null, RegExp][])('says why it cannot %#', (x, type, spot, why) => {
  const was = all(), is = would(x(), w(type), spot)
  expect(is.no).toBe(true); expect(is.run).toBeUndefined(); expect(is.says).toMatch(why)
  expect(put(x(), w(type), spot)).toBe(false); expect(useUi.getState().toasts.at(-1)!.text).toMatch(why); expect(all()).toEqual(was)
})
function task0() { return task }
it('does not start a second timer, and leaves another one alone when undone', () => {
  put(task, w('focus'), null); const back = useUi.getState().toasts.at(-1)!.action!.run
  expect(would(task, w('focus'), null).no).toBe(true)
  data().stopTimer(); data().startTimer(5); back(); expect(data().timer).not.toBeNull()
})
it('turns the tasks of a calendar on with the first drop, and off again', () => {
  useLayout.getState().addWidget('calendar', WIDGETS.calendar.size)
  const ref = () => activePage(useLayout.getState()).items.flatMap((i) => i.widgets).filter((x) => x.type === 'calendar').at(-1)!
  put(task, ref(), day(4)); expect(ref().set?.tasks).toBe(true); undo(); expect(ref().set?.tasks).toBeUndefined()
})
it('lists the places on the page that would take it, and not its own', () => {
  useLayout.getState().addWidget('weekplan', WIDGETS.weekplan!.size); useLayout.getState().addWidget('photos', WIDGETS.photos!.size)
  const places = placesFor(task), types = places.map((p) => p.w.type)
  expect(types).toContain('weekplan'); expect(types).not.toContain('photos'); expect(types).not.toContain('tasks')
  const plan = places.find((p) => p.w.type === 'weekplan')!
  expect(plan.spots).toHaveLength(6); expect(spotsOf(plan.w)).toHaveLength(7)
  expect(placesFor(task, plan.w.id).map((p) => p.w.id)).not.toContain(plan.w.id)
})
