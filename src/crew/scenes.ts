import { durations, type Gesture } from '../buddies/gestures'
import type { Act } from '../buddies/brain'
import type { BuddyId } from '../store/settings'
import type { Ledge, Mate, Step } from './move'
import type { Bond, Ways } from './state'

/** Little plays for two or more of them. Each gives everybody a list of steps. Nothing in here draws or reads a page. */
export type Tone = 'tease' | 'chat' | 'argue' | 'help' | 'prank' | 'photobomb' | 'catch' | 'tag' | 'race' | 'fight' | 'trade' | 'fish' | 'work' | 'dance' | 'nap' | 'party' | 'sunset'
export interface Talk { tone: Tone; lines: string[]; a?: BuddyId; b?: BuddyId }
/** Things that lie or fly about while a scene goes on. */
export type Thing = 'ball' | 'dust' | 'desk' | 'snowman' | 'gift' | 'hat' | 'confetti' | 'note' | 'fish' | 'steps'
export interface Stage {
  drawnSize?: number
  /** Where the scene plays, and how far it may spread. */
  ledge: Ledge
  ledges: Ledge[]
  /** Shows a thing at a place for a while. It can fly from one to another. */
  put: (thing: Thing, at: { x: number; y: number }, s: number, to?: { x: number; y: number }) => void
  rand: () => number
  talk: Talk[]
  chatty: boolean
  bond?: Bond
}
export const SCENES: Record<Tone, { name: string; about: string }> = {
  sunset: { name: 'Watch the sunset', about: 'Sit together and watch the last light.' },
  tease: { name: 'Teasing', about: 'Somebody runs off with somebody else’s hat.' }, chat: { name: 'A chat', about: 'Two friends catch up and share a secret.' }, argue: { name: 'An argument', about: 'About nothing at all. They turn their backs.' },
  help: { name: 'A helping hand', about: 'One pulls the other up.' }, prank: { name: 'A prank', about: 'Hides, waits, jumps out.' }, photobomb: { name: 'Photobomb', about: 'A picture with one too many in it.' }, catch: { name: 'Catch', about: 'Pass a beach ball and finish with a high-five.' },
  tag: { name: 'Tag', about: 'You are it.' }, race: { name: 'A race', about: 'From one end to the other.' }, fight: { name: 'Play fight', about: 'A cloud of dust, then a hug.' }, trade: { name: 'Trading', about: 'Shake hands and swap treasures.' },
  fish: { name: 'Fishing', about: 'From the edge of a widget.' }, work: { name: 'Working together', about: 'Around a very small desk.' }, dance: { name: 'Dancing', about: 'All at once, nearly in time.' }, nap: { name: 'A nap', about: 'Side by side.' }, party: { name: 'A party', about: 'Because you finished something.' },
}
const NAUGHTY = new Set<Tone>(['tease', 'prank', 'photobomb', 'fight'])
export function likely(tone: Tone, o: { bond: Bond; mischief: Ways['mischief']; music: boolean; night: boolean; focus: boolean; recent: Tone[]; count: number; favorites?: Tone[]; sunset?: boolean; tired?: boolean }): number {
  if (o.focus) return tone === 'work' ? 5 : tone === 'nap' ? 1 : 0
  if (tone === 'sunset') return o.sunset && !o.recent.includes(tone) ? 80 : 0
  if (NAUGHTY.has(tone) && o.mischief === 'off') return 0
  let w = tone === 'party' ? 0 : tone === 'chat' ? 3 : 1.4
  if (tone === 'photobomb') w = o.count > 2 ? 1.4 : 0
  if (tone === 'dance') w = o.music ? 6 : 0.7
  if (tone === 'nap') w = o.night ? 5 : 0.6
  if (NAUGHTY.has(tone)) w *= o.mischief === 'chaotic' ? 2.6 : 0.8
  if (o.bond === 'pranks' && NAUGHTY.has(tone)) w *= 2.2
  if (o.bond === 'rivals' && (tone === 'race' || tone === 'argue' || tone === 'tag')) w *= 2.4
  if ((o.bond === 'best' || o.bond === 'guardian') && (tone === 'help' || tone === 'nap' || tone === 'fish')) w *= 2
  if (o.favorites?.includes(tone)) w *= 2.5
  if (o.tired) w *= tone === 'nap' ? 9 : ['race', 'tag', 'fight'].includes(tone) ? 0.1 : 1
  // What was just on is not on again for a while.
  const ago = o.recent.indexOf(tone)
  return ago < 0 ? w * 1.5 : ago < 4 ? 0 : w * 0.5
}
export function choose(rand: () => number, o: Parameters<typeof likely>[1]): Tone | null {
  const all = (Object.keys(SCENES) as Tone[]).map((t) => [t, likely(t, o)] as const), sum = all.reduce((a, [, w]) => a + w, 0)
  let at = rand() * sum
  for (const [t, w] of all) if (w > 0 && (at -= w) <= 0) return t
  return null
}
/** What the two say: their own words when there are some, or else words that fit anybody. */
export function words(talk: Talk[], tone: Tone, a: BuddyId, b: BuddyId, rand: () => number): { lines: string[]; swap: boolean } {
  const own = talk.filter((t) => t.tone === tone && t.a && t.b && ((t.a === a && t.b === b) || (t.a === b && t.b === a)))
  const any = talk.filter((t) => t.tone === tone && !t.a && !t.b)
  const from = own.length && (rand() < 0.65 || !any.length) ? own : any
  const t = from[Math.floor(rand() * from.length)]
  return { lines: t?.lines ?? [], swap: !!t && t.a === b && t.a !== undefined }
}
const PER = (s: string) => 1.3 + s.length * 0.052
let nth = 0

