export type BackgroundId = 'lighthouse' | 'bedroom' | 'reef' | 'station' | 'city' | 'garden' | 'cabin' | 'islands' | 'aquarium' | 'harbor' | 'lens' | 'aurora' | 'contours' | 'radar' | 'flags' | 'godrays' | 'mesh' | 'gradient' | 'image' | 'video' | 'none'

/** How cards, buttons and headings are built, apart from their colors. */
export const LOOKS = { lamp: 'Lamp lit', stone: 'Cut stone', flag: 'Flag blocks', tube: 'Screen tube', glass: 'Thick glass', chart: 'Chart paper', mist: 'Soft mist', puff: 'Blown up', pastel: 'Pastel widgets', pixel: 'Pixel blocks', ticket: 'Paper ticket' } as const
export type LookId = keyof typeof LOOKS

export interface Theme {
  id: string
  name: string
  blurb: string
  dark: boolean
  colors: {
    bg: string
    bg2: string
    surface: string
    ink: string
    dim: string
    line: string
    accent: string
    accentInk: string
    support: string
  }
  /** How solid the cards are, 0 to 1. */
  opacity: number
  fonts: { display: string; body: string; displayWeight: number; stretch: string; upper: boolean }
  blur: number
  glow: number
  radius: number
  border: number
  density: number
  motion: number
  background: BackgroundId
  look: LookId
  custom?: boolean
}

export const FONTS: Record<string, string> = {
  'Mona Sans': "'Mona Sans Variable', system-ui, sans-serif",
  Marcellus: "'Marcellus', Georgia, serif",
  Figtree: "'Figtree Variable', system-ui, sans-serif",
  Archivo: "'Archivo Variable', system-ui, sans-serif",
  'Martian Mono': "'Martian Mono Variable', ui-monospace, monospace",
  Unbounded: "'Unbounded Variable', system-ui, sans-serif",
  Outfit: "'Outfit Variable', system-ui, sans-serif",
  'Barlow Condensed': "'Barlow Condensed', system-ui, sans-serif",
  Barlow: "'Barlow', system-ui, sans-serif",
  'Hanken Grotesk': "'Hanken Grotesk Variable', system-ui, sans-serif",
  Fredoka: "'Fredoka Variable', system-ui, sans-serif",
  Nunito: "'Nunito Variable', system-ui, sans-serif",
  'Young Serif': "'Young Serif', Georgia, serif",
  'Shantell Sans': "'Shantell Sans Variable', 'Comic Sans MS', cursive",
  'Pixelify Sans': "'Pixelify Sans Variable', ui-monospace, monospace",
}

const f = (display: string, body: string, displayWeight = 650, stretch = '100%', upper = false) => ({ display, body, displayWeight, stretch, upper })

