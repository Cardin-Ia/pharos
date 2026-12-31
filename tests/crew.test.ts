// @vitest-environment happy-dom
import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { accept, planDay, propose, splitTask, think, today, undoEntry } from '../src/crew/jobs'
import { dropOnClock, edgeTrip, glide, newMate, step, type Ledge, type Mate } from '../src/crew/move'
import { choose, play, SCENES, type Tone } from '../src/crew/scenes'
import { BANTER } from '../src/crew/banter'
import { bond, crew, jobOf, matesOf, useCrew } from '../src/crew/state'
import { useData } from '../src/store/data'
import { usePlans } from '../src/today/plan'
import { buildDay } from '../src/today/day'

const deck: Ledge = { id: 'deck', x0: 60, x1: 1300, y: 800 }, top: Ledge = { id: 'a', x0: 200, x1: 700, y: 420 }
const dayOf = (now: number) => buildDay({ day: now, now, events: [], tasks: [], deadlines: [], dates: [], reminders: [], focusLog: [], plans: usePlans.getState().plans, timer: null })
const run = (all: Mate[], s: number, calm = false) => { const meet = new Map(); for (let i = 0; i < s * 30; i++) for (const m of all) step(m, 1 / 30, { calm, meet, ledges: [deck, top], floor: 800, wide: 1360, speed: 66 }) }

