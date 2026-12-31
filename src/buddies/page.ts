import type { WidgetType } from '../store/layout'
import { clockSeat, inView, seatOn, peekOver, type Point } from './heads-up'
import { BODY_IN, FEET, type Box } from './space'

/** What a buddy has to know about the page it lives on. The sums are in space and heads-up, this only looks. */

/** What a buddy never stands in front of. */
export const IN_THE_WAY = '.simple > *, .overview, .guide, .card, .blank, .top, .phone-bar, .edit-bar, .way-back .btn, .demo-label, .key, .deck-mode > header, .deck-mode .deck-bar, .deck-reach, .deck-start, .minimal .clock, .minimal-next, .quiet-badge, .toasts p, .beside, .strip, .mini'
const seen = (r: DOMRect) => r.width > 0 && r.height > 0
export const boxes = () => [...document.querySelectorAll(IN_THE_WAY)].map((x) => x.getBoundingClientRect()).filter(seen)

/** The place kept free for it in a bar, if that is in sight and free. */
export const slotBox = () => {
  for (const el of document.querySelectorAll('[data-buddy-slot]')) {
    const r = el.getBoundingClientRect()
    if (!r.width || r.bottom <= 0 || r.top >= innerHeight) continue
    // The bar at the top covers whatever scrolls behind it. Anywhere else a low screen can push the page into this place, and then it is not free.
    if (el.closest('.top')) return r
    const cx = r.left + r.width / 2
    if ([...document.querySelectorAll(IN_THE_WAY)].some((x) => { if (x.contains(el) || x.nextElementSibling === el) return false; const q = x.getBoundingClientRect(); return q.width && q.left < cx + r.width / 2 && q.right > cx - r.width / 2 && q.top < r.bottom && q.bottom > r.top })) continue
    return r
  }
  return null
}

/** Somebody is moving widgets about, or has a dialog open on top of the page. */
export const taken = () => !!document.querySelector('dialog[open], .board.editing')
const view = () => ({ width: innerWidth, height: innerHeight })
/** Where the page can be seen: below the bar, when that stays put at the top. */
const topOf = () => { const bar = document.querySelector('.top'); return bar && getComputedStyle(bar).position === 'sticky' ? Math.max(0, bar.getBoundingClientRect().bottom) : 0 }
/** The widget of this kind that shows most of itself. Null when none is really in sight. */
export function widgetInSight(type: WidgetType): HTMLElement | null {
  const top = topOf()
  let best: HTMLElement | null = null, most = 0.45
  for (const el of document.querySelectorAll<HTMLElement>(`[data-item]:has(> .w-${type})`)) {
    const r = el.getBoundingClientRect(), v = inView(r, view())
    const share = v ? ((v.right - v.left) * Math.max(0, v.bottom - Math.max(top, v.top))) / (r.width * r.height) : 0
    // One that is taller than the screen can never show all of itself.
    if (share > most || (v && !best && v.bottom - Math.max(top, v.top) > innerHeight * 0.5)) { best = el; most = share }
  }
  return best
}

/** The part of each card that shows below the bar, a hair smaller so that standing on its edge is not standing in front of it. */
const cards = (bar: number): Box[] => [...document.querySelectorAll('.overview, .guide, .card, .blank')].map((x) => x.getBoundingClientRect()).filter(seen).map((r) => ({ left: r.left, right: r.right, top: Math.max(bar, r.top + 1), bottom: r.bottom })).filter((r) => r.bottom > r.top)
/** Whether the way through the air from one place to another passes in front of a card. Both are the corners of a picture of this size. */
export function crosses(a: Point, b: Point, size: number): boolean {
  const way = { left: Math.min(a.x, b.x) + size * BODY_IN.left, right: Math.max(a.x, b.x) + size * BODY_IN.right, top: Math.min(a.y, b.y) - 46, bottom: Math.max(a.y, b.y) + size * FEET }
  return cards(topOf()).some((c) => c.left < way.right && c.right > way.left && c.top < way.bottom && c.bottom > way.top)
}

const THINGS = 'button, a, input, textarea, select, summary, img, svg, canvas, video, iframe, progress, meter, [role=button], [role=img], [contenteditable]'
/** Everything in this part of the page that somebody may want to read or press, piece by piece. What is left between them is really empty. */
export function pieces(area: Box, inside = '[data-item], .top'): Box[] {
  const near = (r: Box) => r.right > area.left && r.left < area.right && r.bottom > area.top && r.top < area.bottom
  const out: Box[] = []
  const add = (r: DOMRect) => { if (r.width > 1 && r.height > 1 && near(r)) out.push(r) }
  const range = document.createRange()
  // The highest bar comes along as a whole. Whatever scrolls under it is not in sight anyway.
  for (const el of document.querySelectorAll('.phone-bar, .edit-bar, .demo-label, .toasts p, .strip, .quiet-badge, .mini')) add(el.getBoundingClientRect())
  for (const root of document.querySelectorAll<HTMLElement>(inside)) {
    if (!near(root.getBoundingClientRect())) continue
    for (const el of root.querySelectorAll(THINGS)) add(el.getBoundingClientRect())
    const words = document.createTreeWalker(root, NodeFilter.SHOW_TEXT)
    while (words.nextNode()) {
      const t = words.currentNode as Text
      if (!t.data.trim() || t.parentElement?.closest('.sr, style, script')) continue
      range.selectNodeContents(t)
      for (const r of range.getClientRects()) add(r)
    }
  }
  return out
}

