// @vitest-environment happy-dom
import 'fake-indexeddb/auto'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { expect, it } from 'vitest'
import { ContentsSheet } from '../src/modes/Contents'
import { partsOf, useContents } from '../src/store/contents'
import { useUi } from '../src/store/ui'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

it('says that a mode is full instead of claiming that something was added', () => {
  useUi.setState({ settingsTab: 'dock' })
  const many = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `n${i}`, type: 'notes', size: 'm' as const }))
  useContents.getState().put('dock', many(39))
  const box = document.body.appendChild(document.createElement('div'))
  const root = createRoot(box)
  act(() => root.render(<ContentsSheet />))
  const add = () => [...document.querySelectorAll<HTMLButtonElement>('.picker button')].find((b) => b.querySelector('b')?.textContent === 'Notes')!
  const told = () => document.querySelector('.sr[aria-live]')?.textContent
  expect(add().disabled).toBe(false)
  act(() => add().click())
  expect(partsOf(useContents.getState(), 'dock')).toHaveLength(40); expect(told()).toContain('Notes added')
  expect(add().disabled).toBe(true); expect(add().textContent).toContain('No room'); expect(document.body.textContent).toContain('This mode is full')
  act(() => root.unmount())
})
