import { useWorld } from '../../world/now'
import { pace } from '../pace'

export type Ctx = CanvasRenderingContext2D
/** How big one pixel-art cell is on this window, in CSS pixels. Always whole device pixels, so every cell is the same size. */
export function cellSize(height = innerHeight, dpr = devicePixelRatio || 1) {
  return Math.max(1, Math.round((height * dpr) / 290)) / dpr
}
/** The order in which cells switch over between two colours. Gives the fine weave at the edge of a band. */
export const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map((v) => (v + 0.5) / 16)
export const weave = (x: number, y: number) => BAYER[(y & 3) * 4 + (x & 3)]!
/** The same number between 0 and 1 for the same input, every time. */
export const dice = (n: number) => { const v = Math.sin(n * 127.1 + 311.7) * 43758.5453; return v - Math.floor(v) }

export function layer(w: number, h: number): Ctx {
  const c = document.createElement('canvas')
  c.width = w; c.height = h
  return c.getContext('2d')!
}

/** Draws a small canvas, blown up without smoothing. `paint` is for what rarely changes, `draw` for every picture. */
export function run(canvas: HTMLCanvasElement, still: boolean, scene: (w: number, h: number, cell: number) => (seconds: number, dt: number) => void): () => void {
  let draw = (_s: number, _dt: number) => {}
  let minute = -1
  let was = ''
  let sky = useWorld.getState().sky
  const fit = () => {
    const cell = cellSize()
    const w = Math.ceil(innerWidth / cell), h = Math.ceil(innerHeight / cell)
    const now = Math.floor(Date.now() / 60_000)
    const key = [w, h, cell].join()
    const air = useWorld.getState().sky
    if (key === was && now === minute && air === sky) return
    minute = now; sky = air
    if (key !== was) { canvas.width = w; canvas.height = h; canvas.style.width = `${w * cell}px`; canvas.style.height = `${h * cell}px` }
    was = key
    draw = scene(w, h, cell)
  }
  const once = () => { fit(); draw(30, 0) }
  once()
  addEventListener('resize', once)
  const off = still ? useWorld.subscribe(once) : () => {}
  const often = still ? setInterval(() => { if (!document.hidden) once() }, 60_000) : 0
  // Twelve pictures a second is the look of the thing, and it costs next to nothing.
  const stop = still ? () => {} : pace((s, dt) => { fit(); draw(30 + s, dt) }, undefined, () => 82, true)
  return () => { stop(); off(); clearInterval(often); removeEventListener('resize', once) }
}
