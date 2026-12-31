/** Each gesture ends on its resting frame. Times are seconds, distances are in model units. */
export const durations = {
  highFive: 1.5,
  hug: 2.5,
  handshake: 2,
  whisper: 2.5,
  hearSecret: 2.5,
  facepalm: 2.25,
  applause: 2,
  faint: 3,
} as const
export type Gesture = keyof typeof durations
export const gestures = Object.keys(durations) as Gesture[]
export const isGesture = (name: string): name is Gesture => Object.hasOwn(durations, name)
type Point = [number, number, number]
export interface Motion {
  reach: number
  near?: Point
  far?: Point
  lean: number
  turn: number
  shift: number
  lift: number
  squash: number
  shut: number
  mouth: number
}

/** Choreograph facing right. Mirror the whole performance for the other partner. */
export function gesture(name: Gesture, age: number, weight = 1): Motion {
  const ramp = (a: number, b: number) => {
    const x = Math.max(0, Math.min(1, (age - a) / (b - a)))
    return x * x * (3 - 2 * x)
  }
  const beat = (a: number, b: number, c: number, d: number) => ramp(a, b) - ramp(c, d)
  const m: Motion = { reach: 0, lean: 0, turn: 0, shift: 0, lift: 0, squash: 0, shut: 0, mouth: 0 }
  switch (name) {
    case 'highFive': {
      // Wind up, spring into contact, then let the palm bounce back before landing.
      const dip = beat(0, .28, .3, .52), fly = beat(.32, .62, .7, 1)
      const tap = beat(.38, .58, .75, .93), recoil = beat(.75, .94, .96, 1.3)
      m.reach = beat(0, .35, 1, 1.5)
      m.near = [.72 + .3 * tap, .9 + .38 * fly + .35 * recoil, .36 + .15 * tap]
      m.far = [-.76, .62 - .18 * fly, .16]
      m.lean = .12 * dip - .09 * tap + .1 * recoil
      m.lift = .17 * fly
      m.squash = .12 * dip - .05 * fly + .09 * beat(.9, 1.03, 1.04, 1.32)
      m.mouth = .7 * fly
      break
    }
    case 'hug': {
      // Arms open wide, wrap at different heights, then give two small squeezes.
      const close = beat(.35, .87, 1.68, 2.14)
      const squeeze = beat(.86, 1, 1.04, 1.24) + beat(1.27, 1.42, 1.47, 1.68)
      m.reach = beat(0, .37, 2.1, 2.5)
      m.near = [.9 + .12 * close, 1.03 - .09 * squeeze, .44 - .56 * close]
      m.far = [-.83 + 1.35 * close, .77 + .08 * squeeze, .4 + .49 * close]
      m.turn = .52 * close
      m.lean = -.19 * close
      m.shut = close
      m.squash = .06 * squeeze
      break
    }
    case 'handshake': {
      // Offer a hand, settle the grip, two pumps with a smaller second stroke.
      const grip = beat(.18, .55, 1.46, 1.85)
      const pump = beat(.53, .68, .7, .87) - beat(.69, .89, .91, 1.06)
        + .7 * (beat(.93, 1.11, 1.13, 1.26) - beat(1.13, 1.29, 1.31, 1.46))
      m.reach = beat(0, .4, 1.58, 2)
      m.near = [.7 + .31 * grip, .63 + .17 * grip + .14 * pump, .48]
      m.lean = -.09 * grip
      m.squash = .035 * (grip - pump)
      break
    }
    case 'whisper': {
      // Cup the mouth, lean in, breathe between two phrases.
      const inwards = beat(.14, .66, 1.91, 2.43)
      const words = beat(.52, .63, 1, 1.14) + beat(1.28, 1.42, 1.77, 1.91)
      m.reach = beat(0, .55, 1.9, 2.5)
      m.near = [.32, .95 + .03 * words, .75]
      m.lean = -.31 * inwards
      m.turn = .57 * inwards
      m.mouth = words * (.35 + .19 * Math.sin(24 * age))
      m.squash = .035 * words
      break
    }
    case 'hearSecret': {
      const lean = beat(.23, .75, 1.82, 2.36), nod = beat(1.83, 2.03, 2.06, 2.34)
      m.reach = beat(.1, .64, 1.79, 2.44)
      m.near = [.62, 1.21, .28]
      m.turn = -.49 * lean
      m.lean = -.24 * lean
      m.squash = .11 * nod
      m.mouth = .43 * nod
      break
    }
    case 'facepalm': {
      const cover = beat(.16, .51, 1.48, 2.14), sigh = beat(.49, .96, 1.32, 1.93)
      m.reach = beat(.05, .49, 1.6, 2.25)
      m.near = [.67 - .58 * cover, 1.16 - .17 * sigh, .54 + .26 * cover]
      m.lean = .13 * cover
      m.turn = .14 * Math.sin((age - .5) * 7) * sigh
      m.shut = cover
      m.squash = .15 * sigh
      break
    }
    case 'applause': {
      // A broad first clap and three quicker ones.
      const clap = beat(.3, .47, .51, .71) + beat(.71, .86, .9, 1.04)
        + beat(1.04, 1.17, 1.21, 1.35) + beat(1.35, 1.5, 1.55, 1.78)
      m.reach = beat(0, .3, 1.69, 2)
      const spread = .65 - .55 * clap, height = .82 + .15 * clap
      m.near = [spread, height, .83]
      m.far = [-spread, height, .83]
      m.lift = .06 * clap
      m.mouth = .45 * m.reach
      break
    }
    case 'faint': {
      // Back of the hand to forehead, knees buckle, fall and rebound before getting up.
      const gasp = beat(0, .38, .58, .97), fall = beat(.59, 1.09, 2.05, 2.83)
      const bounce = beat(1.09, 1.22, 1.25, 1.48), up = beat(2.48, 2.81, 2.83, 3)
      m.reach = beat(0, .42, 2.27, 3)
      m.near = [.18 + .6 * fall, 1.38 - .64 * fall, .71]
      m.far = [-.84, .85 - .41 * fall, .25]
      m.lean = -.13 * gasp + 1.44 * fall - .15 * bounce - .08 * up
      m.lift = .62 * fall + .07 * bounce
      m.shift = .86 * fall
      m.squash = -.07 * gasp + .15 * beat(.46, .71, .73, 1.08) + .09 * fall
      m.shut = beat(.46, .8, 1.87, 2.2)
      m.mouth = .9 * gasp
      break
    }
  }
  m.reach *= weight
  m.lean *= weight
  m.turn *= weight
  m.shift *= weight
  m.lift *= weight
  m.squash *= weight
  m.shut *= weight
  m.mouth *= weight
  return m
}
