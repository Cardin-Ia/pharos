import { CELLS } from '../buddies/clips'
import { performShow } from './perform'
import { daylight, hourNow } from '../backgrounds/daylight'
import { recall } from './rhythm'
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useDetail } from '../app/theme'
import { canDraw } from '../backgrounds/can'
import { Safe } from '../backgrounds/Backdrop'
import { pace } from '../backgrounds/pace'
import { dayPart } from '../buddies/mind'
import { quietNow } from '../core/notify'
import { nowOn } from '../engine/player'
import { surfaceSeats, windowSeats } from '../core/roam'
import { fidget, gentleThrow, perform, type Room } from '../buddies/brain'
import { hushed } from '../buddies/habits'
import { BUDDIES } from '../buddies/list'
import { pieces, taken } from '../buddies/page'
import { feel } from '../buddies/pose'
import { BODY_IN, FEET, type Box } from '../buddies/space'
import Sprite from '../buddies/Sprite'
import { useData } from '../store/data'
import { useQuality } from '../store/quality'
import { settings, useSettings, type BuddyId } from '../store/settings'
import { useUi } from '../store/ui'
import { useDays } from '../today/useDay'
import { BANTER } from './banter'
import { accept, decline, propose, think, today } from './jobs'
import { company, join, leader, newCompany } from './lead'
import { playNow, tell, useNowCrew } from './live'
import { MateCard } from './MateCard'
import { dropOnClock, edgeTrip, glide, idle, newMate, step, stop, type Ledge, type Mate, type Meet } from './move'
import { again, clearSpot, clockSize, freeOn, gestureRoom, lane, ledgesOf, roomOf } from './places'
import { choose, play, type Thing, type Tone } from './scenes'
import { bond, crew, jobOf, JOBS, lived, putOne, wearOf, matesOf, roomFor, useCrew, WAYS, waysOf } from './state'
import { useWorld } from '../world/now'
import type { Live } from './Stage3d'
import './crew.css'

const Stage3d = lazy(() => import('./Stage3d'))
const nameOf = (id: BuddyId) => crew().one[id]?.nick || BUDDIES.find((b) => b.id === id)!.name
interface Prop { n: number; thing: Thing; at: { x: number; y: number }; to?: { x: number; y: number }; s: number }
const FACE: Record<Exclude<Thing, 'dust' | 'confetti' | 'desk'>, string> = { ball: 'ball', snowman: 'snow', gift: 'gift', hat: 'hat', note: 'photo', fish: 'fish', steps: 'steps' }
let count = 0

