// @vitest-environment happy-dom
import 'fake-indexeddb/auto'
import { expect, it, vi } from 'vitest'
import { details, visitor, type Put } from '../src/backgrounds/places/draw'
import { pennant, swell } from '../src/backgrounds/coast'

it('keeps a portrait in proportion with its feet on the same ledge on phones and wide screens', () => {
  for (const aspect of [390 / 844, 16 / 9]) {
    const put = vi.fn<Put>()
    const portrait = { naturalWidth: 168, naturalHeight: 240 } as HTMLImageElement
    visitor(details(put, aspect, portrait)(640), 760, 640, 126, 0)
    const [kind, , , y, w, h, , , scale = 1] = put.mock.calls[0]
    expect(kind).toBe('buddy')
    expect(y + h * scale / 2).toBeCloseTo(640)
    const horizontal = Math.min(1, aspect * 900 / 760)
    expect(w * horizontal / (h * scale)).toBeCloseTo(.7)
  }
})

it('keeps the scenery when visits are off or a portrait is still loading', () => {
  const put = vi.fn<Put>()
  const draw = details(put, 1, null)(640)
  visitor(draw, 760, 640, 126, 0)
  draw('box', '#ffffff', 760, 650, 120, 20)
  expect(put.mock.calls.map(([shape]) => shape)).toEqual(['box'])
})

it('lifts the flag and increases the swell in a stronger wind', () => {
  expect(pennant(0, 1)).toBeLessThan(pennant(0, 0))
  expect(Math.abs(swell(0, 1))).toBeGreaterThan(Math.abs(swell(0, 0)))
})