describe('the crew', () => {
  it('plays every scene to its end, and everybody stands on something after it', () => {
    for (const tone of Object.keys(SCENES) as Tone[]) {
      const all = (['gus', 'pinch', 'rusty'] as const).map((id, i) => newMate(id, 300 + i * 160, i === 2 ? top : deck, 110))
      const cast = ['photobomb', 'work', 'dance', 'nap', 'party'].includes(tone) ? all : all.slice(0, 2)
      expect(play(tone, cast, { ledge: deck, ledges: [deck, top], put: () => {}, rand: Math.random, talk: BANTER, chatty: true }), tone).toBe(true)
      run(all, 90)
      for (const m of cast) { expect(m.todo, `${tone} ${m.id}`).toEqual([]); expect(m.scene).toBeNull(); expect(m.y).toBe(m.on!.y); expect(m.x).toBeGreaterThanOrEqual(m.on!.x0 - 1); expect(m.x).toBeLessThanOrEqual(m.on!.x1 + 1) }
    }
  })
  it('keeps a mate dropped below the top of dashboard digits seated there', () => {
    const m = newMate('gus', 400, deck, 110)
    const clock = { id: 'clock:dashboard:0', x0: 420, x1: 480, y: 310, clock: true }
    m.b.mood = 'dragged'
    m.y = 390
    expect(dropOnClock(m, [deck, clock], 400, 355)).toBe(true)
    run([m], 10)
    expect(m.on).toBe(clock)
    expect([m.x, m.y, m.b.act]).toEqual([420, 310, 'sit'])
    expect(dropOnClock(m, [clock], 700, 355)).toBe(false)
  })
  it('lands on what is below it when it is thrown', () => {
    const m = newMate('gus', 400, deck, 110)
    Object.assign(m, { y: 200, on: null, v: { x: 60, y: -200 } }); run([m], 6)
    expect(m.on?.id).toBe('a'); expect(m.y).toBe(420); expect(m.v).toBeNull()
  })
  it('stays inside the screen, skips hang ledges, sits on clock ledges, and stops cleanly with reduced motion', () => {
    const hang: Ledge = { id: 'bar', x0: 0, x1: 1360, y: 150, hang: true }
    const clk: Ledge = { id: 'clock:minimal:0', x0: 300, x1: 600, y: 360, clock: true }
    const meet = new Map()
    const m = newMate('gus', 40, deck, 110)
    Object.assign(m, { y: 120, on: null, v: { x: -600, y: -500 } })
    let maxThud = 0
    for (let i = 0; i < 180; i++) {
      step(m, 1 / 60, { calm: false, meet, ledges: [deck, hang, clk], floor: 800, wide: 1360, speed: 66 })
      expect(m.x).toBeGreaterThanOrEqual(37)
      expect(m.x).toBeLessThanOrEqual(1360 - 37)
      expect(m.y).toBeGreaterThanOrEqual(80)
      maxThud = Math.max(maxThud, m.b.thud)
    }
    expect(maxThud).toBeGreaterThan(0.3)

    const sitter = newMate('pinch', 420, deck, 110)
    Object.assign(sitter, { y: 240, on: null, v: { x: 0, y: 0 } })
    for (let i = 0; i < 120; i++) step(sitter, 1 / 60, { calm: false, meet, ledges: [deck, hang, clk], floor: 800, wide: 1360, speed: 66 })
    expect(sitter.on?.id).toBe('clock:minimal:0'); expect(sitter.b.act).toBe('sit')

    const calmMate = newMate('mochi', 420, deck, 110)
    Object.assign(calmMate, { y: 200, on: null, v: { x: 400, y: -300 } })
    step(calmMate, 1 / 60, { calm: true, meet, ledges: [deck, hang, clk], floor: 800, wide: 1360, speed: 66 })
    expect(calmMate.y).toBe(360); expect(calmMate.v).toBeNull(); expect(calmMate.b.thud).toBe(0)
  })
  it('keeps out of mischief when asked to, and only works while you focus', () => {
    const o = { bond: 'pranks', mischief: 'off', music: false, night: false, focus: false, recent: [], count: 3 } as const
    for (let i = 0; i < 300; i++) expect(['tease', 'prank', 'photobomb', 'fight']).not.toContain(choose(Math.random, { ...o, recent: [] }))
    for (let i = 0; i < 50; i++) expect(['work', 'nap']).toContain(choose(Math.random, { ...o, recent: [], focus: true }))
  })
  it('keeps the same roles on fog watch in either order and plays silently too', () => {
    expect(bond({ past: {} }, 'wick', 'wisp').kind).toBe('best')
    expect(bond({ past: {} }, 'wisp', 'gus').kind).toBe('pranks')
    expect(bond({ past: {} }, 'bob', 'wisp').kind).toBe('friends')
    for (const reverse of [false, true]) for (const chatty of [true, false]) {
      const ghost = newMate('wisp', 300, deck, 110), lamp = newMate('wick', 500, deck, 110)
      const cast = reverse ? [lamp, ghost] : [ghost, lamp]
      expect(play('chat', cast, { ledge: deck, ledges: [deck], put: () => {}, rand: () => 0, talk: BANTER, chatty })).toBe(true)
      expect(ghost.todo).toContainEqual(expect.objectContaining({ act: 'listen' }))
      expect(ghost.todo.some(s => s.do === 'say' && s.text === 'Two rings from the fog.')).toBe(chatty)
      expect(lamp.todo.some(s => s.do === 'say' && s.text === 'I see a little boat.')).toBe(chatty)
      run(cast, 45)
      for (const m of cast) expect(m.scene).toBeNull()
    }
  })
  it('gets to know each other', () => {
    expect(bond({ past: {} }, 'gus', 'pinch').kind).toBe('pranks'); expect(bond({ past: {} }, 'nova', 'bob').kind).toBe('new')
    expect(bond({ past: { 'bob+nova': { chat: 20 } } }, 'nova', 'bob').kind).toBe('best'); expect(bond({ past: { 'bob+nova': { race: 9, chat: 2 } } }, 'nova', 'bob').kind).toBe('rivals')
  })
  it('puts up with saved things it does not know', () => {
    const s = { ...crew(), mates: ['gus', 'gus', 'nobody', 'wick'] as never, one: { gus: { job: 'pirate' as never } } }
    expect(matesOf(s, 'wick')).toEqual(['gus']); expect(jobOf(s, 'gus')).toBe('signals')
  })
})

