import { visitor, dice, gold, ink, lights, moon, pine, sea, sin } from './draw'
import { place } from './place'

export default place(['#111f46', '#cd7480', '#193856'], ['#548fbd', '#ffd6a0', '#2a8294'], (p, t, detail) => {
  moon(p, 615, 208, 183)
  for (let i = 0; i < 17; i++) p('peak', i < 8 ? '#716686' : '#394866', dice(i) * 2000 - 200, 526, 631, dice(i) * 418 + 217)
  for (let i = 0; i < 42; i++) pine(p, dice(i) * 2100 - 250, 548, dice(i + 4) * 233 + 89, '#215057')
  for (let i = 0; i < 12; i++) {
    const x = i * 159 - 85, y = 431 - 58 * sin(i * 4)
    p('box', ['#a44541', '#d99763', '#447e80'][i % 3], x, y + 98, 151, 214)
    p('peak', '#312f4d', x, y - 47, 176, 108)
    p('box', ink, x, 512, 34, 81)
    for (const d of [-1, 1]) lights(p, x + d * 42, y + 37, 26, 42)
  }
  p('box', '#372c42', 800, 571, 3000, 57)
  for (let i = 0; i < 22; i++) p('box', '#674047', i * 86, 563, 23, 112)
  p('box', '#ffdac2', 1137, 397, 98, 299)
  for (const y of [318, 439]) p('box', '#bc433e', 1137, y, 102, 55)
  lights(p, 1137, 218, 75, 58)
  p('peak', ink, 1137, 151, 151, 81)
  p('box', ink, 1137, 251, 158, 18)
  sea(p, t, 593, '#186074', '#348593')
  for (let i = 0; i < 12; i++) p('glow', '#ffa456', 76 + i * 158, 635, 76, 312)
  for (let i = 0; i < 5; i++) {
    const x = (t * 15 + i * 429 + 477) % 2240 - 320, y = 690 + 116 * (i % 2) + 7 * sin(t + i)
    p('ball', '#164558', x, y + 35, 285, 20)
    p('box', ink, x, y - 91, 7, 204)
    p('peak', '#ffe9bc', x - 48, y - 99, 84, 167)
    p('peak', i % 2 ? '#ec7957' : gold, x + 52, y - 88, 93, 141)
    p('ball', ink, x, y, 257, 61)
    p('box', '#dc6650', x, y - 18, 261, 14)
  }
  // A little tug in front of the sailboats.
  const tx = 831 + 222 * sin(t * .1), ty = 783 + 7 * sin(t * 1.3)
  const draw = detail(ty)
  draw('ball', '#11465b', tx, ty + 42, 288, 18)
  draw('box', ink, tx - 79, ty - 68, 33, 87)
  draw('box', '#fa865a', tx - 79, ty - 97, 38, 15)
  draw('box', '#ffda95', tx + 12, ty - 73, 137, 117)
  draw('box', '#365076', tx + 12, ty - 71, 114, 96)
  visitor(draw, tx + 12, ty - 17, 100, t)
  draw('box', ink, tx + 12, ty - 132, 165, 14)
  draw('ball', '#b94543', tx, ty, 268, 82)
  draw('box', ink, tx, ty - 27, 261, 17)
  for (const d of [-1, 1]) draw('ring', '#ffdbb2', tx + d * 72, ty, 43, 43)
})
