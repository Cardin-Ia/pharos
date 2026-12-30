import { visitor, cos, dice, gold, ink, lights, moon, sea, sin } from './draw'
import { fish } from './fish'
import { place } from './place'

export default place(['#151939', '#995d88', '#173651'], ['#508ca9', '#ffd3b7', '#285064'], (p, t, detail) => {
  moon(p, 1030, 189, 153)
  for (let i = 0; i < 20; i++) p('peak', i < 10 ? '#61547a' : '#383e61', dice(i) * 2200 - 300, 539, 603, 290 + dice(i + 10) * (i < 10 ? 440 : 202))
  sea(p, t, 518, '#224457', '#326078')
  const red = '#ce4839'
  for (const x of [708, 949]) {
    p('box', red, x, 397, 31, 331, x < 800 ? .05 : -.05)
    p('box', ink, x, 542, 42, 52)
  }
  p('box', red, 828, 316, 384, 20)
  p('box', red, 828, 249, 424, 26)
  p('box', red, 828, 283, 44, 60)
  p('box', ink, 828, 230, 393, 17)
  for (const d of [-1, 1]) p('box', ink, 828 + d * 219, 223, 73, 17, -.21 * d)
  for (let i = 0; i < 42; i++) {
    const x = dice(i) * 1910 - 140
    if (Math.abs(x - 821) > 292) p('ball', i % 2 ? '#213a42' : '#43565b', x, 563 + 63 * sin(i), 246, 129)
  }
  for (const d of [-1, 1]) {
    const x = 800 + d * 610
    p('box', '#34253b', x, 380, 70, 410, d * .33)
    for (let i = 0; i < 7; i++) {
      const a = i * .42 - 1.1
      p('box', '#39243e', x + 177 * sin(a), 259 - 153 * cos(a), 21, 442, a)
      for (let j = 0; j < 31; j++) {
        const k = j + i * 31
        p('ball', ['#bc5378', '#ee859f', '#ffb0b7'][j % 3], x + 333 * sin(a) + dice(k) * 239 - 119, 304 - 254 * cos(a) - dice(k + 19) * 124, 95, 77)
      }
    }
    const u = 800 + 427 * d
    p('box', ink, u, 539, 48, 158)
    p('box', '#606077', u, 493, 124, 24)
    lights(p, u, 447, 71, 68, gold)
    for (const j of [-1, 0, 1]) p('box', ink, u + j * 35, 447, 7, 69)
    p('peak', ink, u, 380, 173, 77)
    p('ball', '#55526a', u, 341, 34, 38)
    p('glow', '#ff9a58', u, 684, 87, 315)
  }
  for (let i = 0; i < 6; i++) {
    const a = t * .16 + i * Math.PI / 3
    fish(p, 810 + 414 * sin(a), 715 + 91 * cos(a), Math.sign(cos(a)) * (69 + 48 * Math.abs(cos(a))), '#ffe3bf', t + i, true)
  }
  const draw = detail(700)
  // A fishing float follows the ripples beside the stone.
  draw('ball', '#172e43', 566, 721, 270, 66)
  draw('ball', '#547073', 566, 700, 245, 65)
  visitor(draw, 567, 681, 112, t)
  draw('box', '#deac6a', 688, 584, 226, 6, -.53)
  const bob = 5 * sin(t * 1.6)
  draw('box', '#a4c4bc', 785, 602 + bob / 2, 2, 150 + bob)
  draw('ring', '#68a5a2', 785, 681 + bob, 76 + 4 * bob, 13)
  draw('ball', '#ff7955', 785, 674 + bob, 17, 22)
  draw('box', gold, 785, 677 + bob, 18, 5)
  for (let i = 0; i < 78; i++) p('ball', '#ffafbc', dice(i) * 1750 + 62 * sin(t + i), (dice(i + 7) * 950 + t * 32) % 950, 14, 7, t + i)
})
