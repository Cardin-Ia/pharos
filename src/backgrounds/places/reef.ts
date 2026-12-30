import { visitor, dice, sin } from './draw'
import { shoal } from './fish'
import { place } from './place'

export default place(['#106c8e', '#102757', '#070f2a'], ['#32b6bb', '#11558a', '#0b193e'], (p, t, detail) => {
  for (let i = 0; i < 30; i++) p('peak', '#143c60', dice(i) * 1800, 875, 320, dice(i + 9) * 880 + 30)
  shoal(p, t, false)
  const x = 806 + 198 * sin(t * .14), y = 374 + 46 * sin(t * .44)
  const draw = detail(y)
  draw('box', '#d57632', x - 135, y, 52, 22)
  draw('ball', '#93e1df', x - 162, y, 14, 31 + 47 * Math.abs(sin(t * 4)))
  draw('box', '#ffba48', x, y - 76, 21, 86)
  draw('box', '#ffd575', x + 17, y - 112, 53, 19)
  draw('ball', '#ef9339', x, y, 284, 154)
  draw('ball', '#ffcc59', x, y - 16, 271, 114)
  draw('ball', '#174465', x + 31, y, 127, 127)
  visitor(draw, x + 31, y + 53, 103, t)
  draw('ring', '#94e7e1', x + 31, y, 120, 120)
  draw('glow', '#feeaae', x + 148, y, 118, 83)
  for (let i = 0; i < 7; i++) {
    const k = (i / 7 + t * .27) % 1
    draw('ring', '#90d5ec', x - 177 - k * 86, y - k * k * 123, 9 + 14 * k, 9 + 14 * k)
  }
  for (let i = 0; i < 44; i++) {
    const x = dice(i) * 2000 - 200, y = 870 - dice(i + 60) * 110 + 145 * sin(x * .006)
    p('ball', i % 2 ? '#222149' : '#113258', x, y + 130, 380, 306)
    const c = ['#ef616a', '#bf498d', '#ff9c58', '#28b9b1'][i % 4]
    for (let j = -2; j <= 2; j++) {
      const h = 51 + dice(i * 6 + j) * 125
      const a = j * .31 + .06 * sin(t + i)
      p('ball', c, x + j * 16, y - h * .26, 19, h, a)
      p('ball', c, x + j * 16 + h * sin(a) * .37 + 10, y - h * .57, 14, 49, a + .66)
    }
  }
})
