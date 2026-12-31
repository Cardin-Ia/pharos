// @vitest-environment happy-dom
import 'fake-indexeddb/auto'
import { createRoot } from 'react-dom/client'
import { flushSync } from 'react-dom'
import { ThisWidget } from '../src/widgets/options'
import OwnBoard from '../src/widgets/more/views/ownboard'
import { expect, it } from 'vitest'
import { useContents } from '../src/store/contents'
import { activePage, useLayout } from '../src/store/layout'
import { useLife } from '../src/store/life'
import { replaceSaved } from '../src/store/persist'
import { useThings } from '../src/store/things'
import { buildExport, commitImport, planImport } from '../src/ui/io'
import { spotsOf, taskThing, would } from '../src/widgets/across'
import { WIDGETS } from '../src/widgets'

const columns = Array.from({ length: 15 }, (_, i) => ({ id: 'col' + i, title: 'Stage ' + i, tint: i % 6, done: i === 14 }))
const life = { columns, cards: { essay: 'col13', finished: 'col14' }, sizes: { essay: 45 } }
const tasks = [{ id: 'essay', title: 'Essay', done: false, createdAt: 1 }, { id: 'finished', title: 'Read', done: true, createdAt: 2 }]
const legacy = { id: 'work', type: 'kanban', set: { title: 'Writing', look: 'bare' } }
const local = { id: 'local', type: 'ownboard', set: { from: 'tasks' } }
const box = { i: 'stack', x: 1, y: 3, w: 6, h: 5 }
const stack = { id: 'stack', active: 1, widgets: [local, legacy], free: { lg: { left: 0, right: 0.7, top: 40, height: 400 } } }
const page = { id: 'page', name: 'Today', layouts: { lg: [box] }, items: [stack] }
const layouts = { active: 'layout', profiles: [{ id: 'layout', name: 'Work', icon: 'home', page: 'page', pages: [page] }] }
const modes = { dock: [{ ...legacy, id: 'second', size: 'l' }] }
const things = { papers: [{ id: local.id, kind: 'board', updatedAt: 1, cards: [], columns: [{ id: 'col0', title: 'Local', tint: 0 }], at: { essay: 'col0' } }] }
const oldFile = { app: 'pharos', version: 1, layouts, modes, content: { life, tasks, things } }

function verify() {
  const current = activePage(useLayout.getState())
  const board = current.items[0]!.widgets[1]!
  const dock = useContents.getState().by.dock![0]!
  expect(current.layouts.lg).toEqual([box])
  expect(current.items[0]).toMatchObject({ ...stack, widgets: [local, { id: 'work', type: 'ownboard', set: { ...legacy.set, from: 'shared' } }] })
  expect(dock).toMatchObject({ id: 'second', type: 'ownboard', size: 'l', set: { from: 'shared' } })
  expect(useLife.getState()).toMatchObject(life)
  expect(useThings.getState().papers).toEqual(things.papers)
  expect(spotsOf(board)).toEqual(columns.map(c => ({ key: c.id, name: c.title })))
  const root = document.createElement('div')
  const view = createRoot(root)
  flushSync(() => view.render(<ThisWidget.Provider value={board}><OwnBoard /></ThisWidget.Provider>))
  const rendered = root.querySelectorAll('.kan-col')
  expect(rendered).toHaveLength(columns.length)
  expect(rendered[13]!.querySelector('.l-open b')?.textContent).toBe('Essay')
  expect(rendered[14]!.querySelector('.l-card.done b')?.textContent).toBe('Read')
  view.unmount()
  const task = taskThing('essay')!
  expect(would(task, board, 'col13').no).toBe(true)
  const undo = would(task, board, 'col1').run!()
  expect(would(task, dock, 'col1').no).toBe(true)
  expect(would(task, local, 'col0').no).toBe(true)
  undo()
  expect(useLife.getState().cards).toEqual(life.cards)
}

it('loads saved Kanban widgets in a stack and dock and keeps the shared board through backup and restore', async () => {
  expect(Object.hasOwn(WIDGETS, 'kanban')).toBe(false)
  expect(WIDGETS.ownboard!.name).toBe('Custom board')
  const doc = (state: object, version = 1) => ({ state, version, rev: 'old' })
  await replaceSaved(async () => ({
    layout: doc(layouts, 2), contents: doc({ by: modes }), life: doc(life), data: doc({ tasks }), things: doc(things),
  }))
  verify()
  for (const file of [oldFile, JSON.parse(JSON.stringify(buildExport(true).file))]) {
    useLife.setState({ columns: [], cards: {}, sizes: {} })
    useContents.setState({ by: {} })
    useThings.setState({ papers: [] })
    const plan = planImport(file)
    await commitImport(plan, false)
    verify()
  }
})