export const THEMES: Theme[] = [
  {
    id: 'night-watch', name: 'Night Watch', blurb: 'Dark sea, warm lamp', dark: true,
    colors: { bg: '#04171c', bg2: '#0b3a40', surface: '#0a2529', ink: '#eaf4ee', dim: '#9dbcb8', line: '#2a5355', accent: '#ffcb70', accentInk: '#2a1a00', support: '#6fd3c7' },
    opacity: 0.74, fonts: f('Mona Sans', 'Mona Sans', 680, '118%'), blur: 14, glow: 0.7, radius: 22, border: 1, density: 1, motion: 1, background: 'lighthouse', look: 'lamp',
  },
  {
    id: 'alexandria', name: 'Alexandria', blurb: 'Limestone and bright water', dark: false,
    colors: { bg: '#7cc4dc', bg2: '#f3f1ea', surface: '#ffffff', ink: '#12313f', dim: '#4a6876', line: '#c9dbe0', accent: '#0f5fc2', accentInk: '#ffffff', support: '#d9662b' },
    opacity: 0.86, fonts: f('Marcellus', 'Figtree', 400), blur: 10, glow: 0.2, radius: 6, border: 1, density: 1.05, motion: 0.9, background: 'lighthouse', look: 'stone',
  },
  {
    id: 'signal-flags', name: 'Signal Flags', blurb: 'Loud, flat and square', dark: false,
    colors: { bg: '#ffd400', bg2: '#e4002b', surface: '#ffffff', ink: '#0a0a0a', dim: '#3d3d3d', line: '#0a0a0a', accent: '#0047bb', accentInk: '#ffffff', support: '#e4002b' },
    opacity: 1, fonts: f('Archivo', 'Archivo', 850, '122%', true), blur: 0, glow: 0, radius: 0, border: 3, density: 1, motion: 1.1, background: 'flags', look: 'flag',
  },
  {
    id: 'radar', name: 'Radar Room', blurb: 'One green tube, all mono', dark: true,
    colors: { bg: '#010a05', bg2: '#04170c', surface: '#031008', ink: '#9dffb8', dim: '#5fbf7c', line: '#17512b', accent: '#5dff8f', accentInk: '#00200b', support: '#d6ff5d' },
    opacity: 0.88, fonts: f('Martian Mono', 'Martian Mono', 500, '100%'), blur: 0, glow: 1, radius: 3, border: 1, density: 0.88, motion: 0.8, background: 'radar', look: 'tube',
  },
  {
    id: 'aurora', name: 'Aurora', blurb: 'Glass under polar light', dark: true,
    colors: { bg: '#0b0a24', bg2: '#19406b', surface: '#17163a', ink: '#f3f1ff', dim: '#b3afd9', line: '#4a478a', accent: '#7ef5cf', accentInk: '#03281c', support: '#ff8fd2' },
    opacity: 0.42, fonts: f('Unbounded', 'Outfit', 500), blur: 26, glow: 0.9, radius: 30, border: 1, density: 1.1, motion: 1, background: 'aurora', look: 'glass',
  },
  {
    id: 'sea-chart', name: 'Sea Chart', blurb: 'Survey paper, magenta ink', dark: false,
    colors: { bg: '#cfe6ef', bg2: '#f4e6b4', surface: '#fbfaf3', ink: '#1c2a33', dim: '#516470', line: '#93adb9', accent: '#a81f74', accentInk: '#ffffff', support: '#1f6f8f' },
    opacity: 0.95, fonts: f('Barlow Condensed', 'Barlow', 600, '100%'), blur: 0, glow: 0, radius: 2, border: 1, density: 0.92, motion: 0.7, background: 'contours', look: 'chart',
  },
  {
    id: 'fog', name: 'Fog', blurb: 'Quiet, soft, almost nothing', dark: false,
    colors: { bg: '#dfe3e4', bg2: '#f4f5f5', surface: '#f3f5f5', ink: '#23292b', dim: '#5b6568', line: '#d3d9da', accent: '#23292b', accentInk: '#ffffff', support: '#8a5a44' },
    opacity: 0.8, fonts: f('Hanken Grotesk', 'Hanken Grotesk', 450), blur: 18, glow: 0, radius: 26, border: 0, density: 1.15, motion: 0.5, background: 'gradient', look: 'mist',
  },
  {
    id: 'regatta', name: 'Regatta', blurb: 'Round, bright, a bit silly', dark: false,
    colors: { bg: '#ff8f8a', bg2: '#42c6d6', surface: '#fffaf5', ink: '#3a1740', dim: '#74527a', line: '#f3d3dc', accent: '#c4266b', accentInk: '#ffffff', support: '#0e8b9b' },
    opacity: 0.94, fonts: f('Fredoka', 'Nunito', 600), blur: 0, glow: 0.15, radius: 34, border: 2, density: 1.08, motion: 1.3, background: 'mesh', look: 'puff',
  },
  {
    id: 'aesthetic', name: 'Aesthetic', blurb: 'Pastel widgets, each one yours to dress', dark: false,
    colors: { bg: '#ffe1e6', bg2: '#dfe9fb', surface: '#fffaf8', ink: '#3d2f3a', dim: '#6d5a68', line: '#ecd9de', accent: '#a83e62', accentInk: '#ffffff', support: '#3c6c8c' },
    opacity: 1, fonts: f('Young Serif', 'Nunito', 400), blur: 0, glow: 0, radius: 30, border: 0, density: 1.08, motion: 1, background: 'mesh', look: 'pastel',
  },
  {
    id: 'arcade', name: 'Harbor Arcade', blurb: 'Chunky pixels at sunset', dark: true,
    colors: { bg: '#2a0f22', bg2: '#a63a3f', surface: '#1c0b18', ink: '#fff1d6', dim: '#dcb9a4', line: '#ff7b54', accent: '#ffd23f', accentInk: '#2a0f22', support: '#5ce0c2' },
    opacity: 0.96, fonts: f('Pixelify Sans', 'Archivo', 600), blur: 0, glow: 0, radius: 0, border: 0, density: 1, motion: 0.8, background: 'lighthouse', look: 'pixel',
  },
  {
    id: 'ferry-ticket', name: 'Ferry Ticket', blurb: 'Punched paper and red stamps', dark: false,
    colors: { bg: '#bfa26d', bg2: '#e4d2a8', surface: '#fbf2dc', ink: '#1c2947', dim: '#525a72', line: '#c9b486', accent: '#b02a1c', accentInk: '#ffffff', support: '#235a86' },
    opacity: 1, fonts: f('Barlow Condensed', 'Barlow', 600, '100%', true), blur: 0, glow: 0, radius: 7, border: 0, density: 1, motion: 0.7, background: 'contours', look: 'ticket',
  },
  {
    id: 'midnight', name: 'Midnight OLED', blurb: 'True black, one thin line of light', dark: true,
    colors: { bg: '#000000', bg2: '#0b0d16', surface: '#040507', ink: '#f3f5fa', dim: '#98a1b3', line: '#262b38', accent: '#a9bcff', accentInk: '#0a1030', support: '#ffb38a' },
    opacity: 1, fonts: f('Hanken Grotesk', 'Hanken Grotesk', 300), blur: 0, glow: 0.35, radius: 20, border: 1, density: 1.05, motion: 0.8, background: 'none', look: 'lamp',
  },
  {
    id: 'coastal-glass', name: 'Coastal Glass', blurb: 'Shallow water, sun and sea glass', dark: false,
    colors: { bg: '#8fdbe2', bg2: '#fff0d3', surface: '#ffffff', ink: '#0b323d', dim: '#40616c', line: '#b9dde0', accent: '#0a6a78', accentInk: '#ffffff', support: '#c2562f' },
    opacity: 0.66, fonts: f('Outfit', 'Outfit', 480), blur: 24, glow: 0.4, radius: 28, border: 1, density: 1.08, motion: 1, background: 'mesh', look: 'glass',
  },
  {
    id: 'cozy-cabin', name: 'Cozy Cabin', blurb: 'Pine boards and a low fire', dark: true,
    colors: { bg: '#1c0f09', bg2: '#6b3518', surface: '#2b1a11', ink: '#fdf0dd', dim: '#d0b598', line: '#644430', accent: '#ffb163', accentInk: '#2d1500', support: '#b4cc8f' },
    opacity: 0.93, fonts: f('Young Serif', 'Nunito', 400), blur: 6, glow: 0.8, radius: 14, border: 1, density: 1.06, motion: 0.8, background: 'godrays', look: 'lamp',
  },
  {
    id: 'cyber-harbor', name: 'Cyber Harbor', blurb: 'Neon cranes over black water', dark: true,
    colors: { bg: '#0a0519', bg2: '#4a0f63', surface: '#130a29', ink: '#f6edff', dim: '#b9a6e2', line: '#6a35b0', accent: '#21f1df', accentInk: '#00231f', support: '#ff5bb0' },
    opacity: 0.86, fonts: f('Archivo', 'Barlow', 800, '125%', true), blur: 8, glow: 1, radius: 4, border: 1, density: 0.96, motion: 1.15, background: 'aurora', look: 'lamp',
  },
  {
    id: 'japanese-rain', name: 'Japanese Rain', blurb: 'Wet slate, moss and a red seal', dark: true,
    colors: { bg: '#18242b', bg2: '#5a6f73', surface: '#17222a', ink: '#f0f3ec', dim: '#a9babb', line: '#3c505a', accent: '#ff8672', accentInk: '#2f0800', support: '#a5cfae' },
    opacity: 0.8, fonts: f('Marcellus', 'Hanken Grotesk', 400), blur: 14, glow: 0.2, radius: 3, border: 0, density: 1.14, motion: 0.6, background: 'contours', look: 'lamp',
  },
  {
    id: 'retro-terminal', name: 'Retro Terminal', blurb: 'Amber letters on warm glass', dark: true,
    colors: { bg: '#0e0700', bg2: '#2f1a00', surface: '#150c02', ink: '#ffd596', dim: '#cc9c57', line: '#66410d', accent: '#ffb22e', accentInk: '#251500', support: '#ff8b4a' },
    opacity: 1, fonts: f('Martian Mono', 'Martian Mono', 600, '100%', true), blur: 0, glow: 0.8, radius: 0, border: 1, density: 0.86, motion: 0.6, background: 'gradient', look: 'tube',
  },
  {
    id: 'paper-studio', name: 'Paper Studio', blurb: 'Cream sheets, ink and one red pencil', dark: false,
    colors: { bg: '#e6dece', bg2: '#f6f1e6', surface: '#fffdf8', ink: '#24211c', dim: '#625b4f', line: '#dcd2bf', accent: '#b13c26', accentInk: '#ffffff', support: '#2b625c' },
    opacity: 1, fonts: f('Young Serif', 'Figtree', 400), blur: 0, glow: 0, radius: 5, border: 0, density: 1.1, motion: 0.7, background: 'gradient', look: 'mist',
  },
  {
    id: 'deep-space', name: 'Deep Space', blurb: 'Violet dust and very far stars', dark: true,
    colors: { bg: '#05060f', bg2: '#32206b', surface: '#0d1024', ink: '#eff1ff', dim: '#a9b1d6', line: '#3a4280', accent: '#bda4ff', accentInk: '#180b38', support: '#74dfff' },
    opacity: 0.6, fonts: f('Outfit', 'Figtree', 300), blur: 22, glow: 0.8, radius: 24, border: 1, density: 1.06, motion: 0.8, background: 'mesh', look: 'glass',
  },
]

