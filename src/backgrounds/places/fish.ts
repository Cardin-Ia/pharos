import { cos, dice, gold, ink, sin, type Put } from './draw'

export function fish(p: Put, x: number, y: number, w: number, c: string, t: number, koi = false) {
  const d = Math.sign(w), s = Math.abs(w)
  p('peak', c, x - w * .53, y, s * .52, s * (.28 + .06 * sin(t * 4)), d * 1.57)
  p('peak', c, x - w * .1, y - s * .19, s * .36, s * .3, -.55 * d)
  p('ball', c, x, y, s, s * .51)
  if (koi) {
    p('ball', '#f45338', x + w * .22, y - s * .06, s * .25, s * .32)
    p('ball', '#fb6942', x - w * .24, y, s * .23, s * .35)
  }
  p('ball', gold, x - w * .06, y + s * .09, s * .29, s * .14, -.48 * d)
  p('ball', ink, x + w * .32, y - s * .045, s * .083, s * .083)
}

export function shoal(p: Put, t: number, tank: boolean) {
  for (let i = 0; i < 12; i++) p('glow', '#52f3ff', dice(i) * 1800, 30, 50 + dice(i + 1) * 190, 1260, .38 + .04 * sin(t * .4 + i))
  for (let i = 0; i < 120; i++) p('ball', '#70c9cf', dice(i) * 1800, (dice(i + 37) * 900 + 900 - t * 7 % 900) % 900, 3, 3)
  for (let j = 0; j < 3; j++) {
    const d = j === 1 ? -1 : 1
    for (let i = 0; i < (tank ? 5 : 13); i++) {
      const x = (t * (33 + j * 9) + j * 481 + 425 + (i % 5) * 153 + dice(i + j) * 54) % 2200 - 300
      fish(p, d > 0 ? x : 1600 - x, 134 + j * 154 + Math.floor(i / 5) * 57 + dice(i + 78) * 65 + 25 * sin(t + i), (tank ? 88 : 38) * d * (.7 + dice(i)), ['#70d7ed', '#ff984a', '#fde585'][j], t + i, tank && j === 1)
    }
  }
  for (let i = 0; i < 47; i++) {
    const s = 5 + dice(i) * 18
    p('ring', '#91dadd', [278, 1210, 680][i % 3] + 36 * cos(t + i), 815 - (dice(i + 9) * 880 + t * (24 + s)) % 880, s, s)
  }
}
