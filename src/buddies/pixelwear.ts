import type { BuddyId } from '../store/settings'
import type { Face } from './face'
import type { Wear } from '../crew/state'

/** All positions follow the eyes in the current sprite frame. */
export function dress(ctx: CanvasRenderingContext2D, face: Face, w: Partial<Wear>, id: BuddyId) {
  const eyes = face.eyes.filter((e) => !!e)
  if (!eyes.length) return
  const x = Math.round(eyes.reduce((a, e) => a + e[0], 0) / eyes.length)
  const y = Math.round(eyes.reduce((a, e) => a + e[1], 0) / eyes.length)
  const rect = (x: number, y: number, a: number, b: number, color: string) => {
    ctx.fillStyle = color
    ctx.fillRect(Math.round(x), Math.round(y), a, b)
  }
  const ink = '#182d46', white = '#fff9df', gold = '#ffc851', red = '#ea4f4b'
  const neck = Math.min(54, Math.max(y + 8, face.mouth ? face.mouth[1] + 4 : y + 8))
  if (w.backpack) {
    rect(x - 17, neck - 2, 7, 11, ink)
    rect(x - 16, neck, 5, 8, '#3b9881')
    rect(x - 16, neck + 3, 5, 1, white)
  }
  if (w.outfit && w.outfit !== 'none') {
    const color = { hoodie: '#5866cc', raincoat: gold, pajamas: '#ad8fe5', regatta: '#137a91' }[w.outfit]
    rect(x - 10, neck, 20, 7, ink)
    rect(x - 9, neck, 18, 6, color)
    if (w.outfit === 'pajamas' || w.outfit === 'regatta') for (let i = 1; i < 6; i += 3) rect(x - 9, neck + i, 18, 1, white)
    else for (const sign of [-1, 1]) rect(x + sign * 3, neck, 1, 4, white)
  }
  if (w.neck && w.neck !== 'none') {
    rect(x - 7, neck - 1, 14, 2, w.neck === 'scarf' ? red : ink)
    if (w.neck === 'bow') { rect(x - 5, neck - 2, 4, 4, red); rect(x + 1, neck - 2, 4, 4, red) }
    else if (w.neck === 'scarf') rect(x + 4, neck, 3, 6, red)
    else rect(x - 2, neck, 5, 4, w.neck === 'medal' ? gold : white)
  }
  if (w.glasses && w.glasses !== 'none') {
    const color = w.glasses === 'star' ? gold : ink
    if (eyes.length === 2) rect(x - 3, y, 6, 1, color)
    for (const [cx, cy] of eyes) {
      for (const d of [-1, 1]) { rect(cx - 3, cy + d * 4, 7, 1, color); rect(cx + d * 4, cy - 3, 1, 7, color) }
      if (w.glasses === 'sun') { rect(cx - 4, cy - 3, 9, 7, ink); rect(cx - 2, cy - 2, 2, 1, white) }
    }
  }
  if (w.hat && w.hat !== 'none') {
    const color = { captain: white, beanie: '#3f64b8', crown: gold, wizard: '#8059c7', party: '#e784c4', santa: red, flower: '#eb78a8', helmet: gold, hood: '#59865a' }[w.hat]
    const brim = Math.max(10, y - (id === 'pinch' ? 28 : id === 'bob' ? 27 : id === 'wick' ? 21 : 14))
    rect(x - 10, brim, 21, 2, ink)
    for (let i = 0; i < 7; i++) {
      const h = ['wizard', 'party', 'santa'].includes(w.hat) ? 7 - i : 8 - Math.floor(i / 3)
      rect(x - h, brim - i - 1, h * 2 + 1, 1, color)
    }
    if (w.hat === 'crown') for (const d of [-6, 0, 6]) rect(x + d - 1, brim - 10, 3, 5, color)
    else if (w.hat === 'captain') rect(x - 2, brim - 5, 5, 4, gold)
    else rect(x - 1, brim - 10, 3, 3, white)
  }
}
