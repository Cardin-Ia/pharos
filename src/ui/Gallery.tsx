import { Plus } from 'lucide-react'
import { memo, useEffect, useMemo, useRef, useState } from 'react'
import { onlyDesktop, WIDGETS } from '../widgets'
import { useCalm } from './calm'
import { Icon } from './Icon'
import { Button, DesktopBadge, Dialog, Segmented } from './kit'
import { WidgetCard } from './WidgetCard'

export type Big = 's' | 'm' | 'l'
export interface Thing { type: string; name: string; icon: string; about: string }
const SIZES: { id: Big; name: string }[] = [{ id: 's', name: 'Small' }, { id: 'm', name: 'Medium' }, { id: 'l', name: 'Large' }]
const DRAWN: Record<Big, [number, number]> = { s: [250, 220], m: [360, 300], l: [420, 470] }
/** These play, load a website, measure this computer or run by themselves, so a picture of them would do so too. */
const QUIET = new Set(['media', 'webpage', 'timers', 'stopwatch', 'photos', 'focus', 'stats'])
/** How wide and high a widget starts out on a page, for each size. The middle one is its own. */
export const cellsOf = (type: string, size: Big) => {
  const { w, h } = WIDGETS[type]!.size
  return size === 'm' ? { w, h } : size === 's' ? { w: Math.min(3, w), h: Math.min(3, h) } : { w: Math.min(12, Math.ceil(w * 1.6)), h: Math.min(10, Math.ceil(h * 1.4)) }
}

/** The widget itself, drawn small, with what it holds right now. Nothing in it can be pressed, and it is only there while it is in sight. */
export const Preview = memo(function Preview({ of, size = 'm' }: { of: Thing; size?: Big }) {
  const box = useRef<HTMLSpanElement>(null)
  const [scale, setScale] = useState(0)
  const [near, setNear] = useState(false)
  const [w, h] = DRAWN[size]
  const live = !!WIDGETS[of.type] && !QUIET.has(of.type) && !onlyDesktop(of.type)
  const ref = useMemo(() => ({ id: `see-${of.type}`, type: of.type }), [of.type])
  useEffect(() => {
    const el = box.current
    if (!el || !live) return
    const seen = new IntersectionObserver((l) => setNear(l.at(-1)!.isIntersecting), { rootMargin: '120px' })
    const fit = new ResizeObserver(() => setScale(Math.min(1, el.clientWidth / w, el.clientHeight / h)))
    seen.observe(el); fit.observe(el)
    return () => { seen.disconnect(); fit.disconnect() }
  }, [live, w, h])
  return (
    <span ref={box} className="see" aria-hidden inert data-size={size}>
      {live ? near && scale > 0 && <span className="see-in" style={{ width: w, height: h, scale }}><WidgetCard w={ref} /></span> : <span className="see-plain"><Icon name={of.icon} size={34} stroke={1.5} /></span>}
    </span>
  )
})

/** Everything that can be added, as it will look. The name adds it, the picture opens it bigger with its sizes. */
export function Shelf({ name, things, add, full, sizes = true }: { name: string; things: Thing[]; add: (type: string, size?: Big) => void; full?: boolean; /** Parts of a mode have one size. */ sizes?: boolean }) {
  const [open, setOpen] = useState<Thing | null>(null)
  if (!things.length) return null
  return (
    <section className="shelf"><h3>{name}</h3>
      <ul className="picker gallery">{things.map((t) => (
        <li key={t.type}>
          <button type="button" className="gallery-add" disabled={full} onClick={() => add(t.type)}><span><b>{t.name}{!!WIDGETS[t.type] && onlyDesktop(t.type) && <DesktopBadge />}</b><small>{full ? 'No room. Take something out first.' : t.about}</small></span><i><Plus size={16} aria-hidden /></i></button>
          <button type="button" className="gallery-see" aria-label={`See ${t.name} bigger`} onClick={() => setOpen(t)}><Preview of={t} /></button>
        </li>
      ))}</ul>
      {open && <Look of={open} sizes={sizes && !!WIDGETS[open.type]} full={full} close={() => setOpen(null)} add={(s) => { add(open.type, s); setOpen(null) }} />}
    </section>
  )
}

/** One of them up close. Swipe, or pick a size. */
function Look({ of, sizes, full, close, add }: { of: Thing; sizes: boolean; full?: boolean; close: () => void; add: (size?: Big) => void }) {
  const [size, setSize] = useState<Big>('m')
  const row = useRef<HTMLDivElement>(null)
  const calm = useCalm()
  const go = (s: Big, smooth = !calm) => { const el = row.current; el?.scrollTo({ left: SIZES.findIndex((x) => x.id === s) * el.clientWidth, behavior: smooth ? 'smooth' : 'instant' }) }
  useEffect(() => { if (sizes) go('m', false) }, [sizes])
  return (
    <Dialog open onClose={close} title={of.name} className="look" footer={<><span className="grow" /><Button data-first tone="main" disabled={full} onClick={() => add(sizes ? size : undefined)}><Plus size={16} /> Add {of.name}</Button></>}>
      <p className="quiet">{of.about}</p>
      <div ref={row} className="look-row" onScroll={(e) => { const el = e.currentTarget, s = SIZES[Math.round(el.scrollLeft / Math.max(1, el.clientWidth))]; if (sizes && s && s.id !== size) setSize(s.id) }}>
        {sizes ? SIZES.map((s) => <Preview key={s.id} of={of} size={s.id} />) : <Preview of={of} />}
      </div>
      {sizes && <Segmented label="Size" value={size} set={(s) => go(s)} options={SIZES} />}
    </Dialog>
  )
}