export const DEFAULT_THEME = 'night-watch'
export const findTheme = (id: string, custom: Theme[]): Theme => custom.find((t) => t.id === id) ?? THEMES.find((t) => t.id === id) ?? THEMES[0]!

const hex = (v: unknown): v is string => typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v)
const clamp = (v: unknown, lo: number, hi: number, d: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d)

/** Rebuilds a theme from an imported file. Anything odd falls back to the default theme's value. */
export function cleanTheme(x: unknown): Theme | null {
  if (!x || typeof x !== 'object') return null
  const t = x as any
  const base = THEMES[0]!
  if (typeof t.id !== 'string' || typeof t.name !== 'string') return null
  const colors = { ...base.colors }
  for (const k of Object.keys(colors) as (keyof Theme['colors'])[]) if (hex(t.colors?.[k])) colors[k] = t.colors[k]
  return {
    id: t.id.slice(0, 60), name: t.name.slice(0, 40), blurb: typeof t.blurb === 'string' ? t.blurb.slice(0, 60) : 'Custom', dark: t.dark === true, colors,
    opacity: clamp(t.opacity, 0.1, 1, 0.8),
    fonts: {
      display: t.fonts?.display in FONTS ? t.fonts.display : base.fonts.display,
      body: t.fonts?.body in FONTS ? t.fonts.body : base.fonts.body,
      displayWeight: clamp(t.fonts?.displayWeight, 300, 900, 650),
      stretch: /^\d{2,3}%$/.test(t.fonts?.stretch) ? t.fonts.stretch : '100%',
      upper: t.fonts?.upper === true,
    },
    blur: clamp(t.blur, 0, 40, 10), glow: clamp(t.glow, 0, 1, 0.4), radius: clamp(t.radius, 0, 40, 16), border: clamp(t.border, 0, 4, 1),
    density: clamp(t.density, 0.8, 1.3, 1), motion: clamp(t.motion, 0, 1.5, 1),
    background: ['lighthouse', 'bedroom', 'reef', 'station', 'city', 'garden', 'cabin', 'islands', 'aquarium', 'harbor', 'lens', 'aurora', 'contours', 'radar', 'flags', 'godrays', 'mesh', 'gradient', 'image', 'video', 'none'].includes(t.background) ? t.background : 'gradient',
    look: Object.hasOwn(LOOKS, t.look) ? t.look : 'lamp',
    custom: true,
  }
}

