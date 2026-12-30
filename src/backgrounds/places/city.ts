import { visitor, dice, gold, ink, lights, sea } from './draw'
import { place } from './place'

export default place(['#150e32', '#834688', '#291737'], ['#3d5279', '#bd8291', '#382749'], (p, t, detail) => {
  const neon = ['#ff4493', '#53deee', '#b696ff']
  for (let i = 0; i < 36; i++) {
    const x = (i % 18) * 124 - 233, y = 63 + dice(i) * 340 + (i >= 18 ? 120 : 0)
    const c = i < 18 ? '#473862' : ink
    p('box', c, x, y + 313, 117, 626)
    p('box', c, x + 25, y, 6, 121)
    for (let j = 0; j < 35; j++) if (dice(i * 35 + j) > .34) p('box', j % 3 ? '#776795' : gold, x - 36 + j % 4 * 24, y + 19 + Math.floor(j / 4) * 29, 13, 13)
    if (i >= 18 && y < 440) lights(p, x - 56, y + 76, 11, 151, neon[i % 3])
  }
  sea(p, t, 645, '#201936', '#413465')
  for (let i = 0; i < 16; i++) {
    const x = i * 115
    p('glow', neon[i % 3], x, 711, 95, 458)
    for (let j = 0; j < 13; j++) p('ball', neon[i % 3], x + dice(i + j) * 23, 658 + j * 17, dice(j + i) * 66, 3)
  }
  for (let i = 0; i < 9; i++) p('box', ink, i * 251, 559, 41, 190)
  p('box', '#101530', 800, 493, 3200, 36)
  for (let i = 0; i < 6; i++) {
    const x = (t * 115 + 1700) % 3700 - 445 - i * 246
    p('box', '#9a89b1', x, 447, 242, 55)
    p('box', '#e34d79', x, 466, 242, 6)
    for (let j = -3; j <= 3; j++) p('box', gold, x + j * 32, 443, 22, 21)
  }
  for (let i = 0; i < 11; i++) {
    const d = i % 2 ? 1 : -1, x = 800 + d * ((t * 153 + i * 397) % 2200 - 1100), y = 618 + d * 21
    p('box', ink, x, y, 125, 26)
    p('ball', '#393558', x, y - 13, 85, 38)
    lights(p, x + d * 58, y, 16, 9)
    lights(p, x - d * 58, y, 11, 9, '#ff365b')
  }
  const draw = detail(788)
  // Waiting for the train under a striped umbrella.
  draw('box', ink, 987, 805, 390, 37)
  for (const x of [836, 1126]) draw('box', ink, x, 916, 28, 236)
  draw('box', gold, 986, 788, 376, 5)
  draw('box', '#c5b7cc', 1038, 689, 7, 157)
  visitor(draw, 978, 786, 123, t)
  draw('arc', '#f96685', 997, 646, 253, 162, Math.PI)
  draw('ball', '#ed4776', 997, 646, 254, 14)
  draw('peak', '#ff7693', 997, 608, 249, 76)
  draw('peak', '#ffe1ab', 997, 608, 124, 76)
  draw('ball', gold, 997, 569, 16, 15)
  for (let i = 0; i < 255; i++) p('box', '#847dad', dice(i) * 2100 - 250, (dice(i + 11) * 970 + t * 581) % 970 - 35, 1.4, 34, .17)
})
