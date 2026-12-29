// @vitest-environment happy-dom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { Said } from '../src/link/client'
import type { Verb } from '../src/link/words'
import { Companion } from '../src/phone/Companion'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
let root: Root
let answer: (s: Said) => Promise<void>
const say = vi.fn((_v: Verb) => new Promise<Said>((yes) => { answer = (s) => act(async () => yes(s)) }))
const find = <T extends HTMLElement>(q: string) => document.querySelector<T>(q)
const click = (q: string) => act(async () => find(q)!.click())
const type = (text: string) => act(async () => {
  const el = find<HTMLInputElement>('.pp-form input')!
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(el, text)
  el.dispatchEvent(new Event('input', { bubbles: true }))
})
const typed = () => find<HTMLInputElement>('.pp-form input')?.value
beforeEach(async () => {
  vi.stubGlobal('matchMedia', () => ({ matches: false })); say.mockClear()
  root = createRoot(document.body.appendChild(document.createElement('div')))
  await act(async () => root.render(<Companion url="http://192.168.1.5:4272" gone={() => {}} link={{ hub: {}, ahead: 0, status: 'on', say, wake: () => {} }} />))
  await click('.pp-add')
})
afterEach(() => { act(() => root.unmount()); document.body.innerHTML = ''; vi.unstubAllGlobals() })

it('keeps what was typed after sending, and closes when nothing was', async () => {
  await type('Milk'); await click('.pp-form .pp-go')
  await type('Milk and eggs')
  await answer({ ok: true })
  expect(typed()).toBe('Milk and eggs')
  await click('.pp-form .pp-go')
  expect(say.mock.calls.map(([v]) => v)).toEqual([{ do: 'task', text: 'Milk' }, { do: 'task', text: 'Milk and eggs' }])
  await answer({ ok: false, error: 'No' })
  expect(typed()).toBe('Milk and eggs')
  await click('.pp-form .pp-go'); await answer({ ok: true })
  expect(typed()).toBeUndefined()
})
it('does not close what was opened meanwhile', async () => {
  await type('Milk'); await click('.pp-form .pp-go')
  await click('.pp-sheet header .pp-round'); await click('[aria-label="More"]')
  await answer({ ok: true })
  expect(find('.pp-sheet')?.getAttribute('aria-label')).toBe('More')
})