/** What a speech bubble must not cover: every card as a whole, and every word and button around them. */
export const inTheWayOfWords = (area: Box): Box[] => [...boxes(), ...pieces(area, '.stage')]
/** The bar a bubble can open a row in when there is no free place for it: the one that is in sight at the top. */
export const barAbove = () => { const el = document.querySelector<HTMLElement>('.top, .deck-mode > header'); return el && el.getBoundingClientRect().bottom > 0 ? el : null }

export interface ClockDigit { id: string; el: HTMLElement; root: HTMLElement; box: Box }
let inkCtx: CanvasRenderingContext2D | null | undefined
function measureCtx() {
  if (inkCtx !== undefined) return inkCtx
  try { inkCtx = document.createElement('canvas').getContext('2d') } catch { inkCtx = null }
  return inkCtx
}
/**
 * Measures the visible top edge of a clock digit group so buddies sit right on the numbers
 * without floating far above or hiding the strokes of the time.
 */
export function digitInkBox(el: HTMLElement): Box | null {
  const r = el.getBoundingClientRect()
  if (r.width < 2 || r.height < 2) return null
  const b = el.querySelector('b') ?? el
  const text = (b.textContent ?? '').trim() || '08'
  const cs = getComputedStyle(b)
  const fontSize = parseFloat(cs.fontSize) || r.height
  const ctx = measureCtx()
  if (ctx) {
    ctx.font = `${cs.fontStyle} ${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`
    const m = ctx.measureText(text)
    if (Number.isFinite(m.actualBoundingBoxAscent) && Number.isFinite(m.fontBoundingBoxAscent) && Number.isFinite(m.fontBoundingBoxDescent) && m.actualBoundingBoxAscent > 0) {
      const fontH = m.fontBoundingBoxAscent + m.fontBoundingBoxDescent
      const baseline = r.top + (r.height - fontH) / 2 + m.fontBoundingBoxAscent
      const rawTop = baseline - m.actualBoundingBoxAscent
      const top = Math.min(r.top + r.height * 0.45, Math.max(r.top - fontSize * 0.06, rawTop)) - 1
      const bottom = Math.max(top + 2, baseline + Math.max(0, m.actualBoundingBoxDescent))
      return { left: r.left, right: r.right, top, bottom }
    }
  }
  return { left: r.left, right: r.right, top: r.top - 1, bottom: r.bottom }
}

/** Visible clock number groups (hours, minutes, and seconds) big enough for a buddy to sit on. */
export function clockDigits(scope: ParentNode = document): ClockDigit[] {
  const bar = topOf()
  const out: ClockDigit[] = []
  const clocks = scope instanceof HTMLElement && scope.matches('.clock') ? [scope] : [...scope.querySelectorAll<HTMLElement>('.stage .clock, .minimal .clock')]
  for (const root of clocks) {
    if (root.dataset.size === 'compact') continue
    const card = root.closest<HTMLElement>('[data-item]')
    const hostId = card?.dataset.item ?? (root.closest('.minimal') ? 'minimal' : 'clock')
    const rolls = [...root.querySelectorAll<HTMLElement>('.clock-time > .roll')]
    rolls.forEach((el, i) => {
      const box = digitInkBox(el)
      if (!box || box.bottom - box.top < 40 || box.right - box.left < 28) return
      if (box.top <= bar + 16 || box.top >= innerHeight - 8) return
      out.push({ id: `clock:${hostId}:${i}`, el, root, box })
    })
  }
  return out
}

