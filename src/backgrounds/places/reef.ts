import { dice, sin } from './draw'
import { shoal } from './fish'
import { place } from './place'

export default place(['#106c8e', '#102757', '#070f2a'], ['#32b6bb', '#11558a', '#0b193e'], (p, t) => {
  for (let i = 0; i < 30; i++) p('peak', '#143c60', dice(i) * 1800, 875, 320, dice(i + 9) * 880 + 30)
  shoal(p, t, false)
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