/** Chart colors, checked for color blind separation on light and dark surfaces. Order is fixed. */
export const VIZ = {
  light: ['#257de0', '#f47230', '#00b894', '#f2a600', '#ee7fac', '#008a17'],
  dark: ['#338ced', '#e76624', '#00a888', '#d28e05', '#e24d8b', '#0aac23'],
}

export function applyTheme(t: Theme, opts: { calm: boolean; lowPower: boolean; depth?: '3d' | '2d' }, root = document.documentElement) {
  const s = root.style
  const set = (k: string, v: string | number) => s.setProperty(`--${k}`, String(v))
  for (const [k, v] of Object.entries(t.colors)) set(k.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`), v)
  // Mona Sans swaps in slashed zeros when asked for even figures, so its own are used as they are.
  set('nums', t.fonts.display === 'Mona Sans' || t.fonts.body === 'Mona Sans' ? 'lining-nums' : 'lining-nums tabular-nums')
  // In 2D cards are flat paper: nearly solid, and nothing behind them is blurred.
  const flat = opts.lowPower || opts.depth === '2d'
  const solid = flat ? Math.max(t.opacity, 0.94) : t.opacity
  set('card', `color-mix(in oklab, ${t.colors.surface} ${Math.round(solid * 100)}%, transparent)`)
  set('blur', flat ? '0px' : `${t.blur}px`)
  set('glow', t.glow)
  set('radius', `${t.radius}px`)
  set('border', `${t.border}px`)
  set('density', t.density)
  set('motion', opts.calm ? 0 : t.motion)
  set('font-display', FONTS[t.fonts.display]!)
  set('font-body', FONTS[t.fonts.body]!)
  set('display-weight', t.fonts.displayWeight)
  set('display-stretch', t.fonts.stretch)
  set('display-case', t.fonts.upper ? 'uppercase' : 'none')
  VIZ[t.dark ? 'dark' : 'light'].forEach((c, i) => set(`viz-${i + 1}`, c))
  s.colorScheme = t.dark ? 'dark' : 'light'
  root.dataset.theme = t.id
  root.dataset.look = t.look
  root.dataset.tone = t.dark ? 'dark' : 'light'
  root.dataset.depth = opts.depth ?? '3d'
  root.dataset.calm = opts.calm ? 'true' : 'false'
}
