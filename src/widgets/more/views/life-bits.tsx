import { Star } from 'lucide-react'
import { useEffect, useRef, type KeyboardEvent, type ReactNode } from 'react'
import { useCalendarDay } from '../../../engine/calendars'
import { reachTo, useFeed } from '../../../engine/feeds'
import { quality } from '../../../store/quality'
import type { CalEvent } from '../../../core/types'
import { cx, Radios } from '../../../ui/kit'
import '../../../styles/life.css'

export const Ring = ({ part, size = 44, children, tone }: { part: number; size?: number; children?: ReactNode; tone?: string }) => (
  <span className="l-ring" style={{ width: size, height: size, ...(tone && { color: tone }) }}>
    <svg viewBox="0 0 44 44" aria-hidden><circle cx="22" cy="22" r="18.5" /><circle className="on" cx="22" cy="22" r="18.5" pathLength="1" strokeDasharray={`${Math.min(1, Math.max(0, part))} 2`} /></svg>
    {children && <span>{children}</span>}
  </span>
)
export const Stars = ({ value = 0, set }: { value?: number; set?: (n: number) => void }) => set
  ? <Radios className="l-stars" label="Stars">{[1, 2, 3, 4, 5].map((n) => <button key={n} type="button" role="radio" aria-checked={value === n} aria-label={`${n} of 5`} className={cx(n <= value && 'on')} onClick={() => set(n)}><Star size={18} /></button>)}</Radios>
  : value ? <span className="l-stars small" role="img" aria-label={`${value} of 5 stars`}>{[1, 2, 3, 4, 5].map((n) => <Star key={n} size={11} className={cx(n <= value && 'on')} aria-hidden />)}</span> : null
/** Left and right take something to the place before or after. It keeps the focus where it lands. */
export const arrows = (places: string[], at: string, go: (to: string) => void, find: string) => (e: KeyboardEvent<HTMLElement>) => {
  const by = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 }[e.key]
  if (!by) return
  const to = places[places.indexOf(at) + by]
  e.preventDefault()
  if (to === undefined) return
  const box = e.currentTarget.closest('.life')
  go(to)
  focusSoon(box, find)
}
/** Puts the focus on something that has just been moved, once it is drawn in its new place. */
export const focusSoon = (box: Element | null, find: string) => { requestAnimationFrame(() => requestAnimationFrame(() => box?.querySelector<HTMLElement>(find)?.focus())) }
/** Every event that is known, from all calendars, asking for the days up to `to`. */
export function useEvents(to: number): CalEvent[] {
  const feed = useFeed('calendar')
  useCalendarDay(to)
  useEffect(() => { reachTo(to) }, [to])
  return (feed.data as { events: CalEvent[] } | null)?.events ?? []
}
/** Calls `draw` for every frame while the thing is on screen and the page is looked at. */
export function useFrames(on: boolean, el: React.RefObject<Element | null>, draw: (t: number, dt: number) => void) {
  const f = useRef(draw)
  f.current = draw
  useEffect(() => {
    if (!on) return
    let id = 0, was = 0, seen = true
    const go = (t: number) => { id = 0; if (was && t - was < quality().wait - 4) { next(); return } const dt = was ? Math.min(0.05, (t - was) / 1000) : 0.016; was = t; f.current(t / 1000, dt); next() }
    const next = () => { if (!id && seen && !document.hidden) id = requestAnimationFrame(go) }
    const io = new IntersectionObserver(([x]) => { seen = !!x?.isIntersecting; was = 0; next() })
    if (el.current) io.observe(el.current)
    document.addEventListener('visibilitychange', next)
    next()
    return () => { cancelAnimationFrame(id); io.disconnect(); document.removeEventListener('visibilitychange', next) }
  }, [on, el])
}
/** Today, Tomorrow and Yesterday in the middle of a line. Names of days keep their capital. */
export const midline = (s: string) => s.replace(/^(Today|Tomorrow|Yesterday|In|Over|Due)\b/, (x) => x.toLowerCase())
export const colorOf = (el: Element, name: string) => getComputedStyle(el).getPropertyValue(name).trim()