describe('their jobs', () => {
  beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(new Date(2026, 5, 10, 10, 0)); useData.setState({ tasks: [], deadlines: [], reminders: [], timer: null }); usePlans.setState({ plans: [] }); useCrew.setState({ log: [] }); today.day = dayOf })
  it('changes nothing before a yes, and puts back only what is still as it left it', () => {
    const d = useData.getState(), was = new Date(2026, 5, 8).getTime(), a = d.addTask('Call home', was, true), b = d.addTask('Water plants', was, true)
    const idea = think('tasks')!, id = propose('pinch', 'tasks', idea)!
    expect(useData.getState().tasks.every((t) => t.due === was)).toBe(true)
    accept(id)
    const now = new Date(2026, 5, 10).getTime(), due = (x: string) => useData.getState().tasks.find((t) => t.id === x)!.due
    expect([due(a), due(b)]).toEqual([now, now])
    d.editTask(b, { due: now + 86400e3 }); undoEntry(id)
    expect([due(a), due(b)]).toEqual([was, now + 86400e3]); expect(crew().log[0]!.state).toBe('undone')
  })
  it('plans around what is there, and not a day that is over', () => {
    const now = Date.now(), H = 3600e3, day = buildDay({ day: now, now, events: [{ uid: 'e', title: 'Class', start: now, end: now + 2 * H, allDay: false }], tasks: [], deadlines: [], dates: [], reminders: [], focusLog: [], plans: [], timer: null })
    const blocks = planDay(day, now, [{ label: 'A', minutes: 50 }, { label: 'B', minutes: 25 }], now + 11 * H)
    expect(blocks[0]!.at).toBeGreaterThanOrEqual(now + 2 * H); expect(blocks[1]!.at).toBeGreaterThanOrEqual(blocks[0]!.at + 50 * 60e3)
    useData.getState().addTask('Essay'); const id = propose('wick', 'day', think('day', now, true)!)!
    vi.setSystemTime(new Date(2026, 5, 11, 10, 0)); accept(id)
    expect(usePlans.getState().plans).toEqual([]); expect(crew().log[0]!.state).toBe('failed')
  })
  it('does not put a new idea behind an old Yes', () => {
    const one = propose('gus', 'tasks', { key: 'a', text: 'One?', offer: { do: 'task', title: 'One' } }), two = propose('gus', 'tasks', { key: 'b', text: 'Two?', offer: { do: 'task', title: 'Two' } })
    accept(one!); expect(two).not.toBe(one); expect(useData.getState().tasks).toEqual([])
  })
  it('cuts a task where it says and', () => { expect(splitTask('buy milk, call mum and book train')).toEqual(['Buy milk', 'Call mum', 'Book train']); expect(splitTask('Write essay')).toHaveLength(3) })
})

import { due, recall } from '../src/crew/rhythm'
import { draftReply } from '../src/widgets/Reply'
import { dayKey } from '../src/core/numbers'

it('checks a scheduled job only in its chosen local minute and once that day', () => {
  const now = new Date(2026, 1, 3, 9, 10, 30)
  const h = { time: '09:10', days: [now.getDay()] }
  expect(due(h, +now)).toBe(true)
  expect(due({ ...h, last: dayKey(now) }, +now)).toBe(false)
  expect(due({ ...h, days: [] }, +now)).toBe(false)
  expect(due(h, +now + 60000)).toBe(false)
})

it('remembers activity separately and recovers energy while away', () => {
  const s = { one: { pip: { memory: { at: 0, tone: 'race' as const, energy: 0.1 } } }, log: [] }
  expect(recall(s, 'pip', 0).mood).toBe('Sleepy')
  expect(recall(s, 'pip', 1800000).energy).toBe(1)
  expect(recall(s, 'gus', 0).favorite).toBe('prank')
})

it('writes a local reply without using an address as a greeting', () => {
  expect(draftReply({ from: 'Sam Doe', subject: 'Re: Picnic' }, 'acknowledge')).toContain('Hi Sam,\n\nThanks for getting in touch about “Picnic”')
  expect(draftReply({ from: 'sender@example.com', subject: 'Test' }, 'details')).toMatch(/^Hello,/)
})

import { gait, walk } from '../src/buddies/gait'
import { performShow, shows } from '../src/crew/perform'
import { ACTS } from '../src/buddies/brain'

it('gives each character its own walk with no movement at rest', () => {
  expect(new Set(Object.values(gait).map((x) => x.join())).size).toBe(17)
  for (const id of Object.keys(gait) as (keyof typeof gait)[]) {
    expect(walk(id, 0.25, 0).lift).toBe(0)
    expect(walk(id, 0.25, 1).lift).toBeGreaterThan(0)
  }
})

