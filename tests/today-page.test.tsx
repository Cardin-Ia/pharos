// @vitest-environment happy-dom
import 'fake-indexeddb/auto'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { expect, it, vi } from 'vitest'
import { plusDays } from '../src/core/numbers'
import { useBulk } from '../src/store/data'
import Today from '../src/today/Today'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

it('loads the days somebody looks at far ahead, and calls none empty before', async () => {
  const far = plusDays(Date.now(), 7 * 26), stamp = (t: number) => { const d = new Date(t); return `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}` }
  useBulk.setState({ icsFile: { name: 'mine.ics', text: `BEGIN:VCALENDAR\nVERSION:2.0\nBEGIN:VEVENT\nUID:x\nSUMMARY:Defence\nDTSTART:${stamp(far)}T100000\nDTEND:${stamp(far)}T110000\nEND:VEVENT\nEND:VCALENDAR` } as never })
  const box = document.body, root = createRoot(box.appendChild(document.createElement('div')))
  await act(async () => root.render(<Today />))
  await vi.waitFor(() => expect(box.textContent).toContain('Nothing is planned today'))
  const next = [...box.querySelectorAll('button')].find((b) => b.getAttribute('aria-label') === 'The week after')!
  const said: string[] = []
  for (let i = 0; i < 26; i++) { act(() => next.click()); said.push(box.querySelector('.td-ahead')!.textContent!) }
  // Faster than it can load, and that is what it says.
  expect(said.at(-1)).toMatch(/Looking in your calendar/)
  await vi.waitFor(() => expect(box.textContent).toContain('Defence')); expect(box.textContent).not.toContain('not loaded for this day')
  await act(async () => root.unmount())
})
