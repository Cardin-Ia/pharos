import { visitor, dice, gold, ink, lights, sin } from './draw'
import { place } from './place'

export default place(['#070b22', '#292057', '#94517c'], ['#070b22', '#292057', '#94517c'], (p, t, detail) => {
  for (let i = 0; i < 411; i++) {
    const x = dice(i) * 2100 - 250, y = dice(i + 36) * 900, s = 1 + dice(i + 79) * 3
    p('ball', '#ccdfff', x, y, s, s)
    if (i % 18 === 0) p('glow', '#afeaff', x, y, 23, 23)
  }
  p('glow', '#814ec8', 800, 340, 2350, 500, -.47)
  function rings(shape: 'ring' | 'arc') {
    for (let i = 0; i < 5; i++) p(shape, i % 2 ? '#eca990' : '#ffc9ac', 1160, 324, 730 - i * 35, 149 - i * 8, -.34)
  }
  rings('ring')
  p('ball', '#ff946f', 1160, 324, 391, 391)
  rings('arc')
  p('ball', '#8adff7', 403, 1280, 1480, 1480)
  p('ball', '#3264ad', 403, 1313, 1510, 1510)
  p('glow', '#73ddff', 462, 568, 1060, 211, .1)
  for (const i of [0, 1]) {
    const x = 468 + i * 659 + 85 * sin(t * .09 + i), y = 327 + i * 334 + 42 * sin(t * .17 + i)
    p('box', '#b4bacd', x, y, 370, 14, -.15)
    for (const d of [-1, 1]) {
      for (let j = 0; j < 6; j++) {
        const a = d * (85 + j * 23)
        p('box', '#495baf', x + a, y - a * .15, 20, 95, -.15, 7)
      }
    }
    p('box', '#e7dcca', x, y, 113, 87, -.15, 80)
    p('ball', ink, x, y, 64, 67)
    lights(p, x + 38, y + 22, 9, 9, gold)
    p('box', '#dee7ef', x - 8, y - 64, 5, 67, -.15)
    p('ball', '#adbadb', x - 16, y - 90, 77, 26, .33)
  }
  // A small survey pod between the satellites.
  const x = 817 + 91 * sin(t * .13), y = 439 + 47 * sin(t * .31)
  const draw = detail(y)
  draw('ball', ink, x, y, 181, 174)
  draw('ball', '#336392', x, y, 159, 157)
  visitor(draw, x, y + 64, 132, t)
  draw('ring', '#a5efff', x, y, 166, 166)
  draw('ball', '#d8faff', x - 48, y - 47, 41, 10, -.7)
  draw('ball', '#a4aaca', x, y + 68, 214, 68)
  draw('box', ink, x, y + 70, 153, 19)
  for (let j = -2; j <= 2; j++) lights(draw, x + j * 29, y + 70, 13, 7, j === 0 ? gold : '#62eaff')
  draw('glow', '#65deff', x, y + 112, 154, 86)
  for (const d of [-1, 1]) {
    p('box', ink, 800 + d * 840, 450, 210, 1200, d * .12)
    p('box', '#536383', 800 + d * 738, 450, 16, 1200, d * .12)
    p('box', ink, 800 + d * 670, 52, 480, 130, d * .72)
  }
  p('box', '#141a30', 800, 860, 2900, 165)
  for (let i = 0; i < 20; i++) lights(p, i * 88, 807, 44, 6, i % 4 ? '#57cef4' : gold)
})