it('uses short playable beats for performances and matches the tool', () => {
  const seen = new Set<string>()
  for (const beats of Object.values(shows)) {
    seen.add(JSON.stringify(beats))
    for (const [act, duration] of beats) { expect(ACTS[act]).toBeDefined(); expect(duration).toBeGreaterThan(0) }
  }
  expect(seen.size).toBe(Object.keys(shows).length)
  expect(performShow('headphones', () => 0)[0]).toMatchObject({ act: 'listen' })
  expect(performShow('rod', () => 0)[0]).toMatchObject({ act: 'sit' })
})

it('uses the same open edge to climb and slide and skips blocked sides', () => {
  const card = { ...top, edges: [top.x0, top.x1] }
  expect(edgeTrip(deck, card, 620)).toEqual([{ do: 'walk', x: top.x1 }, { do: 'climb', to: card }])
  expect(edgeTrip(card, deck, 230)).toEqual([{ do: 'walk', x: top.x0 }, { do: 'slide', to: deck }])
  expect(edgeTrip({ ...deck, x0: 300, x1: 600 }, card, 450)).toBeNull()
})

import { clearSpot, freeOn, lane, roomOf } from '../src/crew/places'

describe('when the page scrolls', () => {
  it('glides after its card, at most 30 px in a frame, and is there about 200 ms later', () => {
    let y = 500, off = 0, most = 0, seen = y
    const frame = (by = 0, dt = 1 / 60) => { y -= by; off += by; off = glide(0, off, dt)[1]; most = Math.max(most, Math.abs(y + off - seen)); seen = y + off }
    frame(100); for (let i = 0; i < 12; i++) frame()
    expect(Math.abs(off)).toBeLessThan(5)
    // A hard spin of the wheel, also on a slow machine.
    for (let i = 0; i < 40; i++) frame(i % 3 ? 0 : 120, i % 2 ? 1 / 60 : 1 / 12)
    for (let i = 0; i < 90; i++) frame()
    expect(most).toBeLessThanOrEqual(30); expect(seen).toBe(y)
  })
})

describe('where they stand', () => {
  const gap = 80, floor: Ledge = { id: 'deck', x0: 55, x1: 1305, y: 890 }
  const at = (x: number, on = deck) => newMate('gus', x, on, 110)
  it('goes to the nearest clear place, away from the others and the main buddy', () => {
    expect(clearSpot([deck, top], 400, 450, [], floor)).toEqual({ to: top, x: 400 })
    const next = clearSpot([deck, top], 400, 420, [roomOf(at(420, top), gap)], floor)
    expect(next).toEqual({ to: top, x: 340 })
    const lead = { left: 100, right: 800, top: 300, bottom: 500 }
    const away = clearSpot([deck, top], 400, 420, [lead], floor); expect(away).toEqual({ to: deck, x: 400 })
  })
  it('falls back to one spot on the floor, and never to nowhere', () => {
    expect(clearSpot([], 400, 420, [], floor)).toEqual({ to: { ...floor, x0: 400, x1: 400 }, x: 400 })
    const bar: Ledge = { id: 'bar', x0: 0, x1: 1300, y: 160, hang: true }
    expect(clearSpot([bar], 400, 160, [], floor).to.id).toBe('deck')
    expect(clearSpot([], 400, 420, [roomOf(at(400, floor), gap)], floor).x).toBe(320)
    const full = { left: -1, right: 2000, top: 0, bottom: 2000 }
    expect(clearSpot([deck], 400, 800, [full], floor).x).toBe(400)
  })
  it('walks only as far as the next one, so two after the pointer stop apart', () => {
    const a = at(200), b = at(900), to = (m: Mate, o: Mate) => { const [x0, x1] = lane(deck, m.x, [roomOf(o, gap)]); return Math.min(x1, Math.max(x0, 600)) }
    a.todo = [{ do: 'walk', x: to(a, b) }]; b.todo = [{ do: 'walk', x: to(b, a) }]
    run([a, b], 20)
    expect(a.x).toBe(600); expect(b.x).toBe(680)
    expect(lane(deck, 300, [roomOf(at(310), gap)])).toEqual([deck.x0, 230])
  })
  it('leaves somebody on another level out of it, and says when a ledge is full', () => {
    expect(freeOn(deck, 420, [roomOf(at(420, top), gap)])).toBe(420)
    expect(freeOn({ ...top, x1: 260 }, 230, [roomOf(at(230, top), gap)])).toBeNull()
  })
})

