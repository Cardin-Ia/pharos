import { describe, expect, it } from 'vitest'
import { skin, SWATCHES, VEIL } from '../src/theme/skin'
import { cleanTheme, THEMES } from '../src/theme/themes'

const lum = (h: string) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!
}
const contrast = (a: string, b: string) => {
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p)
  return (x! + 0.05) / (y! + 0.05)
}

describe('themes', () => {
  it.each(THEMES.map((t) => [t.name, t] as const))('%s is readable', (_n, t) => {
    expect(contrast(t.colors.ink, t.colors.surface)).toBeGreaterThanOrEqual(7)
    expect(contrast(t.colors.dim, t.colors.surface)).toBeGreaterThanOrEqual(4.5)
    expect(contrast(t.colors.accentInk, t.colors.accent)).toBeGreaterThanOrEqual(4.5)
    expect(contrast(t.colors.accent, t.colors.surface)).toBeGreaterThanOrEqual(4.5)
  })
  it('repairs a bad import', () => {
    const t = cleanTheme({ id: 'x', name: 'X', colors: { bg: 'url(x)' }, blur: 900, fonts: { display: 'Comic' } })!
    expect(t.colors.bg).toBe(THEMES[0]!.colors.bg)
    expect(t.blur).toBe(40)
    expect(t.fonts.display).toBe('Mona Sans')
    expect(cleanTheme({ name: 1 })).toBeNull()
  })
})

describe('a widget with a color of its own', () => {
  const bad = (from: string, to = '', accent = '', least = 4.5) => {
    const s = skin(from, to, accent)
    return [s.from, s.to].flatMap((b) => [[s.ink, least], [s.dim, 4.5], [s.accent, 4.5], [s.support, 4.5]].filter(([c, n]) => contrast(c as string, b) < (n as number) - 0.02).map(([c, n]) => `${c} on ${b} is under ${n}`)).concat(contrast(s.accentInk, s.accent) < 4.5 ? ['text on the main color'] : [])
  }
  it.each(SWATCHES.map((s) => [s.name, s] as const))('%s is readable', (_n, s) => expect(bad(s.from, s.to, '', 7)).toEqual([]))
  it('any color can be read, also ones that fade from light to dark', () => {
    const some = ['#000000', '#ffffff', '#808080', '#ff0000', '#00ff00', '#0000ff', '#777700', '#ff00ff', '#00aacc', '#c0a080']
    expect(some.flatMap((a) => ['', ...some].flatMap((b) => bad(a, b, '#ffff00')))).toEqual([])
  })
  it('white is readable on a white photo under the veil', () => {
    const grey = Math.round(255 * (1 - VEIL)).toString(16).padStart(2, '0')
    expect(contrast('#ffffff', `#${grey.repeat(3)}`)).toBeGreaterThan(5)
  })
})
