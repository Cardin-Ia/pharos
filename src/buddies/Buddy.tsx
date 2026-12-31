import { AnimatePresence, motion } from 'motion/react'
import { lazy, Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'
import { Arrival } from '../app/Arrivals'
import { useDetail } from '../app/theme'
import { canDraw } from '../backgrounds/can'
import { Safe } from '../backgrounds/Backdrop'
import { alone } from '../backgrounds/pace'
import { heldBy } from '../core/notify'
import { leader, type Lead } from '../crew/lead'
import { useCrew, waysOf } from '../crew/state'
import { platform } from '../platform'
import { useLayout, type WidgetType } from '../store/layout'
import { useNotifs } from '../store/notifs'
import { quality } from '../store/quality'
import { settings, useSettings, type BuddyId } from '../store/settings'
import { hushed } from './habits'
import { touch } from './facts'
import { theSpeaker } from './speaker'
import { ui, useUi } from '../store/ui'
import { useArrivals } from '../ui/Beam'
import { arrive, carry, celebrate, cheer, CHEERS, chat, delivered, drop, gentleThrow, leapTo, lift, newBrain, nudge, perform, pointAt, poke, rest, step, walkTo, type Act, type Brain, type Room } from './brain'
import { BUDDIES } from './list'
import { feel, newPose } from './pose'
import { whileSeen } from './awake'
import { HushMark } from './Hush'
import { aim, headsUp, inView, PEEK } from './heads-up'
import { airOf, dayPart, type Facts } from './mind'
import { barAbove, clockDigits, digitInkBox, inTheWayOfWords, boxes, crosses, perchOn, perchOnClock, slotBox, taken, widgetInSight } from './page'
import { placeBubble, type Bubble } from './bubble'
import { BODY_IN, FEET, freeSpans, nearest } from './space'
import { useTalk, type Body } from './useTalk'
import { alertOf, carrierOf } from './who'
import Sprite from './Sprite'

// The 3D engine is only fetched when it is going to be used.
const Figure = lazy(() => import('./Figure'))

/** The last thing it was asked to say. What was asked while it was still loading gets said once it is here. */
let heard = 0
/** Somewhere on top of a widget or clock digit. `left` is from the element's left edge. `up` runs from 0, hidden behind it, to 1. */
interface Seat { el: HTMLElement; size: number; left: number; peek: boolean; clock?: boolean; on: boolean; up: number; going: boolean; until: number; errand: boolean }
interface Lit { el: HTMLElement; arrow: boolean; walked: boolean }
/** Minutes between two trips onto a widget, for how lively it was asked to be. */
const TRIPS = { quiet: 12, normal: 4, chatty: 1.5 }
const TRIP_PACE = { still: Infinity, relaxed: 1.8, active: 1, energetic: 0.6 } as const

/**
 * Lives along the bottom of the screen, brings new signals in person, and can be picked up.
 * It only stands where nothing else is. When the floor is taken it waits, small, in the bar at the top.
 */
export default function Buddy() {
  const { id: main, size, x: home } = useSettings((s) => s.buddy)
  const { calm, low, depth } = useDetail('buddyDetail')
  const cheers = useUi((s) => s.cheer)
  const unread = useNotifs((s) => s.list.filter((x) => !x.read && !x.dismissedAt && !x.snoozedUntil).length)
  const [list, close] = useArrivals(4)
  const usual = BUDDIES.find((b) => b.id === main) ?? BUDDIES[0]!
  /** Whoever was picked for this alert takes the place of the main one for as long as it is up. */
  const holder = useSettings((s) => (list[0] ? carrierOf(s, alertOf(list[0]), list[0].source) : null))
  const [guest, setGuest] = useState<BuddyId | null>(null)
  const who = BUDDIES.find((b) => b.id === (holder ?? guest)) ?? usual
  const id = who.id
  const box = useRef<HTMLDivElement>(null)
  const card = useRef<HTMLDivElement>(null)
  const own = platform.role === 'buddy' || platform.role === 'pop'
  const [docked, setDocked] = useState(false)
  const dock = useRef<DOMRect | null>(null)
  /** No room on the floor and none in the bar: it steps out of sight, and still brings what comes in. */
  const [behind, setBehind] = useState(false)
  const [away, setAway] = useState(false)
  /** Where the bar it sits in ends. What it brings hangs below that, not over the tabs. */
  const under = useRef(0)
  const full = useCallback(() => Math.round((innerWidth < 700 ? 150 : 200) * size), [size])
  /** Up on a widget it is smaller, so that it fits between the things that are there to be read. */
  const seat = useRef<Seat | null>(null)
  const [small, setSmall] = useState<number | null>(null)
  /** On its way through the air back to its place in the bar. */
  const homing = useRef(false)
  const nextTrip = useRef(performance.now() + 60_000)
  const skin = useRef<HTMLDivElement>(null)
  /** The widget it is talking about, and the arrow that runs there. */
  const lit = useRef<Lit | null>(null)
  const arrow = useRef<HTMLDivElement>(null)
  /** Where its picture was drawn last. */
  const at = useRef({ left: 0, top: 0, s: 0 })
  const span = () => (docked && dock.current ? Math.round(dock.current.height * 1.5) : small ?? full())
  /** How high above the bottom of the window its feet are when it stands on the floor. */
  const ground = () => { const el = box.current!; return el.offsetTop + el.offsetHeight - full() * (1 - FEET) }
  const pose = useMemo(() => ({ ...newPose(), id }), [id])
  const brain = useRef<Brain>(null!)
  if (!brain.current) {
    brain.current = newBrain(home, Math.max(0, innerWidth - span()))
    if (platform.role === 'buddy' && settings().roam?.area === 'window') perform(brain.current, 'sit')
  }
  const pointer = useRef({ x: innerWidth / 2, y: innerHeight / 2 })
  const movement = useCrew((s) => waysOf(s, main).movement)
  const room = useRef<Room>({ width: 0, calm, still: movement === 'still', rest: false, rand: Math.random })
  const pendingSave = useRef(false)
  const top = list[0]
  const cell = useRef(0)
  /** When a finger or the mouse last pressed something, and whether it still does. */
  const press = useRef({ down: false, at: -1e4 })
  /** Where its words are, from the corner of its picture. `apart` is a row of their own below the bar, for when they would cover something anywhere else. */
  const spot = useRef<{ by: Bubble | null; apart: number | null }>({ by: null, apart: null })

  const look = useCallback(() => {
    const el = box.current
    const ceil = el ? Math.max(0, el.offsetTop + el.offsetHeight - full() * (1 - FEET) - full() * (FEET - BODY_IN.top)) : Math.max(0, innerHeight - full())
    Object.assign(room.current, { width: Math.max(0, innerWidth - full()), ceiling: ceil, calm, still: movement === 'still' })
    return span()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [calm, movement, size, docked, small])

  /** The row of dots from its hand to the widget it means. */
  const draw = useCallback((left: number, top: number, s: number) => {
    const a = arrow.current, l = lit.current
    if (!a) return
    const seen = l?.arrow && brain.current.act === 'point' && brain.current.age > 0.35 ? inView(l.el.getBoundingClientRect(), { width: innerWidth, height: innerHeight }) : null
    if (!seen) { a.hidden = true; return }
    const { dir, from, to } = aim(seen, left, top, s, id)
    if (dir) brain.current.dir = dir
    const long = Math.hypot(to.x - from.x, to.y - from.y)
    a.hidden = long < 26
    a.style.width = `${Math.max(0, long - 8)}px`
    a.style.transform = `translate(${from.x.toFixed(1)}px, ${from.y.toFixed(1)}px) rotate(${Math.atan2(to.y - from.y, to.x - from.x).toFixed(3)}rad) translate(8px, -50%)`
  }, [id])
  const turn = useCallback((dt: number) => {
    const b = brain.current
    const s = look()
    const el = box.current
    const p = seat.current
    if (p && el && b.mood !== 'leap' && b.mood !== 'dragged') {
      // It goes along with its widget or clock digit when the page scrolls or updates.
      p.on = true
      const ink = p.clock ? digitInkBox(p.el) : null
      const r = ink ?? p.el.getBoundingClientRect()
      if (p.peek) p.up = Math.max(0, Math.min(1, p.up + (p.going ? -dt : dt) / 0.45))
      const feet = r.top + (p.peek ? (FEET - PEEK + (1 - p.up * (2 - p.up)) * PEEK) * p.size : 0)
      b.y = Math.max(0.01, ground() - feet)
      b.x = r.left + p.left - (full() - p.size) / 2
      if (p.going && !p.up) { seat.current = null; b.y = 0; b.x = b.home * room.current.width; rest(b, room.current); setSmall(null); setDocked(!nearest(freeSpans(innerWidth, full(), ground() - full() * FEET, boxes()), b.x) && !!dock.current) }
      else if (p.peek && b.mood === 'idle') perform(b, 'peek')
    }
    if (homing.current && b.mood !== 'leap') { homing.current = false; b.y = 0; b.x = b.home * room.current.width; setSmall(null); setDocked(true) }
    const wasFall = b.mood === 'fall'
    step(b, dt, room.current)
    if (wasFall && b.mood !== 'fall' && pendingSave.current) {
      pendingSave.current = false
      useSettings.getState().set({ buddy: { ...settings().buddy, x: b.home } })
      around.current()
    }
    const bar = docked ? dock.current : null
    // Where its picture is: on the floor, or with its feet on the bottom edge of its place in the bar.
    // Its feet stay where they are whichever size it has. The middle of its picture does as well.
    const left = bar ? bar.left + bar.width / 2 - s / 2 : b.x + (full() - s) / 2
    const down = bar && el ? bar.bottom + s * (1 - BODY_IN.bottom) - (el.offsetTop + el.offsetHeight) : -b.y - (full() - s) * (1 - FEET)
    const cx = left + s / 2
    const cy = el ? el.offsetTop + down + s * 0.45 : innerHeight - b.y - s * 0.55
    feel(pose, b, dt, calm, { x: Math.max(-1, Math.min(1, (pointer.current.x - cx) / 420)), y: Math.max(-1, Math.min(1, (cy - pointer.current.y) / 420)) })
    if (!el) return
    // A sprite moves in whole cells, like its picture. That is what keeps it crisp.
    const c1 = cell.current
    const snap = (v: number) => (c1 ? Math.round(v / c1) * c1 : v)
    el.style.transform = `translate3d(${snap(left).toFixed(2)}px, ${snap(down).toFixed(2)}px, 0)`
    el.dataset.mood = b.mood
    // Keep the trajectory running behind cards, including after a bounce.
    const point = { x: snap(left), y: el.offsetTop + snap(down) }
    setBehind(!own && b.mood === 'fall' && crosses(point, point, s))
    if (skin.current) {
      if (p?.clock && p.on && seat.current && b.mood !== 'leap' && b.mood !== 'dragged' && b.mood !== 'fall') {
        const inkTop = digitInkBox(p.el)?.top ?? p.el.getBoundingClientRect().top
        skin.current.style.clipPath = `inset(-30% -30% ${(100 * Math.max(1 - FEET, 1 - (inkTop - el.offsetTop - down) / s)).toFixed(1)}% -30%)`
      } else if (p?.peek && p.on && seat.current) {
        skin.current.style.clipPath = `inset(-30% -30% ${(100 * Math.max(0, 1 - (p.el.getBoundingClientRect().top - el.offsetTop - down) / s)).toFixed(1)}% -30%)`
      } else {
        skin.current.style.clipPath = ''
      }
    }
    at.current = { left, top: el.offsetTop + down, s }
    draw(left, at.current.top, s)
    const c = card.current
    if (c) {
      const w = c.offsetWidth
      const { by, apart } = spot.current
      const at = Math.max(12, Math.min(innerWidth - w - 12, by && apart === null ? left + by.dx : cx - w / 2))
      c.style.left = `${at - left}px`
      const y = apart ?? (by ? el.offsetTop + down + by.dy : null)
      // A tall card on a low screen sits lower rather than losing its top.
      c.style.top = y !== null ? `${y - el.offsetTop - down}px` : bar && under.current ? `${Math.max(s * 0.96, under.current + 8 - el.offsetTop - down)}px` : ''
      c.style.bottom = y !== null ? 'auto' : ''
      c.style.translate = bar || y !== null ? '' : `0 ${Math.max(0, Math.round(8 - (el.offsetTop + down + s * 0.12 - c.offsetHeight)))}px`
      c.style.setProperty('--tip', `${Math.max(22, Math.min(w - 22, cx - at))}px`)
    }
  }, [calm, docked, draw, full, look, own, pose])
  /** What draws it runs by itself, and must never go by the place it had a moment ago. */
  const latest = useRef(turn)
  latest.current = turn
  const frame = useCallback((dt: number) => latest.current(dt), [])
  // Changing places happens in one go and not a picture later.
  useLayoutEffect(() => turn(0), [turn])
  const least = useCallback(() => {
    const { mood, act, thud } = brain.current
    return calm ? 200 : thud > 0 || mood === 'fall' ? 0 : Math.max(low ? 60 : 0, mood === 'sleep' ? 120 : mood === 'idle' ? 30 : mood === 'act' && (act === 'sit' || act === 'read' || act === 'think') ? 45 : 0)
  }, [calm, low])
  useLayoutEffect(() => { turn(0) }, [turn])

  // Resting is looked up now and then, since quiet hours start by themselves.
  useEffect(() => {
    const check = () => { const s = settings(); room.current.rest = alone() > 240_000 || !!heldBy({ priority: 'normal' }, s, new Date()) }
    const stop = whileSeen(5000, check)
    const move = (e: globalThis.PointerEvent) => { pointer.current = { x: e.clientX, y: e.clientY } }
    addEventListener('pointermove', move, { passive: true })
    return () => { stop(); removeEventListener('pointermove', move) }
  }, [])

  /** Jumps there, or is simply there when the way through the air would pass in front of a card. */
  const jump = useCallback((x: number, y: number, then?: Parameters<typeof leapTo>[4]) => {
    const b = brain.current, r = room.current, s = full(), up = ground() - s * FEET
    leapTo(b, x, y, !own && crosses({ x: b.x, y: up - b.y }, { x, y: up - y }, s) ? { ...r, calm: true } : r, then)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [full, own])
  /** Comes down from a widget: to the floor when there is room for it, and to its place in the bar if not. */
  const comeDown = useCallback(() => {
    const p = seat.current, b = brain.current, el = box.current
    if (!p || !el || p.going) return
    const wait = TRIP_PACE[movement]
    nextTrip.current = performance.now() + (Number.isFinite(wait) ? TRIPS[settings().talk.chat] * 60_000 * wait * (0.7 + Math.random() * 0.6) : 1e9)
    if (p.peek) { p.going = true; if (room.current.calm) p.up = 0; return }
    seat.current = null
    b.seat = false
    if (b.mood === 'leap') b.mood = 'idle'
    const at = nearest(freeSpans(innerWidth, full(), ground() - full() * FEET, boxes()), b.home * room.current.width)
    const slot = slotBox()
    if (at || !slot) { if (at) Object.assign(room.current, { from: at[0], to: at[1] }); setSmall(null); jump(at ? Math.min(at[1], Math.max(at[0], b.home * room.current.width)) : b.x, 0); return }
    dock.current = slot
    homing.current = true
    jump(slot.left + slot.width / 2 - full() / 2, Math.max(0, ground() - (slot.bottom + slot.height * 1.5 * (FEET - BODY_IN.bottom))))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [full, jump, movement])
  /** Goes up on a widget or clock digit, if there is a place where it covers nothing. */
  const climb = useCallback((el: HTMLElement, o: { peek?: boolean; seconds: number; errand?: boolean; clock?: boolean }) => {
    const b = brain.current
    if (seat.current || homing.current || b.carrying || b.mood === 'dragged' || b.mood === 'fall' || b.mood === 'leap') return false
    const isMinimalClock = el.matches('.minimal .clock')
    const wantClock = o.clock || isMinimalClock
    const cp = wantClock ? perchOnClock(el, full()) : null
    const p = cp ?? (isMinimalClock ? null : perchOn(el, full(), { peek: o.peek }))
    const target = p?.target ?? el
    const y = p && ground() - (p.y + p.size * FEET)
    if (!p || !y || y <= 0) return false
    if (docked && dock.current) {
      const d = dock.current
      b.x = d.left + d.width / 2 - full() / 2
      b.y = Math.max(0, ground() - (d.bottom + d.height * 1.5 * (FEET - BODY_IN.bottom)))
      setDocked(false)
    }
    const baseLeft = p.clock ? (digitInkBox(target)?.left ?? target.getBoundingClientRect().left) : target.getBoundingClientRect().left
    seat.current = { el: target, size: p.size, left: p.x - baseLeft, peek: p.peek, clock: p.clock, on: p.peek, up: 0, going: false, until: performance.now() + o.seconds * 1000, errand: !!o.errand }
    setSmall(p.size)
    if (p.peek) { b.goal = null; b.y = y; perform(b, 'peek') } else jump(p.x - (full() - p.size) / 2, y, { act: 'sit' })
    return true
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [docked, full, jump])
  const seated = useRef(() => {})
  // Looks whether its seat is still a good one. Lists grow, cards change places and pages turn.
  useEffect(() => {
    if (own) return
    const check = () => {
      const p = seat.current
      if (!p || !p.on || p.going || brain.current.mood === 'dragged') return
      const shown = p.el.isConnected && (p.clock ? digitInkBox(p.el) : p.el.getBoundingClientRect())
      if (!shown) { seat.current = null; brain.current.seat = false; brain.current.y = 0; rest(brain.current, room.current); setSmall(null); return }
      const ok = p.clock
        ? perchOnClock(p.el.closest<HTMLElement>('.clock') ?? p.el, full(), { digit: p.el, x: shown.left + p.left, size: p.size })
        : perchOn(p.el, full(), { peek: p.peek, x: shown.left + p.left, size: p.size })
      const same = ok && !!ok.clock === !!p.clock && ok.peek === p.peek && Math.abs(ok.x - shown.left - p.left) < 10
      if (!same || taken() || (!p.clock && calm) || !settings().talk.sit || (performance.now() > p.until && !brain.current.carrying)) comeDown()
    }
    seated.current = check
    return whileSeen(900, check)
  }, [own, calm, full, comeDown])

  /** Everything the talking makes it do. */
  const dark = useCallback(() => {
    const l = lit.current
    if (l) { delete l.el.dataset.lit; lit.current = null }
    if (arrow.current) arrow.current.hidden = true
    return l
  }, [])
  const where = (el: HTMLElement) => aim(el.getBoundingClientRect(), at.current.left, at.current.top, at.current.s, id).dir ?? 'up'
  const body: Body = {
    guest: setGuest,
    chat: (text) => chat(brain.current, text),
    play: (how) => { const b = brain.current; if (how !== 'cheer') { if (how !== 'point') perform(b, how) } else if (b.mood !== 'celebrate' && !(CHEERS as readonly string[]).includes(b.act ?? '')) cheer(b, CHEERS[Math.floor(Math.random() * CHEERS.length)]!) },
    show: (type: WidgetType) => {
      if (own) return false
      const el = widgetInSight(type)
      if (!el || !settings().talk.point) return false
      dark()
      el.dataset.lit = ''
      const l: Lit = { el, arrow: false, walked: false }
      lit.current = l
      const b = brain.current, r = room.current
      // Somebody who concentrates, or wants things to hold still, gets the light and nothing that moves. So does a signal in its hand.
      if (calm || r.hush || b.carrying || away) return true
      if (seat.current) { if (seat.current.el !== el && !seat.current.peek) { l.arrow = true; pointAt(b, where(el)) } return true }
      const s = full(), floor = ground() - s * FEET
      const spot = docked ? null : headsUp({ widget: el.getBoundingClientRect(), view: { width: innerWidth, height: innerHeight }, size: s, things: boxes(), floor, x: b.x, who: id })
      const far = spot ? Math.hypot(spot.to.x - spot.from.x, spot.to.y - spot.from.y) : Infinity
      if (spot?.how === 'point' && far < innerHeight * 0.6) { l.arrow = l.walked = true; walkTo(b, spot.x, r, { act: 'point', dir: spot.dir ?? 'up', seconds: Infinity }); return true }
      if (settings().talk.sit && climb(el, { seconds: 60, errand: true })) return true
      l.arrow = true
      pointAt(b, where(el))
      return true
    },
    done: () => {
      const l = dark()
      const b = brain.current
      if (!l) return
      if (seat.current?.errand) comeDown()
      else if (l.walked && !b.y && !b.carrying) walkTo(b, b.home * room.current.width, room.current)
      else if (b.act === 'point') rest(b, room.current)
    },
    live: (f: Facts, still) => {
      const r = room.current
      const focusing = f.timer?.kind === 'work' && !!f.timer.endsAt
      const wait = TRIP_PACE[movement]
      Object.assign(r, { hush: focusing, night: dayPart(f.now) === 'night', music: !!f.media?.data?.playing, air: airOf(f), still: movement === 'still' })
      if (own || still || calm || r.still || !quality().trips || away || r.rest || seat.current || !settings().talk.sit || performance.now() < nextTrip.current) return
      nextTrip.current = performance.now() + TRIPS[settings().talk.chat] * 60_000 * wait * (0.7 + Math.random() * 0.6)
      const clocks = [...document.querySelectorAll<HTMLElement>('.minimal .clock')]
      const all = [...clocks, ...[...document.querySelectorAll<HTMLElement>('[data-item]')].sort(() => Math.random() - 0.5)]
      // While somebody concentrates it only keeps the timer company. Music is best heard from close by.
      const first = focusing ? widgetInSight('focus') : r.music && Math.random() < 0.6 ? widgetInSight('media') : null
      for (const el of focusing ? (first ? [first] : []) : [...(first ? [first] : []), ...all]) if (climb(el, { peek: Math.random() < 0.3, seconds: focusing ? (f.timer!.endsAt! - f.now) / 1000 : 45 + Math.random() * 45 })) return
    },
  }
  const { words, say, relay, close: quiet, react, first, line } = useTalk(holder ?? usual.id, card, top, body)

  // What the crew may ask of it: a wave, or to join in from where it stands.
  const mine = useRef<Act | null>(null), busy = useRef({ top, words, gone: false })
  busy.current = { top, words, gone: away || !!holder || !!guest }
  useEffect(() => {
    const b = brain.current
    const l: Lead = {
      id: main,
      free: () => { const n = busy.current; return !n.top && !n.words && !n.gone && !press.current.down && !room.current.rest && !b.carrying && !lit.current && (b.mood === 'idle' || (b.mood === 'act' && (b.act === 'sit' || b.act === 'peek'))) },
      cut: () => { const n = busy.current; return !!n.top || !!(n.words && !n.words.light) || n.gone || b.mood === 'dragged' || b.mood === 'fall' || b.mood === 'poked' || !!b.carrying },
      play: (act, seconds, face, why) => { if (!perform(b, act, { seconds, dir: face < 0 ? 'left' : 'right' })) return; b.face = face; mine.current = act; if (box.current) box.current.dataset.company = why },
      say: (text) => say(text, { light: true }),
      stop: () => { if (mine.current && b.mood === 'act' && b.act === mine.current) rest(b, room.current); mine.current = null; delete box.current?.dataset.company; if (busy.current.words?.light) quiet() },
    }
    leader.now = l
    return () => { l.stop(); if (leader.now === l) leader.now = null }
  }, [main, say, quiet])

  const around = useRef(() => {})
  // Keeps clear of the page. Things move under it when somebody scrolls, so it is looked at then and a few times a second.
  useEffect(() => {
    if (own) return
    let roomy = 0
    let raf = 0
    const check = () => {
      raf = 0
      const el = box.current
      const b = brain.current
      if (!el || document.hidden || b.mood === 'dragged' || b.mood === 'fall' || b.mood === 'leap' || seat.current || homing.current) return
      const s = full()
      // Where the picture's top would be when it stands on the floor, whichever size it has now.
      const top = el.offsetTop + el.offsetHeight - s
      // While somebody moves widgets about there is no telling what stays free, so then it keeps to the bar.
      const spans = document.querySelector('.board.editing') ? [] : freeSpans(innerWidth, s, top, boxes())
      const at = nearest(spans, docked ? b.home * room.current.width : b.x)
      const slot = slotBox()
      setAway(!at && !slot)
      const bar = slot && document.querySelector('.top')?.getBoundingClientRect()
      under.current = bar && slot.top < bar.bottom ? bar.bottom : 0
      const shifted = docked && slot && dock.current && (Math.abs(slot.left - dock.current.left) > 0.5 || Math.abs(slot.bottom - dock.current.bottom) > 0.5)
      dock.current = slot
      // With motion turned off nothing else would move it along when its place in the bar moves.
      if (shifted) turn(0)
      // While its words have a row of their own it waits next to them.
      if (docked && slot && spot.current.apart !== null) { roomy = 0; return }
      const here = !!at && b.x >= at[0] - 1 && b.x <= at[1] + 1
      if (!docked) {
        if (at && (here || !slot)) { Object.assign(room.current, { from: at[0], to: at[1] }); roomy = 0; return }
        if (slot) { roomy = 0; setDocked(true) }
        return
      }
      // It only comes down once there has been room for a moment, so scrolling past a gap does not make it jump about.
      if (!slot || (at && ++roomy > 4)) {
        if (at) { Object.assign(room.current, { from: at[0], to: at[1] }); b.x = Math.min(at[1], Math.max(at[0], b.home * room.current.width)); b.goal = null }
        if (at || !slot) setDocked(false)
      } else if (!at) roomy = 0
    }
    // Up on a widget, or with an arrow drawn to one, it has to keep up with the page by itself.
    const soon = () => { roomy = 0; raf ||= requestAnimationFrame(() => { check(); if (seat.current || lit.current) { turn(0); seated.current() } }) }
    // Another page, another size of window, or widgets that change places: they slide there, so it keeps looking until they have arrived.
    let settled = 0, watching = 0
    const watch = () => { check(); if (seat.current) seated.current(); watching = performance.now() < settled ? requestAnimationFrame(watch) : 0 }
    const changed = () => { roomy = 0; settled = performance.now() + 700; watching ||= requestAnimationFrame(watch) }
    const offs = [useLayout.subscribe(changed), useUi.subscribe((s, was) => { if (s.editing !== was.editing) changed() }), useSettings.subscribe((s, was) => { if (s.mode !== was.mode || s.buddy !== was.buddy) changed() })]
    around.current = check
    const stop = whileSeen(220, check)
    addEventListener('scroll', soon, { passive: true, capture: true })
    addEventListener('resize', changed)
    return () => { stop(); for (const off of offs) off(); cancelAnimationFrame(raf); cancelAnimationFrame(watching); removeEventListener('scroll', soon, { capture: true }); removeEventListener('resize', changed) }
  }, [own, docked, full, turn])

  // Its words keep clear of the page just like the buddy does.
  const speaking = top?.id ?? words?.n ?? null
  useLayoutEffect(() => {
    const root = document.documentElement
    if (own || speaking === null) return
    let raf = 0, bar: HTMLElement | null = null
    // Whoever arranges the page gets to see where a card landed before anything makes the page move.
    const pressing = () => press.current.down || performance.now() - press.current.at < (useUi.getState().editing ? 1500 : 450)
    const look = () => {
      raf = 0
      const c = card.current, m = brain.current.mood
      // Nothing on the page moves while somebody is holding a widget.
      if (!c || document.hidden || m === 'dragged' || document.querySelector('.react-draggable-dragging, .board .resizing')) return
      const { left, top, s } = at.current, w = c.offsetWidth, h = c.offsetHeight
      if (!h) return
      const sky = barAbove(), open = sky ? parseFloat(getComputedStyle(sky).getPropertyValue('--says')) || 0 : 0
      const low = sky ? sky.getBoundingClientRect().bottom - open : 0
      const things = inTheWayOfWords({ left: 0, right: innerWidth, top: low, bottom: innerHeight }).filter((o) => o.bottom > low + 1 && !(o.top < low - 1 && o.bottom <= low + open + 1))
      // With a row open the page is further down than it will be without it.
      const by = placeBubble({ at: { left, top, s }, w, h, view: { width: innerWidth, height: innerHeight }, under: docked ? low : null, ceiling: low + 4, was: spot.current.by, things: open ? things.map((o) => (o.top >= low + open - 1 ? { left: o.left, right: o.right, top: o.top - open, bottom: o.bottom - open } : o)) : things })
      // Nothing moves away from under a finger. The words wait a moment, or stay where they are.
      // The row as it was last set. What is measured can be halfway there.
      const need = by || !sky ? 0 : h + 16, now = sky ? parseFloat(sky.style.getPropertyValue('--says')) || 0 : 0
      // A hello is not worth moving the page for.
      if (!by && sky && busy.current.words?.light) { c.style.visibility = 'hidden'; quiet(); return }
      const wait = pressing() && !!sky && Math.abs(need - now) > 1
      // A row that is high enough already takes the words, and gets its new height later.
      if (wait && !(need && need < now)) { c.style.visibility = need ? 'hidden' : ''; return }
      c.style.visibility = ''
      // The page moves down for a row, and a widget with it, right to where the buddy may be standing. So it goes to its place in the bar first.
      const slot = by || !sky || docked || seat.current || m === 'leap' || m === 'fall' ? null : slotBox()
      if (slot) { dock.current = slot; setDocked(true); return }
      spot.current = by || !sky ? { by, apart: null } : { by: null, apart: low + 8 }
      const row = wait ? now : need
      if (bar && bar !== sky) bar.style.removeProperty('--says')
      bar = sky
      // The browser would scroll along to keep the page where it was, and that is just what has to move.
      if (row) root.style.overflowAnchor = 'none'
      if (sky) if (row) sky.style.setProperty('--says', `${row}px`); else sky.style.removeProperty('--says')
      c.toggleAttribute('data-apart', !!row)
      turn(0)
    }
    spot.current = { by: null, apart: null }
    look()
    const soon = () => { raf ||= requestAnimationFrame(look) }
    const stop = whileSeen(220, look)
    const size = new ResizeObserver(soon)
    if (card.current) size.observe(card.current)
    addEventListener('scroll', soon, { passive: true, capture: true })
    addEventListener('resize', soon)
    return () => { stop(); size.disconnect(); cancelAnimationFrame(raf); spot.current = { by: null, apart: null }; card.current?.removeAttribute('data-apart'); if (card.current) card.current.style.visibility = ''; const shut = () => { if (!pressing()) { if (!document.querySelector('[data-apart]')) bar?.style.removeProperty('--says') } else setTimeout(shut, 200) }; shut(); setTimeout(() => { if (!document.querySelector('[data-apart]')) root.style.overflowAnchor = '' }, 500); removeEventListener('scroll', soon, { capture: true }); removeEventListener('resize', soon) }
  }, [own, speaking, docked, turn, quiet])

  useEffect(() => {
    // Pressing the buddy itself, or its words, is what makes it talk.
    const down = (e: globalThis.PointerEvent) => { if (!(e.target as Element).closest?.('.buddy')) press.current = { down: true, at: performance.now() } }
    const up = () => { if (press.current.down) press.current = { down: false, at: performance.now() } }
    const o = { capture: true, passive: true }
    addEventListener('pointerdown', down, o); addEventListener('pointerup', up, o); addEventListener('pointercancel', up, o); addEventListener('blur', up)
    return () => { removeEventListener('pointerdown', down, o); removeEventListener('pointerup', up, o); removeEventListener('pointercancel', up, o); removeEventListener('blur', up) }
  }, [])

  const shown = useRef<string | null>(null)
  useEffect(() => {
    if (top && top.id !== shown.current) { look(); pose.kind = top.kind; arrive(brain.current, top.priority, room.current) }
    if (!top && shown.current) delivered(brain.current, room.current)
    shown.current = top?.id ?? null
  }, [top, look, pose])

  const spoken = useUi((s) => s.spoken)
  useEffect(() => { for (const x of spoken) { if (x.n <= heard) continue; heard = x.n; if (Date.now() - x.at < 60_000) { look(); relay(x.text) } } }, [spoken, relay, look])
  // The words for it come from what was ticked off, if there is something to say about that.
  const cheered = useRef(cheers)
  useEffect(() => { if (cheers === cheered.current) return; cheered.current = cheers; cheer(brain.current, CHEERS[Math.floor(Math.random() * CHEERS.length)]!) }, [cheers])
  const known = useRef(main)
  useEffect(() => { if (known.current === main) return; known.current = main; if (!holder || holder === main) { celebrate(brain.current); say(usual.hello) } }, [main, holder, say, usual])

  useEffect(() => () => { dark(); theSpeaker().stop() }, [dark])

  const save = () => useSettings.getState().set({ buddy: { ...settings().buddy, x: brain.current.home } })
  const grab = useRef<{ x: number; y: number; dx: number; dy: number; up: boolean; v: { x: number; y: number }; at: number } | null>(null)
  const down = (e: PointerEvent<HTMLButtonElement>) => {
    if (e.button) return
    e.currentTarget.setPointerCapture(e.pointerId)
    const b = brain.current
    pendingSave.current = false
    grab.current = { x: e.clientX, y: e.clientY, dx: e.clientX - b.x, dy: innerHeight - e.clientY - b.y, up: false, v: { x: 0, y: 0 }, at: performance.now() }
  }
  const move = (e: PointerEvent) => {
    const g = grab.current
    if (!g) return
    const b = brain.current
    if (!g.up && Math.hypot(e.clientX - g.x, e.clientY - g.y) > 6) {
      g.up = true
      if (docked) { const s = full(); setDocked(false); g.dx = s / 2; g.dy = s * -0.5 - (innerHeight - (box.current!.offsetTop + box.current!.offsetHeight)) }
      seat.current = null; homing.current = false; setSmall(null)
      quiet(); lift(b)
      if (settings().talk.chat === 'chatty') react('dragged')
      carry(b, e.clientX - g.dx, innerHeight - e.clientY - g.dy, room.current)
      g.v = { x: 0, y: 0 }
      g.at = performance.now()
      return
    }
    if (!g.up) return
    const now = performance.now(), dt = Math.max(8, now - g.at) / 1000
    const wasX = b.x, wasY = b.y
    carry(b, e.clientX - g.dx, innerHeight - e.clientY - g.dy, room.current)
    // Track clamped pointer speed in screen coordinates (y down).
    g.v = { x: g.v.x * 0.55 + ((b.x - wasX) / dt) * 0.45, y: g.v.y * 0.55 + ((wasY - b.y) / dt) * 0.45 }
    g.at = now
  }
  const up = () => {
    const g = grab.current
    grab.current = null
    if (!g?.up) return
    const b = brain.current, s = full(), top = ground() - s * FEET
    // Check whether it was let go on or above a clock number so it can sit right on the time.
    const feetY = top - b.y + s * FEET
    const cx = b.x + s / 2
    if (!own && settings().talk.sit && !b.carrying) {
      const target = clockDigits().find((d) => cx >= d.box.left - 32 && cx <= d.box.right + 32 && feetY <= d.box.bottom + 24 && feetY >= d.box.top - 220)
      const perched = target && perchOnClock(target.root, s, { digit: target.el })
      if (perched && target) {
        const py = ground() - (perched.y + perched.size * FEET)
        if (py > 0) {
          seat.current = { el: target.el, size: perched.size, left: perched.x - target.box.left, peek: false, clock: true, on: true, up: 0, going: false, until: performance.now() + 60_000, errand: false }
          setSmall(perched.size)
          b.x = perched.x - (s - perched.size) / 2
          b.y = py
          b.mood = 'idle'; b.vx = 0; b.vy = 0; b.seat = true; b.thud = calm ? 0 : 0.45
          perform(b, 'sit')
          touch()
          return
        }
      }
    }
    const old = performance.now() - g.at > 90
    const v = old ? { x: 0, y: 0 } : gentleThrow(g.v.x, g.v.y, movement, calm)
    const upV = -v.y
    const thrown = v.x !== 0 || upV !== 0
    // Let an intentional gentle throw arc and squash visibly on the dashboard; non-thrown drops still skip cards.
    const past = !own && !thrown && crosses({ x: b.x, y: top - b.y }, { x: b.x, y: top }, s)
    const dropRoom = past ? { ...room.current, calm: true } : room.current
    drop(b, dropRoom, { x: v.x, y: upV })
    pendingSave.current = b.mood === 'fall'
    if (past) around.current()
    save(); touch(); if (settings().talk.chat !== 'quiet' && Math.random() < 0.5) react('dropped')
  }
  const hello = () => {
    poke(brain.current)
    react(brain.current.pokes >= 5 ? 'pokedLots' : 'poked', unread > 0 && platform.role !== 'buddy' ? { id: 'unread', label: `${unread} unread`, run: () => { quiet(); ui({ sheet: 'signals' }) } } : undefined)
  }
  const dragged = useRef(false)
  const key = (e: KeyboardEvent) => {
    // The line stays on screen briefly while it fades. Escape still belongs to it.
    if (e.key === 'Escape' && (words || card.current?.querySelector('.says'))) { e.stopPropagation(); if (words) quiet(); return }
    const by = e.key === 'ArrowLeft' ? -24 : e.key === 'ArrowRight' ? 24 : 0
    if (!by) return
    e.preventDefault(); seat.current = null; homing.current = false; setSmall(null); nudge(brain.current, by, room.current); save()
  }
  const solid = platform.role === 'buddy' ? { onPointerEnter: () => platform.solid(true), onPointerLeave: () => { if (!grab.current) platform.solid(false) } } : {}
  const s = span()
  const flat = low || depth === '2d' || !canDraw()
  const sprite = <Sprite key={id} id={id} brain={brain} pose={pose} turn={frame} least={least} still={calm} cell={cell} />
  const hushUntil = useSettings((s) => s.hushUntil)
  return (
    <>
    <div ref={arrow} className="buddy-arrow" data-flat={flat || undefined} hidden aria-hidden style={{ '--buddy': who.color } as React.CSSProperties} />
    <div ref={box} className="buddy" data-carrier={id} data-docked={docked || undefined} data-up={small !== null || undefined} data-away={away || behind || undefined} style={{ width: s, height: s, '--buddy': who.color } as React.CSSProperties}>
      <div ref={skin} className="buddy-skin">{flat ? sprite : <Safe instead={sprite}><Suspense fallback={<div />}><Figure key={id} id={id} brain={brain} pose={pose} turn={frame} least={least} still={calm} /></Suspense></Safe>}</div>
      <i className="zzz" aria-hidden><b>z</b><b>z</b><b>z</b></i>
      <button type="button" className="buddy-touch" aria-label={`${who.name}, ${who.what}. Press to say hello, arrow keys to move.`} onPointerDown={(e) => { dragged.current = false; down(e) }} onPointerMove={(e) => { move(e); if (grab.current?.up) dragged.current = true }} onPointerUp={up} onPointerCancel={up} onClick={() => { if (!dragged.current) hello(); dragged.current = false }} onKeyDown={key} {...solid} />
      {hushed({ hushUntil }, Date.now()) && <HushMark until={hushUntil!} name={who.name} />}
      <div ref={card} className={top ? 'buddy-card' : 'buddy-card small'} aria-live="polite" {...solid}>
        <AnimatePresence mode="wait" initial={false}>
          {top ? (
            <motion.div key={top.id} className="brought" initial={{ opacity: 0, y: 34, scale: 0.5 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, scale: 0.86, transition: { duration: 0.13 } }} transition={{ type: 'spring', stiffness: 420, damping: 26, delay: 0.16 }}>
              <Arrival n={top} says={line?.id === top.id ? line.text : undefined} done={() => close(top.id)} />
              {list.length > 1 && <button type="button" className="more-waiting" onClick={() => ui({ sheet: 'signals' })}>{list.length - 1} more</button>}
            </motion.div>
          ) : words && (
            <motion.div key={words.n} className={words.do.length ? 'says with' : 'says'} initial={{ opacity: 0, y: 12, scale: 0.7 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, transition: { duration: 0.12 } }} transition={{ type: 'spring', stiffness: 460, damping: 26 }} onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); quiet() } }}>
              <p>{words.text}</p>
              {words.do.length > 0 && <div className="says-do">{words.step && <small aria-hidden>{words.step[0]} of {words.step[1]}</small>}{words.do.map((x, i) => <button key={x.id} ref={i ? undefined : first} type="button" onClick={x.run}>{x.label}</button>)}</div>}
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
    </>
  )
}