/** Everything near a clock that a buddy sitting on its digits must keep clear of. */
export function clockObstacles(root: HTMLElement, area: Box): Box[] {
  const card = root.closest<HTMLElement>('[data-item]')
  const bar = topOf()
  const out: Box[] = []
  const add = (r: Box) => { if (r.right - r.left > 1 && r.bottom - r.top > 1 && r.right > area.left && r.left < area.right && r.bottom > area.top && r.top < area.bottom) out.push(r) }
  if (bar) add({ left: 0, right: innerWidth, top: -999, bottom: bar })
  for (const el of document.querySelectorAll('.overview, .guide, .phone-bar, .edit-bar, .demo-label, .toasts p, .strip, .quiet-badge, .mini, .minimal-next, .top')) add(el.getBoundingClientRect())
  // Other cards stay off limits; the clock's own card keeps only its text and controls off limits.
  for (const el of document.querySelectorAll<HTMLElement>('.card, .blank')) {
    if (card && card.contains(el)) continue
    add(el.getBoundingClientRect())
  }
  for (const el of root.querySelectorAll<HTMLElement>('.clock-time > small, .clock-date')) add(el.getBoundingClientRect())
  for (const el of root.querySelectorAll<HTMLElement>('.clock-time > i')) {
    const b = digitInkBox(el)
    if (b) add(b)
  }
  for (const roll of root.querySelectorAll<HTMLElement>('.clock-time > .roll')) {
    const b = digitInkBox(roll)
    if (b) add(b)
  }
  if (card) {
    const insideCard = { left: area.left, right: area.right, top: area.top, bottom: area.bottom }
    const addRect = (r: DOMRect) => { if (r.width > 1 && r.height > 1 && r.right > insideCard.left && r.left < insideCard.right && r.bottom > insideCard.top && r.top < insideCard.bottom) out.push(r) }
    for (const el of card.querySelectorAll('button, a, input, textarea, select, summary, img, svg, canvas, video, iframe, progress, meter, [role=button], [role=img], [contenteditable]')) {
      if (root === el || root.contains(el)) continue
      addRect(el.getBoundingClientRect())
    }
    const range = document.createRange()
    const words = document.createTreeWalker(card, NodeFilter.SHOW_TEXT)
    while (words.nextNode()) {
      const t = words.currentNode as Text
      if (!t.data.trim() || t.parentElement?.closest('.sr, style, script') || root.contains(t)) continue
      range.selectNodeContents(t)
      for (const r of range.getClientRects()) addRect(r)
    }
  }
  return out
}

export interface Perch extends Point { size: number; peek: boolean; clock?: boolean; target?: HTMLElement }
const SIZES = [0.8, 0.65, 0.5, 0.42]
const CLOCK_SIZES = [0.65, 0.52, 0.44, 0.36]
/** Below this nobody could tell who it is. */
const SMALLEST = 82
const CLOCK_SMALLEST = 64

/** A seat right on the top edge of one of the clock's big digits, never hiding the time. */
export function perchOnClock(el: HTMLElement, full: number, o: { x?: number; size?: number; digit?: HTMLElement } = {}): Perch | null {
  const root = el.matches('.clock') ? el : el.querySelector<HTMLElement>('.clock')
  if (!root) return null
  const digits = clockDigits(root).filter((d) => !o.digit || d.el === o.digit)
  if (!digits.length) return null
  const order = o.x !== undefined ? [...digits].sort((a, b) => Math.abs((a.box.left + a.box.right) / 2 - o.x!) - Math.abs((b.box.left + b.box.right) / 2 - o.x!)) : digits
  const v = view()
  for (const d of order) {
    const h = d.box.bottom - d.box.top
    const maxS = Math.min(full * 0.8, Math.max(CLOCK_SMALLEST, h * 0.92))
    const list = o.size ? [o.size] : [...new Set(CLOCK_SIZES.map((k) => Math.round(Math.min(maxS, full * k))))]
    const area: Box = { left: d.box.left - full, right: d.box.right + full, top: d.box.top - full, bottom: d.box.bottom + 24 }
    const things = clockObstacles(root, area)
    for (const size of list) {
      if (size < CLOCK_SMALLEST) continue
      const p = clockSeat(d.box, v, size, things, o.x)
      if (p) return { x: p.x, y: p.y, size, peek: false, clock: true, target: d.el }
    }
  }
  return null
}

/**
 * A place on top of this widget with nothing behind it but the open page: sitting when there is room for all of it, or else
 * only peeking over the edge. An empty part of the card above is still that card, so it is no place to be. The lower it is in the picture that a thing gets in the way, the smaller it has to be.
 */
export function perchOn(el: HTMLElement, full: number, o: { x?: number; peek?: boolean; /** Only this size. */ size?: number } = {}): Perch | null {
  const r = el.getBoundingClientRect()
  const bar = topOf()
  if (r.top <= bar || r.top > innerHeight) return null
  const things = cards(bar)
  // Below the bar it is free to sit. In front of the bar it would hide the way around.
  if (bar) things.push({ left: 0, right: innerWidth, top: -999, bottom: bar })
  let small: Box[] = []
  // Sitting, its toes hang over the edge, so what is right below the edge counts for them.
  const toes = (size: number) => small.filter((t) => t.top >= r.top && t.top < r.top + size * (BODY_IN.bottom - FEET)).map((t) => ({ left: t.left, right: t.right, top: r.top - 2, bottom: t.bottom }))
  const find = (peek: boolean) => {
    for (const size of o.size ? [o.size] : SIZES.map((k) => Math.round(full * k))) {
      if (size < SMALLEST) return null
      const p = (peek ? peekOver : seatOn)({ widget: r, view: view(), size, things: [...things, ...small, ...(peek ? [] : toes(size))], floor: 0, x: o.x })
      if (p) return { x: p.x, y: p.y, size, peek }
    }
    return null
  }
  const best = () => (o.peek ? find(true) ?? find(false) : find(false) ?? find(true))
  // Reading the page piece by piece takes a while, and between full rows of cards there is no room to begin with.
  if (!best()) return null
  small = pieces({ left: r.left - full, right: r.right + full, top: r.top - full, bottom: r.top + 30 })
  return best()
}