export function play(tone: Tone, cast: Mate[], st: Stage): boolean {
  const { ledge, rand, put } = st
  const [a, b] = cast as [Mate, Mate]
  if (!a || !b) return false
  const gap = (a.size + b.size) * 0.36, wide = ledge.x1 - ledge.x0
  if (wide < gap * 1.4) return false
  const mid = Math.min(ledge.x1 - gap / 2, Math.max(ledge.x0 + gap / 2, (a.x + b.x) / 2)), left = a.x <= b.x
  const at = (m: Mate) => mid + ((m === a) === left ? -gap / 2 : gap / 2), side = (m: Mate) => ((m === a) === left ? 1 : -1)
  const key = `${tone}${++nth}`
  const list = new Map<Mate, Step[]>(cast.map((m) => [m, []]))
  const to = (m: Mate, ...s: Step[]) => { list.get(m)!.push(...s) }
  const act = (what: Act, s: number, m?: Mate): Step => ({ do: 'act', act: what, s, ...(m && { face: side(m) }) })
  /** Gets there, over the air if it stands somewhere else. */
  const come = (m: Mate, x: number, fast = 1.3) => { if (m.on?.id !== ledge.id || m.x < ledge.x0 || m.x > ledge.x1 || Math.abs(m.y - ledge.y) > 4) to(m, { do: 'leap', x, to: ledge }); to(m, { do: 'walk', x, fast }) }
  const meet = (k: string, who = cast) => { for (const m of who) to(m, { do: 'meet', key: key + k, n: who.length }) }
  const say = (talk = st.talk) => {
    if (!st.chatty) return
    const { lines, swap } = words(talk, tone, a.id, b.id, rand)
    let who = swap ? b : a
    for (const raw of lines) {
      const named = /^([ab]):\s*/.exec(raw)
      if (named) who = (named[1] === 'a') !== swap ? a : b
      const text = raw.replace(/^[ab]:\s*/, ''), s = PER(text), other = who === a ? b : a
      to(who, { do: 'say', text, s }); to(other, { do: 'wait', s })
      who = other
    }
  }
  const together = () => { come(a, at(a)); come(b, at(b)); meet('here'); to(a, { do: 'face', to: side(a) * 0.9 }); to(b, { do: 'face', to: side(b) * 0.9 }) }
  // Both wait for the slower partner before making contact.
  const pair = (name: Gesture, spacing: number, reply: Gesture = name) => {
    const half = Math.min(wide / 2, (st.drawnSize ? st.drawnSize * .36 : gap / 2) * spacing)
    const margin = Math.min(wide / 2, half + gap * .16)
    const center = Math.max(ledge.x0 + margin, Math.min(ledge.x1 - margin, mid))
    for (const m of [a, b]) to(m, { do: 'walk', x: center - side(m) * half }, { do: 'face', to: side(m) * .27 })
    meet(name, [a, b])
    for (const m of [a, b]) to(m, { do: 'act', act: m === a ? name : reply, face: side(m) * .27, s: durations[name] })
  }
  const foot = ledge.y
  switch (tone) {
    case 'sunset':
      together()
      for (const m of [a, b]) to(m, { do: 'face', to: 0.4 }, { do: 'act', act: 'look', s: 2, dir: 'up' }, act('sit', 8), act('wave', 1.5))
      break
    case 'chat': together();
      // On fog watch one listens for the ferry and the other signals it home.
      if ((a.id === 'wisp' && b.id === 'wick') || (b.id === 'wisp' && a.id === 'wick')) {
        const [ghost, lamp] = a.id === 'wisp' ? [a, b] : [b, a]
        to(ghost, act('listen', 2, ghost), { do: 'act', act: 'point', dir: 'up', s: 1.5 })
        to(lamp, act('look', 2, lamp), { do: 'cheer', s: 1.5 })
        say(st.talk.filter(t => t.a && t.b))
        for (const m of [ghost, lamp]) to(m, { do: 'face', to: 0 }, act('wave', 2))
        break
      }
      if (st.bond === 'rivals') { to(a, act('twirl', 2, a)); to(b, act('twirl', 2, b)) }
      if (st.bond === 'guardian') { to(a, act('umbrella', 3, a)); to(b, act('sit', 3, b)) }
      if (st.bond === 'best') { for (const m of [a, b]) to(m, act('dance', 2, m)) }
      if (st.bond === 'pranks') { to(a, act('peek', 1.2, a)); to(b, act('startle', 1.2, b)) }
      pair('whisper', .8, 'hearSecret'); say(); to(a, act('think', 1.6, a)); to(b, { do: 'cheer', s: 1.2 }); break
    case 'argue': together(); say(); to(a, act('sulk', 4)); to(b, act('sulk', 4)); meet('calm'); to(a, act('confused', 1.8, a)); to(b, act('confused', 1.8, b)); to(a, act('wave', 1.6, a)); to(b, act('wave', 1.6, b)); break
    case 'tease': {
      together(); to(a, { do: 'call', run: () => put('hat', { x: a.x, y: foot - a.size }, 5, { x: side(a) > 0 ? ledge.x0 : ledge.x1, y: foot - a.size }) }); to(b, act('startle', 0.8, b))
      const away = side(a) > 0 ? ledge.x0 : ledge.x1
      to(a, { do: 'walk', x: away, fast: 3.4 }); to(b, { do: 'walk', x: away - Math.sign(away - mid) * gap, fast: 3 }); meet('caught'); say(); to(a, { do: 'cheer', s: 1.4 }); to(b, act('embarrassed', 2.4)); break
    }
    case 'fight': together(); say(); meet('go'); to(a, { do: 'walk', x: mid - 4, fast: 3 }, { do: 'call', run: () => put('dust', { x: mid, y: foot }, 3.2) }, act('dizzy', 3.2)); to(b, { do: 'walk', x: mid + 4, fast: 3 }, act('dizzy', 3.3)); meet('done'); pair('hug', .72); break
    case 'tag': {
      together(); say(); const [l, r] = [ledge.x0, ledge.x1]
      const run = side(a) > 0 ? [r, l, mid] : [l, r, mid]
      for (const x of run) { to(b, { do: 'walk', x, fast: 3.8 }); to(a, { do: 'wait', s: 0.12 }, { do: 'walk', x: x + (x > mid ? -gap : gap) * 0.8, fast: 3.7 }) }
      meet('out'); to(a, { do: 'cheer', s: 1.6 }); to(b, act('dizzy', 1.8)); break
    }
    case 'race': {
      const [from, end] = left ? [ledge.x0, ledge.x1] : [ledge.x1, ledge.x0], first = rand() < 0.5 ? a : b, d = Math.sign(end - from)
      for (const [i, m] of cast.entries()) { come(m, from + d * i * gap * 0.55, 1.8); to(m, { do: 'face', to: d }) }
      meet('line'); say(); meet('set')
      for (const [i, m] of cast.entries()) to(m, { do: 'walk', x: end - d * (m === first ? 0 : gap * (0.6 + i * 0.4)), fast: m === first ? 4.4 : 3.9 - i * 0.15 }, m === first ? act('proud', 2.6) : act('stretch', 2))
      break
    }
    case 'catch': {
      const span = Math.min(wide, gap * 3.4) / 2, x = (m: Mate) => Math.min(ledge.x1, Math.max(ledge.x0, mid - side(m) * span)), hand = (m: Mate) => ({ x: x(m) + side(m) * m.size * 0.3, y: foot - m.size * 0.5 })
      for (const m of [a, b]) { come(m, x(m)); to(m, { do: 'face', to: side(m) * 0.8 }) }
      meet('here'); say(); meet('throw')
      for (let i = 0; i < 6; i++) { const [f, t] = i % 2 ? [b, a] : [a, b]; to(f, { do: 'call', run: () => put('ball', hand(f), 0.95, hand(t)) }, act('startle', 0.95, f)); to(t, act('stretch', 0.95, t)) }
      pair('highFive', 1); break
    }
    case 'help': {
      const up = st.ledges.find((l) => l.id !== ledge.id && l.x1 - l.x0 > gap && l.x0 < mid + 420 && l.x1 > mid - 420)
      if (!up) { together(); say(); to(a, act('wave', 1.5, a)); to(b, { do: 'cheer', s: 1.4 }); break }
      const x = Math.min(up.x1 - gap, Math.max(up.x0, mid))
      to(a, { do: 'leap', x, to: up }, act('look', 1.2)); to(b, { do: 'wait', s: 1.4 }); say(); to(b, { do: 'leap', x: x + gap, to: up, high: 20 }, act('dizzy', 1)); to(a, act('stretch', 1.6)); meet('up'); to(a, act('wave', 1.6)); to(b, act('wave', 1.6)); to(a, act('sit', 6)); to(b, act('sit', 6)); break
    }
    case 'prank': come(a, side(a) > 0 ? ledge.x0 : ledge.x1, 1.6); to(a, act('peek', 2.6)); to(b, act('read', 4)); meet('hid'); to(a, { do: 'walk', x: b.x - side(a) * gap * 0.8, fast: 3.4 }, { do: 'cheer', s: 1 }); to(b, { do: 'wait', s: 0.5 }, act('startle', 1.1), act('embarrassed', 2.2)); say(); break
    case 'photobomb': {
      const c = cast[2]
      if (!c) return false
      together(); to(a, act('wave', 2, a)); to(b, act('wave', 2, b)); come(c, mid, 3.2); to(c, { do: 'cheer', s: 1.6 }); to(a, { do: 'call', run: () => put('note', { x: mid, y: foot - a.size * 1.1 }, 1.4) }); say(); to(c, act('twirl', 2)); break
    }
    case 'trade': together(); say(); pair('handshake', .94); meet('swap'); to(a, { do: 'call', run: () => put('gift', { x: at(a), y: foot - a.size * 0.5 }, 1.3, { x: at(b), y: foot - b.size * 0.5 }) }, act('stretch', 1.4, a)); to(b, act('stretch', 1.4, b)); to(a, act('look', 1.4)); to(b, { do: 'cheer', s: 1.4 }); break
    case 'fish': come(a, ledge.x1, 1); to(a, act('sit', 13)); come(b, ledge.x1 - gap, 1); to(b, { do: 'wait', s: 1 }); say(); to(b, act('look', 3, b)); to(b, act('sit', 5)); to(a, { do: 'call', run: () => put('fish', { x: a.x + 14, y: foot }, 1.6, { x: a.x, y: foot - a.size }) }, { do: 'cheer', s: 2 }); to(b, { do: 'cheer', s: 1.5 }); break
    case 'work': for (const [i, m] of cast.entries()) { come(m, Math.min(ledge.x1, Math.max(ledge.x0, mid + (i - (cast.length - 1) / 2) * gap * 1.1))); to(m, { do: 'face', to: i % 2 ? -0.6 : 0.6 }) } meet('desk'); to(a, { do: 'call', run: () => put('desk', { x: mid, y: foot }, 16) }); say(); for (const m of cast) to(m, act('read', 9 + rand() * 5)); break
    case 'dance': for (const [i, m] of cast.entries()) come(m, Math.min(ledge.x1, Math.max(ledge.x0, mid + (i - (cast.length - 1) / 2) * gap))); meet('floor'); say(); meet('beat'); for (const m of cast) to(m, act('dance', 7), act('twirl', 2.8)); break
    case 'nap': for (const [i, m] of cast.entries()) { come(m, Math.min(ledge.x1, Math.max(ledge.x0, mid + (i - (cast.length - 1) / 2) * gap * 0.8)), 0.8); to(m, act('sleepy', 3 + i)) } say(); for (const m of cast) to(m, act('snore', 5.2), { do: 'sleep', s: 16 }, act('wakeup', 2.4)); break
    case 'party': for (const [i, m] of cast.entries()) { come(m, Math.min(ledge.x1, Math.max(ledge.x0, mid + (i - (cast.length - 1) / 2) * gap)), 3); to(m, { do: 'cheer', s: 2.6 }, act(i % 2 ? 'twirl' : 'gaming', 3.2)) } to(a, { do: 'call', run: () => put('confetti', { x: mid, y: foot }, 2) }); break
  }
  for (const [m, l] of list) { m.todo = l; m.t = 0; m.from = null; m.says = null; m.scene = tone }
  return true
}
