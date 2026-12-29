// @vitest-environment happy-dom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { KeyFace } from '../src/ui/KeyFace'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
let root: Root
afterEach(() => { act(() => root.unmount()); document.body.innerHTML = '' })
function slider(mins: boolean) {
  const onSlide = vi.fn()
  const box = document.body.appendChild(document.createElement('div'))
  root = createRoot(box)
  act(() => root.render(<KeyFace k={{ kind: 'slider', label: 'Timer', icon: 'timer', color: '#ffffff' }} now={{ value: 0, text: 'Off', ...(mins && { mins: true }) }} onPress={() => {}} onSlide={onSlide} />))
  const el = box.querySelector<HTMLElement>('[role=slider]')!
  el.getBoundingClientRect = () => ({ left: 0, right: 228, top: 0, bottom: 100, width: 228, height: 100, x: 0, y: 0 }) as DOMRect
  el.setPointerCapture = () => {}
  const point = (type: string, x: number, y = 50) => act(() => { el.dispatchEvent(new PointerEvent(type, { bubbles: true, clientX: x, clientY: y, button: 0 })) })
  const key = (k: string) => act(() => { el.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true })) })
  return { onSlide, el, point, key, at: () => el.getAttribute('aria-valuenow') }
}

describe('a slider for a timer', () => {
  it('counts only where it is let go', () => {
    const s = slider(true)
    s.point('pointerdown', 64); s.point('pointermove', 114)
    expect(s.at()).toBe('50'); expect(s.onSlide).not.toHaveBeenCalled()
    s.point('pointerup', 114)
    expect(s.onSlide.mock.calls).toEqual([[0.5, true]])
    // A little past the end is still the end.
    s.point('pointerdown', 114); s.point('pointerup', 240)
    expect(s.onSlide).toHaveBeenLastCalledWith(1, true)
  })
  it('is left alone by letting go beside it, by Escape and when the system takes the finger away', () => {
    const s = slider(true)
    s.point('pointerdown', 114); s.point('pointerup', 114, 300)
    expect(s.at()).toBe('0')
    s.point('pointerdown', 114); s.key('Escape'); expect(s.at()).toBe('0'); s.point('pointermove', 150); s.point('pointerup', 114)
    s.point('pointerdown', 114); s.point('pointercancel', 114)
    expect(s.onSlide).not.toHaveBeenCalled()
  })
  it('the others move along with the finger', () => {
    const s = slider(false)
    s.point('pointerdown', 114)
    expect(s.onSlide.mock.calls).toEqual([[0.5, false]])
  })
})
