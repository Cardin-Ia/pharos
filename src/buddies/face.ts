/** The part of a sprite that is drawn live: eyes that follow the pointer, blinks, and the mouth. All in whole cells. */
export interface Face {
  /** Left and right eye: middle, and how wide it looks from here. Zero when it is out of sight. */
  eyes: ([x: number, y: number, w: number] | 0)[]
  mouth: [x: number, y: number] | 0
}
export interface Feeling { look: { x: number; y: number }; eyes: number; joy: number; nap: number; said: number; /** Worried is above 0, cross is below. */ brow?: number }
type Stamp = string[]

const INK = '#12181a'
const WIDE: Stamp = ['.kk.', 'kwkk', 'kwkk', 'kkkk', 'kkkd', '.kd.']
const SLIM: Stamp = ['.k.', 'wkk', 'wkk', 'kkk', 'kkd', '.k.']
const THIN: Stamp = ['k', 'w', 'k', 'k', 'k']
const GLAD: Stamp = ['.kk.', 'k..k', 'k..k']
const GLAD_SLIM: Stamp = ['.k.', 'k.k']
const REST: Stamp = ['k..k', '.kk.']
const REST_SLIM: Stamp = ['k.k', '.k.']
const BLINK: Stamp = ['kkkk']
const BALL: Stamp = ['.kk.', 'kwkk', 'kkkk', '.kk.']
/** Eyes that can hardly stay open. */
const HALF: Stamp = ['kkkk', 'kwkk', 'kkkd']
const HALF_SLIM: Stamp = ['kkk', 'wkk', 'kkd']
const FROWN: Stamp = ['.kkk.', 'k...k']
const SMILE: Stamp = ['k...k', '.kkk.']
const SMALL: Stamp = ['k.k', '.k.']
const OPEN: Stamp = ['kkkkk', 'krrrk', '.krk.']
const SHOUT: Stamp = ['.kkk.', 'krrrk', 'kRRRk', '.kkk.']
const COLOR: Record<string, string> = { k: INK, w: '#ffffff', d: '#3d5a66', r: '#7d2230', R: '#f07a72' }

function stamp(ctx: CanvasRenderingContext2D, s: Stamp, x: number, y: number, more?: Record<string, string>) {
  const left = Math.round(x - s[0]!.length / 2), top = Math.round(y - s.length / 2)
  s.forEach((row, j) => [...row].forEach((c, i) => { if (c !== '.') { ctx.fillStyle = more?.[c] ?? COLOR[c]!; ctx.fillRect(left + i, top + j, 1, 1) } }))
}

/** `lid` is the skin colour of a buddy whose eyes stand on stalks. Those stay white balls and only the pupil moves. */
export function drawFace(ctx: CanvasRenderingContext2D, f: Face, feel: Feeling, lid?: string) {
  const shut = feel.eyes < 0.45, half = !shut && feel.eyes < 0.75
  const brow = feel.brow ?? 0
  for (const [i, e] of f.eyes.entries()) {
    if (!e) continue
    const [x, y, w] = e
    if (Math.abs(brow) > 0.4 && w > 1.6) {
      // Two cells and two cells, one step apart: enough to read as a brow, and clear of the eye. The outer end hangs when it worries.
      const top = Math.round(y - 6), at = Math.round(x)
      ctx.fillStyle = INK
      const left = (i === 0) === brow > 0 ? 1 : 0
      ctx.fillRect(at - 2, top + left, 2, 1); ctx.fillRect(at, top + 1 - left, 2, 1)
    }
    const slim = w < 3.4
    const asleep = feel.nap > 0.5, glad = feel.joy > 0.4 && shut
    if (lid) {
      if (shut) {
        ctx.fillStyle = lid
        const r = Math.max(2, Math.round(w / 2))
        for (let j = -r; j <= r; j++) for (let i = -r; i < r; i++) if ((i + 0.5) ** 2 + j * j <= r * r) ctx.fillRect(Math.round(x) + i, Math.round(y) + j, 1, 1)
        stamp(ctx, glad ? GLAD : asleep ? REST : BLINK, x, y)
      } else if (half) { ctx.fillStyle = lid; const r = Math.max(2, Math.round(w / 2)); for (let j = -r; j < 0; j++) for (let i = -r; i < r; i++) if ((i + 0.5) ** 2 + j * j <= r * r) ctx.fillRect(Math.round(x) + i, Math.round(y) + j, 1, 1); stamp(ctx, ['kkkk', 'kkkk'], x, y + 1) } else stamp(ctx, BALL, x + feel.look.x * 1.4, y + 0.4 - feel.look.y * 1.3)
      continue
    }
    if (w < 1.3) { if (!shut) stamp(ctx, THIN, x, y); continue }
    if (glad) stamp(ctx, slim ? GLAD_SLIM : GLAD, x, y)
    else if (asleep) stamp(ctx, slim ? REST_SLIM : REST, x, y + 1)
    else if (shut) stamp(ctx, BLINK, x, y + 1)
    else if (half) stamp(ctx, slim ? HALF_SLIM : HALF, x, y + 1)
    else stamp(ctx, slim ? SLIM : WIDE, x + feel.look.x * 1.1, y - feel.look.y)
  }
  if (!f.mouth) return
  const [x, y] = f.mouth
  if (feel.said > 0.62) stamp(ctx, SHOUT, x, y + 1)
  else if (feel.said > 0.2) stamp(ctx, OPEN, x, y + 1)
  else stamp(ctx, Math.abs(brow) > 0.4 ? FROWN : feel.nap > 0.5 ? SMALL : SMILE, x, y)
}
