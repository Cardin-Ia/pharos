import { describe, expect, it } from 'vitest'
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
