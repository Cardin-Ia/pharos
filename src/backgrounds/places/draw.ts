import { dice } from '../pixel/grid'
export { dice }
export const { sin, cos, PI } = Math
export type Shape = 'buddy' | 'box' | 'ball' | 'peak' | 'glow' | 'ring' | 'arc' | 'mist'
export type Put = (shape: Shape, color: string, x: number, y: number, w: number, h: number, angle?: number, depth?: number, scaleY?: number) => void
export type Paint = (p: Put, t: number, detail: (anchor: number) => Put) => void

/** A phone squeezes the landscape sideways. Keep faces and small objects
 * in proportion, with their feet on the same surface. */
export function details(put: Put, aspect: number, portrait: HTMLImageElement | null) {
  const scale = Math.min(1, aspect * 900 / 760)
  return (anchor: number): Put => (kind, color, x, y, w, h, angle, depth) => {
    if (kind === 'buddy') {
      if (!portrait) return
      const ratio = portrait.naturalWidth / portrait.naturalHeight
      const height = Math.min(h, w / ratio)
      y += (h - height) / 2
      h = height
      w = ratio * height
    }
    put(kind, color, x, anchor + (y - anchor) * scale, w, h, angle, depth, scale)
  }
}
export type Palette = [string, string, string]
export const gold = '#ffda91', ink = '#18203c'
/** Feet at y. Draw the near edge of a seat or window afterwards. */
export function visitor(p: Put, x: number, y: number, size: number, t: number) {
  const h = size * (1 + .018 * sin(t * 1.7))
  p('buddy', '#ffffff', x, y - h / 2, size, h)
}
export function lights(p: Put, x: number, y: number, w: number, h: number, c = gold) {
  p('box', c, x, y, w, h)
  p('glow', c, x, y, w * 6 + 32, h * 5 + 32)
}
export function pine(p: Put, x: number, y: number, h: number, c: string, snow = false) {
  p('box', '#382c41', x, y - h * .2, h * .07, h * .4)
  for (let i = 0; i < 3; i++) {
    const w = h * (.56 - i * .093), top = y - h * (.36 + i * .2)
    p('peak', c, x, top, w, h * .5)
    if (snow) p('peak', '#bfdbec', x, top - h * .065, w * .83, h * .39)
  }
}
export function sea(p: Put, t: number, y: number, c: string, gleam: string) {
  p('box', c, 800, y + 500, 3200, 1000)
  for (let i = 0; i < 150; i++) {
    p('ball', gleam, dice(i) * 1900 - 150 + sin(t + i) * 14, y + dice(i + 82) * (900 - y), 36 + 32 * sin(t + i), 2 + dice(i) * 3)
  }
}
export function moon(p: Put, x: number, y: number, d: number) {
  p('ball', '#fff1bf', x, y, d, d)
  p('glow', '#ffb47a', x, y, d * 5, d * 5)
}
