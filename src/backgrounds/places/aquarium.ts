import { visitor, dice, gold, ink, sin } from './draw'
import { shoal } from './fish'
import { place } from './place'

export default place(['#114575', '#163658', '#051426'], ['#209bb1', '#18576e', '#052433'], (p, t, detail) => {
  for (let i = 0; i < 35; i++) {
    const x = dice(i) * 1800, h = 180 + dice(i + 5) * 440
    for (let j = 0; j < 9; j++) {
      const d = j % 2 ? 1 : -1
      p('ball', ['#24766d', '#309782', '#186260'][i % 3], x + d * 27 + sin(t + i + j * .26) * j * 4, 810 - j * h / 10, 45, 130, d * .61)
    }
  }
  for (const x of [358, 490, 622]) {
    const y = x === 490 ? 541 : 616
    p('box', '#92748a', x, y + 115, 137, 275)
    p('peak', '#cf664f', x, y - 65, 177, 166)
    p('ball', ink, x, y + 55, 46, 76)
    p('box', ink, x, y + 110, 46, 110)
  }
  shoal(p, t, true)
  const draw = detail(822)
  // An open treasure chest on the gravel.
  draw('box', '#542c46', 930, 689, 212, 123)
  draw('box', '#a65b43', 930, 689, 194, 104)
  visitor(draw, 930, 762, 147, t)
  for (let j = 0; j < 19; j++) draw('ball', gold, 844 + j * 10, 743 - dice(j) * 21, 28, 18, sin(j))
  draw('box', '#843f38', 930, 783, 223, 90)
  for (const x of [839, 1021]) draw('box', gold, x, 783, 17, 91)
  draw('box', '#ffc566', 930, 741, 234, 12)
  draw('box', gold, 930, 757, 35, 40)
  draw('ball', ink, 930, 757, 10, 16)
  draw('glow', '#ffbd44', 930, 729, 267 + 38 * sin(t), 127)
  for (let i = 0; i < 330; i++) p('ball', [gold, '#e39c69', '#98787c', '#496075'][i % 4], dice(i) * 2050 - 230, 814 + 20 * sin(i) + dice(i + 40) * 83, 68, 40, sin(i))
  for (const y of [28, 873]) {
    p('box', '#11192e', 800, y, 3100, 74)
    p('box', '#537983', 800, y + 22, 3100, 6)
  }
})
