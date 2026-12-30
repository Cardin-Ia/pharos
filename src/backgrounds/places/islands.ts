import { visitor, cos, dice, gold, ink, lights, moon, pine, sin } from './draw'
import { place } from './place'

export default place(['#1d2453', '#83518a', '#f6a393'], ['#3184ba', '#87cfd2', '#fae3be'], (p, t, detail) => {
  moon(p, 1061, 183, 176)
  for (let i = 0; i < 138; i++) {
    const x = (dice(i) * 2700 + t * 9) % 2700 - 550
    p('ball', i < 65 ? '#9392be' : '#f4dfe0', x, (i < 65 ? 610 : 805) + 125 * sin(i * 12) + 144 * cos(x * .008), 460, 216)
  }
  for (let j = 0; j < 2; j++) {
    for (let i = 0; i < 40; i++) {
      const k = i / 39, x = 318 + 491 * (j + k), y = 470 + (j ? k : 1 - k) * 147 + 106 * sin(k * Math.PI)
      p('box', '#74444a', x, y, 11, 21)
      p('box', gold, x, y - 49, 15, 5)
      if (!(i % 4)) p('box', ink, x, y - 24, 7, 71)
    }
  }
  for (const [x, y, s] of [[318, 613, .73], [810, 469, 1], [1300, 610, .73]]) {
    p('peak', '#614658', x, y + s * 134, 450 * s, 346 * s, Math.PI)
    for (let j = -4; j <= 4; j++) p('peak', j % 2 ? '#8d6362' : '#583f57', x + j * s * 42, y + 74 * s, 106 * s, (160 + dice(j) * 178) * s, Math.PI)
    p('ball', '#52936a', x, y, 522 * s, 112 * s)
    for (let j = -2; j <= 2; j++) pine(p, x + j * 94 * s, y - 14, s * (83 + 126 * dice(j + x)), '#28625c')
    for (let i = 0; i < 7; i++) {
      const u = x + (103 + i * 9) * s
      p('box', i % 3 ? '#62c4d3' : '#9af1f2', u, y + 307, 11, 560)
      p('ball', '#deffff', u, y + 58 + (t * 129 + i * 79) % 355, 4, 59)
    }
    const v = y - 171 * s
    p('peak', '#f9dbad', x, y - 176 * s, 157 * s, 347 * s)
    p('peak', '#bd493c', x, v - 42 * s, 152 * s, 104 * s)
    lights(p, x, y - 62 * s, 24 * s, 34 * s)
    for (let i = 0; i < 4; i++) {
      const a = t * .49 + i * Math.PI / 2 + x
      p('box', '#4e3945', x + 91 * s * sin(a), v - 91 * s * cos(a), 8 * s, 195 * s, a)
      p('box', '#ffe4bf', x + 127 * s * sin(a), v - 127 * s * cos(a), 32 * s, 124 * s, a)
    }
    p('ball', '#89473c', x, v, 39 * s, 39 * s)
  }
  for (let i = 0; i < 25; i++) p('ball', '#eed6dc', dice(i) * 2040 - 210 + sin(t * .17 + i) * 55, 970 + sin(i) * 61, 394, 238)
  // A balloon rises alongside the mill.
  const bx = 566 + 39 * sin(t * .19), by = 340 + 72 * sin(t * .26)
  const draw = detail(by)
  for (const d of [-1, 1]) draw('box', ink, bx + d * 54, by - 64, 4, 146, d * .17)
  visitor(draw, bx, by + 8, 96, t)
  draw('box', '#a55739', bx, by + 18, 106, 57)
  for (let i = -2; i <= 2; i++) draw('box', '#da8847', bx + i * 20, by + 18, 14, 54)
  draw('box', gold, bx, by - 8, 115, 12)
  for (const w of [214, 155, 69]) draw('ball', w === 155 ? '#ffe3a6' : '#ee6551', bx, by - 209, w, 232)
  draw('box', '#a14441', bx, by - 99, 86, 18)
})