import { company, GREET_EVERY, join, newCompany, type Lead } from '../src/crew/lead'

describe('the main buddy among the crew', () => {
  const set = (rand = () => 0.1) => {
    const did: string[] = [], now = { t: 20_000, free: true, cut: false, open: true }, c = newCompany(0)
    const lead: Lead = { id: 'wick', free: () => now.free, cut: () => now.cut, play: (act, _s, face, why) => did.push(`${why} ${act} ${face}`), say: (t) => did.push(t), stop: () => did.push('stop') }
    const m = newMate('gus', 400, deck, 100); m.todo = [{ do: 'walk', x: 900 }]; m.b.mood = 'walk'
    const met: string[] = [], look = (mates = [m], quiet = false) => company(c, { lead, at: { left: 200, width: 200, bottom: deck.y, height: 200 }, mates, now: now.t, open: () => now.open, rand, name: () => 'Gus', quiet, met: (tone, x) => met.push(`${tone} ${x.id}`) })
    return { did, now, c, lead, m, met, look }
  }
  it('waves at somebody who walks past, who waves back and walks on, and then not for minutes', () => {
    const { did, now, m, look } = set(); look()
    expect(did).toEqual(['greet wave 1', 'Hey, Gus.']); expect(m.todo.map((s) => s.do)).toEqual(['act', 'walk'])
    m.todo.shift(); now.t += 8000; look(); expect(did.pop()).toBe('stop')
    now.t += GREET_EVERY - 9000; look(); expect(did).toHaveLength(2)
    now.t += 1000; look(); expect(did).toHaveLength(4)
  })
  it('says nothing when chatter is off', () => { const { did, m, look } = set(); look([m], true); expect(did).toEqual(['greet wave 1']) })
  it('leaves everybody alone who is far away, in a scene or standing', () => {
    const { did, m, look } = set()
    m.x = 900; look(); m.x = 400; m.scene = 'race'; look(); m.scene = null; m.b.mood = 'idle'; look(); m.b.mood = 'walk'; m.y = 100; look()
    expect(did).toEqual([])
  })
  it('does nothing at a bad moment, and stops when one begins', () => {
    const { did, now, look } = set()
    now.open = false; look(); now.open = true; now.free = false; look(); expect(did).toEqual([])
    now.free = true; look(); now.open = false; look(); expect(did.at(-1)).toBe('stop')
  })
  it('joins at most one scene in five', () => {
    const { c, lead, m } = set(); let n = 0
    for (let i = 0; i < 50; i++) { join(c, 'dance', [m], { lead, open: () => true, rand: () => 0 }); if (c.scene) { n++; c.scene = null } }
    expect(n).toBe(10)
    for (let i = 0; i < 9; i++) join(c, 'fight', [m], { lead, open: () => true, rand: () => 0 })
    expect(c.scene).toBeNull()
  })
  it('begins with the others, ends with them, and an alert ends it for all of them', () => {
    for (const how of ['over', 'cut'] as const) {
      const { c, did, now, lead, m, met, look } = set(); c.since = 4; m.scene = 'dance'
      join(c, 'dance', [m], { lead, open: () => true, rand: () => 0 }); look(); expect(did).toEqual([])
      m.b.mood = 'act'; look(); look(); expect(did).toEqual(['scene dance 1']); expect(met).toEqual(['dance gus'])
      if (how === 'over') m.scene = null; else now.cut = true
      look(); expect(did.at(-1)).toBe('stop'); expect(c.scene).toBeNull(); expect(m.scene).toBeNull()
      if (how === 'cut') expect(m.todo).toEqual([])
    }
  })
})
