// @vitest-environment happy-dom
import { expect, it } from 'vitest'
import { validCapture } from '../src/platform/extension'

const base = { type: 'pharos.capture.v1', id: crypto.randomUUID() }
const page = { ...base, kind: 'task', text: 'Read', url: 'https://example.org/' }

it('accepts only bounded literal captures', () => {
  for (const kind of ['task', 'note', 'link']) expect(validCapture({ ...page, kind })).toBe(true)
  for (const bad of [null, [], {}, { ...page, type: 'other' }, { ...page, id: 7 }, { ...page, kind: 'run' },
    { ...page, command: 'open' }, { ...page, text: ' ' }, { ...page, text: 'x'.repeat(16001) }]) {
    expect(validCapture(bad)).toBe(false)
  }
  for (const url of ['javascript:alert(1)', 'file:///x', 'https://user:pass@example.org', '//example.org', 'https://', 1]) {
    expect(validCapture({ ...page, url })).toBe(false)
  }
})
it('checks focus bounds and exact shape', () => {
  const timer = { ...base, kind: 'focus', minutes: 25 }
  expect(validCapture(timer)).toBe(true)
  expect(validCapture({ ...timer, text: 'evil' })).toBe(false)
  for (const minutes of ['25', NaN, Infinity, -1, 0, 1.5, 1441]) expect(validCapture({ ...timer, minutes })).toBe(false)
})
