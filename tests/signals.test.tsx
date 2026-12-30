// @vitest-environment happy-dom
import 'fake-indexeddb/auto'
import { MotionConfig } from 'motion/react'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { expect, it } from 'vitest'
import { useData } from '../src/store/data'
import { notify, useNotifs } from '../src/store/notifs'
import { ready, settled } from '../src/store/persist'
import { SignalList } from '../src/ui/Signals'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

it('opens a pile, explains the rule and makes a task from the chosen signal', async () => {
  await ready()
  const box = document.body.appendChild(document.createElement('div'))
  const root = createRoot(box)
  const first = notify({ source: 'Rules', title: 'Call home', rule: true, reason: 'Rule “Evening”.' })!
  notify({ source: 'Rules', title: 'Dinner', priority: 'urgent' })
  await act(async () => root.render(<MotionConfig isStatic><SignalList /></MotionConfig>))
  expect(box.textContent).not.toContain('Call home')
  act(() => box.querySelector<HTMLButtonElement>('header button')!.click())
  expect(box.textContent).toContain('Rules · Rule “Evening”.')
  const row = box.querySelector(`[data-signal="${first.id}"]`)!
  act(() => row.querySelector<HTMLButtonElement>('.sig-words > button')!.click())
  expect(useData.getState().tasks[0]?.title).toBe('Call home')
  expect(useNotifs.getState().list.find((n) => n.id === first.id)?.dismissedAt).toBeTruthy()
  act(() => root.unmount())
  await settled()
})
