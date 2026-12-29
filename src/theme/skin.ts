import { mix, toHex, toLab, type Lab } from './mix'
import { ratio } from './contrast'

/** Ready colors for a widget. Each is a pair: the card, and what it fades into. */
export const SWATCHES = [
  { id: 'strawberry', name: 'Strawberry milk', from: '#ffd3dd', to: '#fff0ec' },
  { id: 'matcha', name: 'Matcha', from: '#d3e6bb', to: '#f0f6dd' },
  { id: 'sky', name: 'Clear sky', from: '#c7e2fb', to: '#eef7ff' },
  { id: 'butter', name: 'Butter', from: '#ffeca6', to: '#fff8de' },
  { id: 'lilac', name: 'Lilac', from: '#dcd1f8', to: '#f5effe' },
  { id: 'peach', name: 'Peach', from: '#ffd3b8', to: '#fff0e0' },
  { id: 'mint', name: 'Mint', from: '#bfeada', to: '#ebfaf3' },
  { id: 'cream', name: 'Cream', from: '#f6ecd9', to: '#fffaf1' },
  { id: 'cocoa', name: 'Cocoa', from: '#54362f', to: '#6f4a40' },
  { id: 'ink', name: 'Ink', from: '#23283a', to: '#3a4262' },
] as const
/** The soft ones, dealt out by the pastel look to widgets that have no color of their own. */
const SOFT = SWATCHES.slice(0, 7)
export const dealt = (place: number) => SOFT[(place * 3) % SOFT.length]!

const worst = (c: string, on: string[]) => Math.min(...on.map((b) => ratio(c, b)))
/** Moves a color towards black or white until it can be read on all of these. */
function readable(c: string, on: string[], least: number, dark: boolean) {
  const [L, a, b] = toLab(c)
  for (let i = 0; i <= 40; i++) {
    const l = dark ? L * (1 - i / 40) : L + (1 - L) * (i / 40)
    const calm = 1 - (i / 40) ** 2
    const x = toHex([l, a * calm, b * calm] as Lab)
    if (worst(x, on) >= least) return x
  }
  return dark ? '#000000' : '#ffffff'
}

export interface Skin { from: string; to: string; ink: string; dim: string; line: string; accent: string; accentInk: string; support: string; dark: boolean }
/** Everything a card needs so that whatever color it gets, what is on it can be read. `accent` is the person's own choice. */
export function skin(from: string, fade: string, accent = ''): Skin {
  let to = fade || from
  const dark = (to2: string) => worst('#ffffff', [from, to2]) > worst('#000000', [from, to2])
  // From black to white there is no ink that reads on both ends, so the far end comes closer.
  for (let i = 0; i < 20 && Math.max(worst('#ffffff', [from, to]), worst('#000000', [from, to])) < 5; i++) to = mix(to, from, 0.2)
  const night = dark(to)
  const on = [from, to]
  const [, a, b] = toLab(from)
  const c = Math.hypot(a, b)
  const hue = (l: number, chroma: number): string => (c < 0.012 ? toHex([l, 0, 0]) : toHex([l, (a / c) * chroma, (b / c) * chroma]))
  const ink = readable(night ? hue(0.96, 0.015) : hue(0.27, 0.045), on, 7, !night)
  const main = readable(accent || (night ? hue(0.84, 0.1) : hue(0.48, 0.12)), on, 4.5, !night)
  return {
    from, to, ink, dark: night,
    dim: readable(night ? hue(0.8, 0.03) : hue(0.46, 0.05), on, 4.5, !night),
    line: mix(from, ink, 0.2),
    accent: main, accentInk: ratio('#ffffff', main) >= ratio('#101010', main) ? '#ffffff' : '#101010',
    support: readable(night ? hue(0.76, 0.06) : hue(0.42, 0.08), on, 4.5, !night),
  }
}
/** Over a photo: white on a dark veil, whatever the photo is. The veil alone keeps white readable on a white photo. */
export const VEIL = 0.6
export const overPhoto = (accent = ''): Skin => ({ ...skin('#3a3438', '', accent), from: '#2b2629', to: '#2b2629', ink: '#ffffff', dim: '#ece6e8', line: '#8d8488', dark: true })

export const WEARS: Record<string, { name: string; display?: string; body?: string; weight?: number }> = {
  auto: { name: 'As the theme' },
  round: { name: 'Rounded', display: 'Fredoka', body: 'Nunito', weight: 600 },
  serif: { name: 'Storybook', display: 'Young Serif', weight: 400 },
  hand: { name: 'Handwritten', display: 'Shantell Sans', body: 'Shantell Sans', weight: 600 },
  type: { name: 'Typewriter', display: 'Martian Mono', body: 'Martian Mono', weight: 600 },
  tall: { name: 'Tall', display: 'Barlow Condensed', body: 'Barlow', weight: 600 },
  wide: { name: 'Wide', display: 'Unbounded', weight: 600 },
  pixel: { name: 'Pixels', display: 'Pixelify Sans', weight: 600 },
}
export const CORNERS: Record<string, { name: string; r?: number }> = { auto: { name: 'As the theme' }, sharp: { name: 'Sharp', r: 3 }, soft: { name: 'Soft', r: 18 }, round: { name: 'Round', r: 36 } }
