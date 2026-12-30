import { visitor, dice, gold, ink, lights, moon, sin } from './draw'
import { place } from './place'

export default place(['#101636', '#77528c', '#161129'], ['#365988', '#efac98', '#271734'], (p, t, detail) => {
  moon(p, 1091, 193, 110)
  for (let i = 0; i < 14; i++) {
    const x = 446 + i * 63, y = 515 - dice(i) * 193
    p('box', '#373658', x, y + 100, 61, 242)
    for (let j = 0; j < 8; j++) if (dice(i * 8 + j) > .43) p('box', '#df9877', x - 12 + j % 2 * 24, y + 23 * Math.floor(j / 2), 11, 10)
  }
  for (let i = 0; i < 193; i++) {
    const y = (dice(i + 9) * 630 + t * (58 + dice(i) * 172)) % 630
    p('ball', '#94a3ca', 432 + dice(i) * 847 - y * .11, y, 3, 7 + dice(i + 73) * 43, .11)
  }
  for (const x of [-209, 1840]) p('box', '#422538', x, 450, 1330, 1100)
  for (const x of [455, 819, 1179]) p('box', '#311e36', x, 334, 24, 644)
  for (const y of [37, 282, 590]) p('box', '#311e36', 812, y, 821, 22)
  for (let i = 0; i < 7; i++) {
    for (const d of [-1, 1]) p('ball', i % 2 ? '#833b53' : '#662c4d', 814 + d * (339 + 39 * i), 291, 116, 897, -.12 * d)
  }
  for (let i = 0; i < 25; i++) {
    const x = 98 + i * 59, y = 32 + 77 * Math.abs(sin(i * Math.PI / 12))
    p('box', ink, x, y, 65, 5, .32 * Math.sin(i * .52))
    lights(p, x, y + 11, 13, 19)
  }
  p('box', '#241a31', 800, 784, 3100, 387)
  p('box', '#6c3940', 920, 665, 967, 48)
  for (const x of [522, 1327]) p('box', '#502739', x, 798, 53, 248)
  p('box', '#101529', 936, 590, 56, 96)
  p('box', '#131029', 936, 458, 382, 257)
  p('box', '#435ca2', 936, 458, 356, 225)
  p('ball', '#f8b298', 994, 423, 98, 98)
  for (let i = 0; i < 6; i++) p('peak', i % 2 ? ink : '#323069', 810 + i * 50, 516, 99, 110 + 52 * sin(i))
  p('glow', '#5b71ff', 936, 454, 655, 456)
  p('box', '#c36d51', 626, 560, 13, 166, -.46)
  p('ball', '#cf714a', 661, 634, 118, 21)
  p('peak', '#ea894d', 587, 453, 156, 129)
  p('ball', '#fff6b5', 587, 513, 146, 24)
  p('glow', '#ff892a', 587, 530, 604, 529)
  for (let i = 0; i < 11; i++) p('ball', i % 2 ? '#387362' : '#56956b', 1231 + sin(i) * 58, 543 - dice(i) * 109, 47, 147, sin(i))
  p('box', '#bc5c47', 1231, 599, 112, 85)
  p('box', '#43223d', 186, 732, 569, 394)
  p('ball', '#f2bdab', 278, 684, 461, 164, .15)
  p('ball', '#864263', 308, 936, 1194, 434)
  for (let i = 0; i < 5; i++) p('ball', '#ad5670', 241 + i * 135, 881, 37, 265, -.34)
  p('ring', gold, 1072, 617, 39, 36)
  p('box', gold, 1041, 610, 59, 61)
  const draw = detail(641)
  // Reading under the desk lamp.
  visitor(draw, 760, 640, 126, t)
  for (const d of [-1, 1]) {
    draw('box', '#593350', 760 + d * 37, 622, 78, 33, -.18 * d)
    draw('box', '#ffe2ba', 760 + d * 37, 616, 73, 28, -.18 * d)
    for (let j = 0; j < 3; j++) draw('box', '#bc8068', 760 + d * 37, 608 + j * 7, 52, 2, -.18 * d)
  }
  for (let i = 0; i < 4; i++) {
    const rise = (t * .29 + i / 4) % 1
    p('mist', '#ffe5bd', 1041 + 11 * sin(rise * 7 + i), 584 - 77 * rise, 29, 40 * (1 - rise))
  }
})