/** Everybody besides the main buddy. They walk along the floor and the tops of the widgets, and now and then something happens between them. */
const SHY: BuddyId[] = ['mochi', 'bob', 'pearl', 'barnaby', 'pebble', 'wisp']
export function Crew({ perched = false, surface = false, limit = 7 }: { perched?: boolean; surface?: boolean; limit?: number }) {
  const main = useSettings((s) => s.buddy.id), scale = useSettings((s) => s.buddy.size)
  const mates = useCrew((s) => s.mates), log = useCrew((s) => s.log)
  const editing = useUi((s) => s.editing)
  const { depth, calm, low } = useDetail('buddyDetail')
  const q = useQuality()
  const [wide, setWide] = useState(innerWidth)
  useEffect(() => { const f = () => setWide(innerWidth); addEventListener('resize', f); return () => removeEventListener('resize', f) }, [])
  const here = useMemo(() => {
    const others = matesOf({ mates }, main)
    return surface ? [main, ...others].slice(0, limit) : others.slice(0, Math.min(limit, roomFor(wide)))
  }, [mates, main, wide, limit, surface])
  const size = surface ? CELLS * 2 : Math.round((wide < 700 ? 76 : 122) * Math.min(1.4, scale))
  const ledges = useRef<Ledge[]>([]), meet = useRef<Meet>(new Map())
  const steps = useRef(new Map<BuddyId, number>())
  /** Where each one was last drawn, and how far that is from where it really is. */
  const drawn = useRef(new Map<BuddyId, { x: number; y: number; dx: number; dy: number }>())
  const dom = useRef(new Map<BuddyId, HTMLDivElement>())
  const said = useRef(new Map<BuddyId, HTMLParagraphElement>())
  const [props, setProps] = useState<Prop[]>([])
  const kept = useRef(new Map<BuddyId, Live>())
  const all = useMemo(() => here.map((id, i): Live => {
    const was = kept.current.get(id)
    if (was) { was.m.size = size; return was }
    const x = innerWidth * (0.12 + (0.76 * (i + 0.5)) / here.length)
    const l = { m: newMate(id, x, { id: 'deck', x0: 0, x1: innerWidth, y: innerHeight - 8 }, size), canvas: null, cell: { current: 0 }, drawn: 0 }
    l.m.energy = recall(crew(), id, Date.now()).energy
    kept.current.set(id, l)
    return l
  }), [here, size])
  useEffect(() => { for (const id of kept.current.keys()) if (!here.includes(id)) { kept.current.delete(id); drawn.current.delete(id) } useNowCrew.setState({ here }) }, [here])
  useEffect(() => () => useNowCrew.setState({ here: [], menu: null }), [])

  const clock = useRef({ look: 0, main: 0, scene: 14, think: 20, scroll: scrollY, rest: 0, meet: 0, company: newCompany(performance.now()), recent: [] as Tone[], off: true, busy: false, quiet: false, night: false, music: false })
  // Keep a map of readable areas even between ledges, when a buddy is in the air.
  const obstacles = useRef<ReturnType<typeof pieces>>([])
  const refresh = useRef(true)
  useEffect(() => {
    const dirty = () => { refresh.current = true }
    const observer = new MutationObserver((changes) => {
      if (changes.some(({ target }) => !(target instanceof Element ? target : target.parentElement)?.closest('.crew, .buddy, .scene'))) dirty()
    })
    observer.observe(document.body, { subtree: true, childList: true, characterData: true })
    addEventListener('scroll', dirty, true)
    addEventListener('resize', dirty)
    return () => { observer.disconnect(); removeEventListener('scroll', dirty, true); removeEventListener('resize', dirty) }
  }, [])
  const pointer = useRef({ x: innerWidth / 2, y: innerHeight / 2, at: 0, fast: 0 })
  useEffect(() => { const f = (e: PointerEvent) => { const p = pointer.current, now = performance.now(), v = Math.hypot(e.clientX - p.x, e.clientY - p.y) / Math.max(8, now - p.at); pointer.current = { x: e.clientX, y: e.clientY, at: now, fast: p.fast * 0.7 + v * 0.3 } }; addEventListener('pointermove', f, { passive: true }); return () => removeEventListener('pointermove', f) }, [])
  const put = useCallback((thing: Thing, at: Prop['at'], s: number, to?: Prop['at']) => { const n = ++count; setProps((l) => [...l.slice(-15), { n, thing, at, to, s }]); setTimeout(() => setProps((l) => l.filter((p) => p.n !== n)), s * 1000) }, [])
  const floor = () => { const bar = document.querySelector('.phone-bar, .edit-bar')?.getBoundingClientRect(); return (bar?.height ? bar.top : innerHeight) - 5 }

  const begin = useCallback((tone: Tone, cast: Mate[]): boolean => {
    if (cast.length < 2) return false
    // A request can arrive just after a rotation, before the next placement pass.
    // Paired gestures need both partners on the same clear span.
    const size = cast[0]!.size
    const paired = ['catch', 'fight', 'trade', 'chat'].includes(tone)
    if (paired) ledges.current = ledgesOf({ width: document.documentElement.clientWidth, ground: floor(), size })
    const on = paired ? [] : cast.map((m) => m.on).filter((l): l is Ledge => !!l).sort((a, b) => b.x1 - b.x0 - (a.x1 - a.x0))
    const c = clock.current, w = { ...WAYS, ...crew().ways }
    // Pixel canvases round to whole device pixels. Hands meet at the drawn width.
    const drawnSize = (kept.current.get(cast[0]!.id)?.cell.current ?? 0) * CELLS || size
    for (const ledge of [...on, ...[...ledges.current].sort((a, b) => b.x1 - b.x0 - (a.x1 - a.x0)).slice(0, 2)]) {
      if (![...kept.current.values()].some((l) => l.m.scene)) meet.current.clear()
      if (!play(tone, cast, { drawnSize, ledge, ledges: ledges.current, put, rand: Math.random, talk: BANTER, bond: bond(crew(), cast[0]!.id, cast[1]!.id).kind, chatty: w.chatter !== 'silent' && !c.quiet && !c.busy })) continue
      c.recent = [tone, ...c.recent].slice(0, 9)
      for (const m of cast) {
        m.energy = Math.min(1, Math.max(0, m.energy + (tone === 'nap' ? 0.55 : tone === 'sunset' ? 0.2 : ['race', 'tag', 'fight'].includes(tone) ? -0.22 : -0.06)))
        putOne(m.id, { memory: { at: Date.now(), tone, energy: m.energy } })
      }
      lived(cast[0]!.id, cast[1]!.id, tone)
      useNowCrew.setState({ scene: tone })
      return true
    }
    return false
  }, [put])

  const turn = useCallback((dt: number) => {
    const c = clock.current, w = { ...WAYS, ...crew().ways }, list = [...kept.current.values()].map((l) => l.m)
    const carrier = document.querySelector<HTMLElement>('.buddy'), lead = carrier?.getBoundingClientRect(), gap = size * 0.72, ground = floor()
    // The native overlay moves with the window. Keep each seat fixed inside
    // it, without starting walks or scenes, and yield to the signal card.
    if (perched || surface) {
      const busy = useData.getState().timer
      const edge = surface && document.querySelector('.island, .dock')?.getBoundingClientRect()
      const spots = surface ? surfaceSeats(edge || { x: 0, y: innerHeight, width: innerWidth }, list.length, FEET) : []
      const hide = (!surface && (!lead?.width || !lead.height || carrier?.querySelector('.buddy-card > *'))) ||
        (busy?.kind === 'work' && busy.endsAt && w.focus === 'hide')
      const seats = hide || !lead ? [] : windowSeats(innerWidth, size, list.length, lead)
      for (const m of list) {
        const el = dom.current.get(m.id)
        if (!el) continue
        const spot = spots.shift()
        const left = surface ? (hide && m.id !== main ? undefined : spot?.x) : carrier?.dataset.carrier === m.id ? undefined : seats.shift()
        const gone = left === undefined ? '1' : ''
        if (el.dataset.gone !== gone) el.dataset.gone = gone
        if (left === undefined) continue
        if (m.b.act !== 'sit') perform(m.b, 'sit')
        m.b.age += dt
        m.pose.id = m.id
        feel(m.pose, m.b, dt, calm, { x: 0, y: 0 })
        const top = spot?.y ?? ground - size * FEET
        m.x = left + (spot?.width ?? size) / 2
        m.y = spot ? top + spot.height * FEET : ground
        el.style.transform = `translate3d(${left}px, ${top}px, 0) scale(${spot ? spot.width / size : 1})`
      }
      return
    }
    /** Where this one should not stand: next to the others, or in front of the main buddy. */
    const blocks = (m: Mate): Box[] => [...list.filter((o) => o !== m && o.b.mood !== 'dragged' && !o.v && !o.on?.hang).map((o) => roomOf(o, gap)),
      ...(lead?.width ? [{ left: lead.left + lead.width * 0.16 - size * 0.3 - 6, right: lead.right - lead.width * 0.16 + size * 0.3 + 6, top: lead.top + lead.height * 0.1, bottom: lead.bottom + size * 0.7 }] : [])]
    const clear = (m: Mate) => clearSpot(ledges.current, m.x, m.y, blocks(m), { id: 'deck', x0: size / 2, x1: innerWidth - size / 2, y: ground })
    /** Off to the nearest clear place, unless this is it. */
    const settle = (m: Mate, fast = 1) => {
      // It sets off from where it is seen.
      const d = drawn.current.get(m.id)
      if (d && Math.hypot(d.x - m.x, d.y - m.y) > 8) { m.x = d.x; m.y = d.y; d.dx = d.dy = 0 }
      const { to, x } = clear(m)
      if (Math.abs(x - m.x) < 4 && Math.abs(to.y - m.y) < 4) { m.on = to; return }
      stop(m)
      m.todo = [to.id === m.on?.id && Math.abs(to.y - m.y) < 4 && to.x1 > to.x0 ? { do: 'walk', x, fast } : { do: 'leap', x, to }]
    }
    /** A moment for the main buddy to play along. Looked up now, since a dialog or a timer can begin at any time. */
    const open = () => { const s = settings(), t = useData.getState().timer; return !calm && !q.still && w.social !== 'off' && !(t?.kind === 'work' && t.endsAt) && !hushed(s, Date.now()) && !quietNow(s, new Date()) && !taken() }
    if ((c.meet -= dt) <= 0) {
      c.meet = 0.15
      company(c.company, { lead: leader.now, at: lead, mates: c.off || c.rest > 0 ? [] : list, now: performance.now(), open, rand: Math.random, name: nameOf, quiet: w.chatter === 'silent' || settings().talk.chat === 'quiet',
        met: (tone, m) => { if (leader.now && leader.now.id !== m.id) lived(leader.now.id, m.id, tone) } })
    }
    // A widget that scrolls takes along whoever stands on it.
    const moved = scrollY - c.scroll
    if (moved) { c.scroll = scrollY; c.rest = 0.15; c.look = 0; for (const l of ledges.current) if (l.id !== 'deck') l.y -= moved; for (const m of list) if (m.on && m.on.id !== 'deck' && m.b.mood !== 'dragged') { m.y -= moved; if (m.from) m.from.y -= moved } }
    else c.rest = Math.max(0, c.rest - dt)
    // Nobody goes anywhere else until the page is still.
    const scrolling = c.rest > 0
    let eased = scrolling
    if (refresh.current || c.look <= dt || moved) {
      refresh.current = false
      obstacles.current = pieces({ left: 0, top: 0, right: innerWidth, bottom: innerHeight }, '[data-item], .top, .overview, .guide, .buddy-card, .minimal .clock, .minimal-next')
    }
    if ((c.look -= dt) <= 0 && !scrolling) {
      c.look = 2.4; eased = true
      const s = settings(), t = useData.getState().timer
      c.busy = t?.kind === 'work' && !!t.endsAt; c.quiet = hushed(s, Date.now()) || !!quietNow(s, new Date()); c.night = dayPart(Date.now()) === 'night'; c.music = !!nowOn()?.playing
      c.off = taken() || (c.busy && w.focus === 'hide')
      if (!c.off) {
        ledges.current = ledgesOf({ width: document.documentElement.clientWidth, ground, size })
        for (const m of list) {
          if (m.b.mood === 'dragged' || m.v) continue
          // The page may have moved since it jumped off, so it lands where that place is now.
          const s = m.todo[0]
          if (m.from && (s?.do === 'leap' || s?.do === 'climb' || s?.do === 'slide')) { const to = again(s.to, ledges.current, s.do === 'leap' ? s.x : m.x); if (to) s.to = to; else settle(m); continue }
          const same = again(m.on, ledges.current, m.x)
          if (same && m.x > same.x0 - 30 && m.x < same.x1 + 30) { m.on = same; if (m.b.mood !== 'leap' && m.b.goal === null) { m.y = same.y; m.x = Math.min(same.x1, Math.max(same.x0, m.x)) } continue }
          // What it stood on is gone or somebody needs the place, so it finds another.
          settle(m)
        }
      }
    }
    // The main buddy goes first. Whoever is in its place makes room at once.
    if (!c.off && !scrolling && (c.main -= dt) <= 0) {
      c.main = 0.2
      const r = lead
      if (r?.width) for (const m of list) {
        const near = size * 0.3, from = r.left + r.width * 0.16 - near, to = r.right - r.width * 0.16 + near
        if (m.x < from || m.x > to || m.y - size * 0.7 > r.bottom || m.y < r.top + r.height * 0.1 || m.v || m.b.mood === 'dragged' || m.b.mood === 'leap') continue
        const going = m.todo[0]?.do === 'walk' && (m.todo[0].x <= from || m.todo[0].x >= to)
        if (!going) settle(m, 3.4)
      }
      // Two that ended up in the same place: one of them moves on. Whoever is in a scene, asleep or being talked to stays.
      for (const m of list) {
        if (!m.on || m.on.hang || m.scene || m.v || m.b.mood === 'dragged' || m.b.mood === 'sleep' || useNowCrew.getState().menu === m.id || (m.todo[0] && m.todo[0].do !== 'act')) continue
        if (list.some((o) => o !== m && o.on && !o.on.hang && !o.v && o.b.mood !== 'dragged' && Math.abs(o.x - m.x) < gap - 4 && Math.abs(o.y - m.y) < gap - 4 && (o.todo[0]?.do !== 'walk' && o.todo[0]?.do !== 'leap'))) settle(m)
      }
    }
    // A pointer that rushes past gives the shy ones a fright.
    const p = pointer.current, rush = !calm && p.fast > 1.6 && performance.now() - p.at < 80
    if (rush && !c.off) for (const m of list) if (SHY.includes(m.id) && m.on && !m.on.hang && !m.scene && !m.todo.length && m.b.mood !== 'sleep' && Math.hypot(p.x - m.x, p.y - (m.y - size / 2)) < size) m.todo = [{ do: 'act', act: 'startle', s: 0.6 }, { do: 'walk', x: Math.min(m.on.x1, Math.max(m.on.x0, m.x + (Math.sign(m.x - p.x) || 1) * size * 2.2)), fast: 3.2 }]
    const sky = useWorld.getState().sky
    const speed = { still: 40, relaxed: 48, active: 66, energetic: 92 }
    const down = ground
    if (!c.off) for (const m of list) {
      const me = waysOf(crew(), m.id)
      if (!scrolling && !m.todo.length && !m.v && m.b.mood !== 'dragged' && (m.next -= dt) <= 0) {
        const r = Math.random(), l = m.on, much = { still: 0, relaxed: 0.45, active: 1, energetic: 1.7 }[me.movement] * (q.lively)
        m.next = (5 + Math.random() * 11) / Math.max(0.5, much)
        if (!l) continue
        const near = blocks(m), [from, to] = lane(l, m.x, near)
        if (l.hang) { m.todo = [{ do: 'leap', ...clear(m), high: 6 }]; continue }
        if (c.busy && w.focus === 'sleep') { m.b.mood = 'sleep'; m.b.age = 0; m.next = 30; continue }
        if (c.busy) {
          const job = jobOf(crew(), m.id)
          const work = job === 'builds' ? 'typing' : job === 'tasks' || job === 'deadlines' ? 'hammer' : job === 'notes' || job === 'day' ? 'draw' : job === 'signals' ? 'suspicious' : 'read'
          m.todo = [{ do: 'act', act: work, s: 14 }]
        }
        else if (sky && sky.snow > 0.05 && !calm && r < 0.12) { const side = m.x > (l.x0 + l.x1) / 2 ? -1 : 1, x = m.x + side * size * 0.62; if (x > l.x0 && x < l.x1) m.todo = [{ do: 'face', to: side }, { do: 'act', act: 'stretch', s: 2.4, dir: side > 0 ? 'right' : 'left' }, { do: 'call', run: () => put('snowman', { x, y: l.y }, 45) }, { do: 'cheer', s: 1.4 }] }
        else if (sky && sky.rain > 0.05 && r < 0.3) m.todo = [{ do: 'act', act: 'umbrella', s: 9 }]
        else if (!SHY.includes(m.id) && !calm && r < 0.12 * much && performance.now() - p.at < 4000 && Math.abs(p.x - m.x) < 620 && Math.abs(p.y - m.y) < 320) m.todo = [{ do: 'walk', x: Math.min(to, Math.max(from, p.x)), fast: 1.5 }, { do: 'act', act: 'look', s: 2.4, dir: 'up' }]
        else if (m.energy < 0.25 || (c.night && r < 0.3)) {
          if (!calm && !q.still && me.movement !== 'still' && r < 0.18) m.todo = [{ do: 'act', act: 'sleepwalk', s: 3.6 }, { do: 'sleep', s: 20 }]
          else if (!calm && !q.still && me.movement !== 'still' && r < 0.36) m.todo = [{ do: 'act', act: 'snore', s: 5.2 }, { do: 'sleep', s: 18 }]
          else { m.b.mood = 'sleep'; m.b.age = 0 }
          m.next = 25; m.energy = Math.min(1, m.energy + 0.6)
        }
        else if (r < 0.42 * much) { m.todo = [{ do: 'walk', x: from + Math.random() * (to - from), fast: 0.8 + Math.random() * 0.8 }]; m.energy -= 0.05 }
        else if (r < 0.66 * much) {
          const others = ledges.current.filter((n) => n.id !== l.id && Math.abs(Math.max(n.x0, Math.min(n.x1, m.x)) - m.x) < 460 && !(n.hang && (calm || c.busy)) && Math.abs(n.y - l.y) < (n.hang ? 1100 : 560) && !(n.hang && list.some((o) => o !== m && o.on?.id === n.id)) && (n.hang || freeOn(n, m.x, near) !== null))
          const bar = others.find((q) => q.hang), clockLedge = others.find((q) => q.clock), n = bar && Math.random() < 0.3 ? bar : clockLedge && Math.random() < 0.45 ? clockLedge : others[Math.floor(Math.random() * others.length)]
          if (n?.hang) { m.todo = [{ do: 'leap', x: Math.min(n.x1, Math.max(n.x0, m.x)), to: n, high: 6 }, { do: 'act', act: 'stretch', s: 5 + Math.random() * 3 }]; m.next = 0.1 }
          else if (n?.clock) {
            const x = freeOn(n, m.x, near)!
            m.todo = [{ do: 'leap', x, to: n }, { do: 'act', act: 'sit', s: 18 + Math.random() * 18 }]
            m.energy -= 0.07
          } else if (n) {
            const x = freeOn(n, m.x + (Math.random() - 0.5) * 260, near)!
            const side = !calm && Math.abs(n.y - l.y) > 120 && Math.random() < 0.5 && edgeTrip(l, n, m.x)
            m.todo = side || [{ do: 'leap', x, to: n }]
            m.energy -= 0.09
          }
        } else if (!calm && !q.still && !c.quiet && me.movement !== 'still' && Math.random() < 0.65) {
          m.todo = performShow(wearOf(crew(), m.id).tool)
        } else { const act = fidget({ width: 0, calm, rest: false, rand: Math.random, music: c.music, night: c.night } as Room); m.todo = [{ do: 'act', act: act === 'umbrella' ? 'sit' : act, s: 3 + Math.random() * 4 }]; m.energy = Math.min(1, m.energy + 0.03) }
      }
      const s = m.todo[0]?.do
      if (scrolling && !m.t && !m.v && (s === 'leap' || s === 'climb' || s === 'slide')) continue
      step(m, dt, { calm, still: me.movement === 'still', meet: meet.current, ledges: ledges.current, floor: down, wide: innerWidth, speed: speed[me.movement] })
    }
    if (!c.off && !scrolling && (c.scene -= dt) <= 0) {
      const pause = { off: 1e9, rare: 150, normal: 46, frequent: 17 }[w.social]
      c.scene = w.social === 'off' ? 30 : pause * (0.6 + Math.random() * 0.8)
      const free = list.filter((m) => m.on && !m.on.clock && !m.scene && !m.v && m.b.mood !== 'dragged' && m.b.mood !== 'sleep' && useNowCrew.getState().menu !== m.id).sort(() => Math.random() - 0.5)
      if (w.social !== 'off' && free.length > 1 && !calm && !q.still) {
        const [a, b] = free as [Mate, Mate], bondNow = bond(crew(), a.id, b.id).kind
        const light = daylight(hourNow(), sky?.sun)
        const tone = choose(Math.random, { sunset: light.evening && light.glow > 0.9, tired: a.energy < 0.25 || b.energy < 0.25,
          favorites: [a, b].map((m) => recall(crew(), m.id, Date.now()).favorite), bond: bondNow, mischief: w.mischief, music: c.music, night: c.night, focus: c.busy, recent: c.recent, count: free.length })
        const cast = tone === 'photobomb' ? free.slice(0, 3) : tone && ['work', 'dance', 'nap'].includes(tone) ? free.slice(0, 5) : [a, b]
        if (tone && begin(tone, cast)) join(c.company, tone, cast, { lead: leader.now, open, rand: Math.random })
      }
    }
    if ((c.think -= dt) <= 0) {
      c.think = 45
      if (w.help === 'proactive' && !c.quiet && !c.busy && !c.off) for (const m of list) {
        const job = jobOf(crew(), m.id), idea = job && think(job)
        if (!job || !idea?.offer || seen.has(idea.key)) continue
        seen.add(idea.key); tell(m.id, idea.text, propose(m.id, job, idea) ?? undefined); break
      }
    }
    for (const m of list) {
      const el = dom.current.get(m.id)
      if (!el) continue
      // It is drawn a little behind where it is, and waits at the edge of the screen when its card scrolls away.
      const free = m.v || m.b.mood === 'dragged', y = free || m.from || !m.on ? m.y : Math.min(ground, Math.max(size * FEET, m.y))
      const d = drawn.current.get(m.id) ?? { x: m.x, y, dx: 0, dy: 0 }
      if (eased && !free) { d.dx = d.x - m.x; d.dy = d.y - y }
      ;[d.dx, d.dy] = calm || c.off ? [0, 0] : glide(d.dx, d.dy, dt)
      d.x = m.x + d.dx; d.y = y + d.dy
      drawn.current.set(m.id, d)
      const left = d.x - size / 2, top = d.y - size * FEET
      m.pose.id = m.id
      feel(m.pose, m.b, dt, calm, { x: Math.max(-1, Math.min(1, (pointer.current.x - m.x) / 420)), y: Math.max(-1, Math.min(1, (top + size * 0.45 - pointer.current.y) / 420)) })
      el.style.transform = `translate3d(${left.toFixed(1)}px, ${top.toFixed(1)}px, 0)`
      const motion = m.pose.motion
      const crop = motion ? gestureRoom(d.x, top + size, (kept.current.get(m.id)?.cell.current ?? 0) * CELLS || size, obstacles.current) : ''
      if (el.style.getPropertyValue('--gesture-room') !== crop) el.style.setProperty('--gesture-room', crop)
      const move = m.todo[0]?.do
      const travel = !calm && (move === 'slide' || move === 'climb') ? move : ''
      if ((el.dataset.travel ?? '') !== travel) el.dataset.travel = travel
      const hang = m.on?.hang && m.b.mood === 'act' ? '1' : ''
      if ((el.dataset.hang ?? '') !== hang) el.dataset.hang = hang
      const onClock = m.on?.clock && !m.v && m.b.mood !== 'dragged' && m.b.mood !== 'fall' && m.b.mood !== 'leap' ? '1' : ''
      if (onClock) {
        el.style.transformOrigin = `50% ${FEET * 100}%`
        el.style.transform += ` scale(${clockSize(size) / size})`
      }
      if ((el.dataset.clock ?? '') !== onClock) el.dataset.clock = onClock
      if (sky && sky.snow > 0.05 && !calm && m.b.mood === 'walk' && Math.abs(m.x - (steps.current.get(m.id) ?? -99)) > size * 0.3) { steps.current.set(m.id, m.x); put('steps', { x: m.x, y: m.y }, 5) }
      const bodyBottom = onClock ? d.y - 1 : top + size * 0.94
      const overlap = lead && lead.width && left + size * 0.85 > lead.left + lead.width * 0.16 &&
        left + size * 0.15 < lead.right - lead.width * 0.16 && bodyBottom > lead.top + lead.height * 0.1 &&
        top + size * 0.1 < lead.bottom
      const blocked = obstacles.current.some((r) => left + size * 0.85 > r.left && left + size * 0.15 < r.right &&
        bodyBottom > r.top && top + size * 0.1 < r.bottom)
      const gone = c.off || carrier?.dataset.carrier === m.id ? '1' : ''
      if ((el.dataset.gone ?? '') !== gone) el.dataset.gone = gone
      // In front of something it stays in sight, on its way to a clear place, and a press goes to what is behind it.
      const under = (blocked || overlap) && m.b.mood !== 'dragged' ? '1' : ''
      if ((el.dataset.under ?? '') !== under) el.dataset.under = under
      if (el.dataset.mood !== m.b.mood) el.dataset.mood = m.b.mood
      const p = said.current.get(m.id)
      if (p) {
        if (p.textContent !== (m.says ?? '')) { p.textContent = m.says ?? ''; p.hidden = !m.says }
        if (m.says) { const w = (p.dataset.said === m.says ? 0 : (p.dataset.w = `${p.offsetWidth}`, p.dataset.said = m.says, 0)) || +p.dataset.w!, at = Math.min(innerWidth - w - 8, Math.max(8, d.x - w / 2)); p.style.left = `${at - left}px`; p.style.setProperty('--tip', `${Math.min(w - 14, Math.max(14, d.x - at))}px`) }
      }
    }
  }, [size, calm, q, begin, put, perched, surface, main])

  // Somebody asked for a scene, or finished something worth a party.
  const wish = useNowCrew((s) => s.ask), cheers = useUi((s) => s.cheer)
  useEffect(() => {
    if (surface || !wish) return
    const list = [...kept.current.values()].map((l) => l.m).filter((m) => !m.v && m.b.mood !== 'dragged'), first = list.find((m) => m.id === wish.who)
    list.forEach((m) => { if (m.b.mood === 'sleep') idle(m) })
    const cast = [...(first ? [first] : []), ...list.filter((m) => m !== first)]
    if (cast.length > 1) begin(wish.tone, ['work', 'dance', 'nap', 'party'].includes(wish.tone) ? cast : cast.slice(0, wish.tone === 'photobomb' ? 3 : 2))
  }, [wish, begin, surface])
  const known = useRef(cheers)
  useEffect(() => { if (cheers !== known.current) { known.current = cheers; if (!calm) playNow('party') } }, [cheers, calm])

  const flat = low || depth === '2d' || !canDraw()
  const still = calm
  useEffect(() => (flat ? pace((_, dt) => turn(dt)) : undefined), [flat, turn])
  const hang = (id: BuddyId) => {
    const m = kept.current.get(id)?.m
    if (!m || m.v || calm) return false
    const spot = ledgesOf({ width: document.documentElement.clientWidth, ground: floor(), size })
      .filter((l) => l.hang).sort((a, b) => (b.x1 - b.x0) - (a.x1 - a.x0))[0]
    if (!spot) return false
    stop(m)
    m.todo = [{ do: 'leap', x: (spot.x0 + spot.x1) / 2, to: spot, high: 4 }, { do: 'act', act: 'stretch', s: 6 }]
    m.next = 0
    clock.current.scene = Math.max(10, clock.current.scene)
    return true
  }
  const words = useNowCrew((s) => s.words), menu = useNowCrew((s) => s.menu)
  useEffect(() => { if (!words) return; const t = setTimeout(() => { if (useNowCrew.getState().words === words) useNowCrew.setState({ words: null }) }, words.entry ? 22_000 : 4000 + words.text.length * 45); return () => clearTimeout(t) }, [words])

  const grab = useRef<{ id: BuddyId; x: number; y: number; dx: number; dy: number; up: boolean; v: { x: number; y: number }; at: number } | null>(null)
  const nothing = useCallback(() => {}, []), seldom = useCallback(() => 0, [])
  if (editing) return null
  return (
    <>
      <div className="crew" data-surface={surface || undefined} inert={perched} data-calm={calm || undefined}>
        {!flat && <Safe><Suspense><Stage3d all={all} turn={turn} still={still} size={size} /></Suspense></Safe>}
        {props.map((p) => <span key={p.n} className="crew-thing" data-thing={p.thing} aria-hidden style={{ left: p.at.x, top: p.at.y, '--s': `${p.s}s`, '--dx': `${(p.to?.x ?? p.at.x) - p.at.x}px`, '--dy': `${(p.to?.y ?? p.at.y) - p.at.y}px`, '--size': `${size}px` } as React.CSSProperties}>{p.thing in FACE ? <i className={FACE[p.thing as keyof typeof FACE]} /> : p.thing === 'desk' ? <i className="desk" /> : Array.from({ length: p.thing === 'dust' ? 6 : 14 }, (_, i) => <i key={i} style={{ '--i': i } as React.CSSProperties} />)}</span>)}
        {all.map((l) => {
          const { m } = l, id = m.id, who = BUDDIES.find((b) => b.id === id)!, job = jobOf(crew(), id), wants = log.some((e) => e.who === id && e.state === 'offer'), told = words?.who === id ? words : null
          return (
            <div key={id} ref={(el) => { if (el) dom.current.set(id, el); else dom.current.delete(id) }} className="mate" data-mate={id} data-gone="1" style={{ width: size, height: size, '--buddy': who.color } as React.CSSProperties}>
              {flat ? <Sprite id={id} brain={{ current: m.b }} pose={m.pose} turn={nothing} least={seldom} still={still} cell={l.cell} /> : <canvas ref={(c) => { l.canvas = c; l.drawn = 0 }} aria-hidden />}
              <i className="zzz" aria-hidden><b>z</b><b>z</b><b>z</b></i>
              <p className="mate-says" hidden aria-hidden ref={(p) => { if (p) said.current.set(id, p); else said.current.delete(id) }} />
              {wants && !told && <b className="mate-wants" aria-hidden>!</b>}
              <button type="button" className="mate-touch" aria-haspopup="dialog" aria-expanded={menu === id} aria-label={`${nameOf(id)}, ${who.what}.${job ? ` ${JOBS[job].busy}.` : ''}${wants ? ' Has something for you.' : ''}`}
                onPointerDown={(e) => { if (surface || e.button) return; e.currentTarget.setPointerCapture(e.pointerId); grab.current = { id, x: e.clientX, y: e.clientY, dx: e.clientX - m.x, dy: e.clientY - m.y, up: false, v: { x: 0, y: 0 }, at: performance.now() } }}
                onPointerMove={(e) => {
                  const g = grab.current
                  if (!g || g.id !== id) return
                  if (!g.up && Math.hypot(e.clientX - g.x, e.clientY - g.y) > 6) { g.up = true; stop(m); m.v = null; m.on = null; m.b.mood = 'dragged'; m.b.age = 0 }
                  if (!g.up) return
                  const now = performance.now(), dt = Math.max(8, now - g.at) / 1000
                  const pad = Math.min(innerWidth / 2, Math.max(20, size * (0.5 - BODY_IN.left)))
                  const topPad = Math.max(20, size * (FEET - BODY_IN.top))
                  const x = Math.min(innerWidth - pad, Math.max(pad, e.clientX - g.dx))
                  const y = Math.min(floor(), Math.max(topPad, e.clientY - g.dy))
                  g.v = { x: g.v.x * 0.55 + ((x - m.x) / dt) * 0.45, y: g.v.y * 0.55 + ((y - m.y) / dt) * 0.45 }; g.at = now
                  m.b.face += (Math.sign(x - m.x || m.b.face) - m.b.face) * 0.3; m.x = x; m.y = y
                }}
                onPointerUp={(e) => {
                  const g = grab.current
                  if (g?.up) {
                    if (dropOnClock(m, ledges.current, e.clientX, e.clientY)) return
                    const old = performance.now() - g.at > 90
                    const move = waysOf(crew(), id).movement
                    const v = old ? { x: 0, y: 0 } : gentleThrow(g.v.x, g.v.y, move, calm)
                    m.b.mood = 'fall'; m.b.age = 0; m.v = v
                    if (calm) step(m, 0, { calm: true, still: true, meet: meet.current, ledges: ledges.current, floor: floor(), wide: innerWidth, speed: 0 })
                  } else grab.current = null
                }}
                onPointerCancel={() => { if (grab.current?.up) { m.b.mood = 'fall'; m.v = { x: 0, y: 0 } } grab.current = null }}
                onClick={() => { if (grab.current?.up) { grab.current = null; return } stop(m); m.todo = [{ do: 'act', act: 'wave', s: 1.6, face: 0 }]; m.next = 12; useNowCrew.setState({ menu: menu === id ? null : id, words: null }) }} />
              {told && <div className="mate-told" role="status" data-side={m.x > wide / 2 ? 'left' : 'right'}><p>{told.text}</p>{told.entry && log.some((e) => e.id === told.entry && e.state === 'offer') && <span className="btn-line"><button type="button" className="btn small main" onClick={() => { accept(told.entry!); useNowCrew.setState({ words: null }); m.todo = [{ do: 'cheer', s: 1.6 }] }}>Yes please</button><button type="button" className="btn small plain" onClick={() => { decline(told.entry!); useNowCrew.setState({ words: null }) }}>Not now</button></span>}</div>}
            </div>
          )
        })}
      </div>
      {menu && here.includes(menu) && (surface || menu !== main) && <MateCard hang={!calm && document.querySelector('.top') ? () => hang(menu) : undefined} key={menu} id={menu} at={() => { const m = kept.current.get(menu)?.m; return m ? { x: m.x, y: surface ? dom.current.get(menu)?.getBoundingClientRect().top ?? m.y : m.y - size } : { x: wide / 2, y: innerHeight / 2 } }} close={() => useNowCrew.setState({ menu: null })} />}
      <Today />
    </>
  )
}
const seen = new Set<string>()
/** Keeps the day at hand for whoever plans it. By itself, so that a new minute does not draw everybody again. */
function Today() { const { of } = useDays(); useEffect(() => { today.day = of; return () => { today.day = null } }, [of]); return null }


export default Crew
