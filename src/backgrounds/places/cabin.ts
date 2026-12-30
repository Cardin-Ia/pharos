import { visitor, dice, gold, ink, lights, moon, pine, sin } from './draw'
import { place } from './place'

export default place(['#101935', '#5d668a', '#24294b'], ['#567dad', '#ffcfbb', '#97bcdc'], (p, t, detail) => {
  moon(p, 587, 159, 123)
  for (const x of [233, 906, 1410]) {
    p('peak', '#465782', x, 504, 933, 790)
    p('peak', '#acc3df', x, 215, 254, 214)
  }
  for (let i = 0; i < 39; i++) pine(p, dice(i) * 2200 - 300, 707, 144 + dice(i + 9) * 364, '#233554', true)
  p('ball', '#91aacd', 800, 920, 3600, 567)
  for (let i = 0; i < 14; i++) {
    const k = (t * .119 + i / 14) % 1
    p('mist', '#d7daed', 1105 + k * 148 + sin(k * 12) * 22, 292 - k * 400, 81 + 144 * k, 122)
  }
  p('box', '#613c46', 1111, 368, 89, 233)
  p('box', '#deebff', 1111, 254, 107, 21)
  for (let i = 0; i < 14; i++) p('box', i % 2 ? '#924b36' : '#814031', 862, 388 + i * 23, 615, 24)
  p('peak', '#532d3b', 862, 335, 751, 248)
  for (const d of [-1, 1]) {
    p('box', '#e6efff', 862 + d * 186, 319, 426, 41, d * .55)
    const x = 862 + d * 206
    p('box', ink, x, 552, 122, 146)
    lights(p, x, 552, 103, 123, '#ffb356')
    p('box', ink, x, 552, 9, 123)
    p('box', ink, x, 552, 105, 9)
  }
  p('box', '#413042', 862, 569, 206, 237)
  p('box', '#180f22', 862, 593, 155, 174)
  for (let i = 0; i < 7; i++) p('peak', i % 2 ? gold : '#ff6932', 816 + 15 * i, 627, 49, 99 + 48 * sin(t * 5 + i), .16 * sin(t * 3 + i))
  p('glow', '#ff7527', 862, 630, 566, 465)
  p('glow', '#ffb665', 862, 732, 530, 133)
  for (const x of [69, 371, 1369, 1577]) pine(p, x, 798, 630 + sin(x) * 169, '#132740', true)
  const draw = detail(772)
  // A sled by the fire.
  draw('ball', '#6279a7', 663, 772, 249, 27)
  visitor(draw, 654, 727, 126, t)
  for (const x of [599, 718]) draw('box', ink, x, 741, 13, 37)
  draw('box', '#ed7953', 658, 724, 191, 17)
  draw('box', '#773445', 656, 759, 212, 11)
  draw('box', '#773445', 775, 745, 53, 11, -.67)
  draw('box', gold, 663, 722, 77, 8)
  for (let i = 0; i < 261; i++) {
    const s = 3 + dice(i + 22) * 9
    p('ball', '#eff8ff', dice(i) * 2100 - 250 + 32 * sin(t + i), (dice(i + 8) * 950 + t * s * 6) % 950 - 20, s, s)
  }
})
