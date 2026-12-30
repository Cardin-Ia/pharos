// @vitest-environment happy-dom
import 'fake-indexeddb/auto'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { expect, it, vi } from 'vitest'
import { endMeeting, findRoutine, problem, runRoutine, stopRoutine, useProgress, useRoutines, type Step } from '../src/engine/routines'
import { picked, pin } from '../src/store/commands'
import { activeProfile, useLayout } from '../src/store/layout'
import { readSaved, ready } from '../src/store/persist'
import { settings, useSettings } from '../src/store/settings'
import { ui, useUi } from '../src/store/ui'
import { Guides } from '../src/ui/Guides'
import { Routines } from '../src/ui/Routines'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
const save = (...steps: Step[]) => useRoutines.setState({ routines: [{ id: 'a', name: 'Start my coding setup', icon: 'star', steps }] })

it('keeps only five distinct command ids and toggles pins separately', async () => {
  for (const id of ['a', 'b', 'c', 'd', 'e', 'f', 'c']) picked(id)
  pin('a'); pin('b'); pin('a')
  expect((await readSaved()).commands?.state).toEqual({ recent: ['c', 'f', 'e', 'd', 'b'], pinned: ['b'] })
})

it('preserves a trial across reload and limits discard to the original profile', async () => {
  const s = useLayout.getState(), original = activeProfile(s)
  s.tryLayout()
  s.renameProfile(original.id, 'New')
  s.tryLayout()
  s.removeProfile(original.id)
  s.renameProfile('school', 'Other')
  useSettings.setState({ textSize: 'larger' })
  await readSaved()
  vi.resetModules()
  const { useLayout: again } = await import('../src/store/layout')
  const { settings: prefs } = await import('../src/store/settings')
  await (await import('../src/store/persist')).ready()
  expect(prefs().textSize).toBe('larger')
  expect(activeProfile(again.getState()).name).toBe('New')
  again.getState().finishTrial(false)
  expect(activeProfile(again.getState())).toEqual(original)
  expect(again.getState().profiles[1]?.name).toBe('Other')
  again.getState().tryLayout()
  again.getState().renameProfile(original.id, 'Kept')
  again.getState().finishTrial(true)
  expect(activeProfile(again.getState()).name).toBe('Kept')
  expect(again.getState().trial).toBeNull()
})

it('adds suggestions only on a press and offers a skippable tour only on request', async () => {
  await ready()
  const box = document.body.appendChild(document.createElement('div')), root = createRoot(box)
  await act(async () => root.render(<Guides />))
  expect(box.querySelector('aside')).toBeNull()
  act(() => ui({ tour: 1 }))
  expect(box.querySelector('img')?.getAttribute('src')).toBe('./buddies/' + settings().buddy.id + '.webp')
  act(() => box.querySelectorAll('button')[1]!.click())
  expect(useUi.getState().tour).toBe(2)
  await act(async () => root.render(<Routines />))
  expect(useRoutines.getState().routines).toEqual([])
  act(() => Array.from(document.querySelectorAll('button')).find((x) => x.textContent?.includes('Add Start my coding setup'))!.click())
  expect(findRoutine(' START my coding setup! ')?.name).toBe('Start my coding setup')
  expect(findRoutine('start')).toBeUndefined()
  act(() => root.unmount())
  box.remove()
})

it('rejects unsafe addresses and invalid steps, and reports the step that failed', async () => {
  expect(problem({ kind: 'focus', value: '-2' })).toBeTruthy()
  expect(problem({ kind: 'deck', value: 'missing' })).toBeTruthy()
  save({ kind: 'web', value: 'javascript:alert(1)' })
  expect(await runRoutine('a')).toBe(false)
  expect(useProgress.getState().run?.error).toContain('web address')
  stopRoutine()
})

it('stops at a checklist without running the next step', async () => {
  save({ kind: 'list', value: 'Ready?' }, { kind: 'meeting', value: '' })
  const result = runRoutine('a')
  expect(useProgress.getState().run?.resume).toBeDefined()
  stopRoutine()
  expect(await result).toBe(false)
  expect(settings().meeting).toBeUndefined()
})

it('restores the previous quiet timer and scene after repeated meeting starts', async () => {
  const dndUntil = Date.now() + 60000
  useSettings.setState({ dnd: true, dndUntil })
  save({ kind: 'meeting', value: '' })
  await runRoutine('a')
  await runRoutine('a')
  expect(settings().world.focus).toBe(false)
  expect(settings().dndUntil).toBeUndefined()
  endMeeting()
  expect(settings().world.focus).toBe(true)
  expect(settings().dndUntil).toBe(dndUntil)
})
