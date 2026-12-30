import { ChevronLeft, ChevronRight, Ellipsis, GripVertical, Layers, PictureInPicture2, Plus, SlidersHorizontal, X } from 'lucide-react'
import { AnimatePresence, motion, type Variants } from 'motion/react'
import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { getBreakpointFromWidth, Responsive, useContainerWidth, verticalCompactor, type Compactor, type Layout, type LayoutItem } from 'react-grid-layout'
import { reflow } from '../core/grid'
import { shownOn, useSmall } from '../phone/small'
import { useSwipe } from '../phone/swipe'
import { popOut } from '../popout/pops'
import { activePage, activeProfile, BREAKPOINTS, COLS, useLayout, type Bp, type Item, type Page, type WidgetType } from '../store/layout'
import { useSettings } from '../store/settings'
import { toast, ui, useUi } from '../store/ui'
import { change } from '../store/undo'
import { WIDGETS } from '../widgets'
import { ThisWidget } from '../widgets/options'
import { Button, cx, Empty, IconButton, Menu, type MenuItem } from './kit'
import { useCalm } from './calm'
import { useSkin } from './useSkin'
import { Icon } from './Icon'
import { Guard } from './Guard'

/** Moves the lamp glow on every card toward the pointer, once per frame. */
function useLamp(box: React.RefObject<HTMLElement | null>, tilt: boolean) {
  useEffect(() => {
    const root = box.current
    if (!root || !matchMedia('(hover: hover)').matches) return
    let raf = 0
    let ev: PointerEvent | null = null
    const paint = () => {
      raf = 0
      if (!ev) return
      for (const el of root.querySelectorAll<HTMLElement>('.card')) {
        const r = el.getBoundingClientRect()
        const x = ev.clientX - r.left
        const y = ev.clientY - r.top
        const near = x > -220 && y > -220 && x < r.width + 220 && y < r.height + 220
        el.style.setProperty('--lit', near ? '1' : '0')
        if (!near) { el.style.removeProperty('--rx'); el.style.removeProperty('--ry'); continue }
        el.style.setProperty('--px', `${x}px`)
        el.style.setProperty('--py', `${y}px`)
        const inside = tilt && x > 0 && y > 0 && x < r.width && y < r.height
        // Big cards lean less, so every card moves by about the same distance.
        const k = Math.min(5, 1500 / Math.max(r.width, r.height, 220))
        el.style.setProperty('--ry', inside ? `${(x / r.width - 0.5) * k}deg` : '0deg')
        el.style.setProperty('--rx', inside ? `${(0.5 - y / r.height) * k}deg` : '0deg')
      }
    }
    const move = (e: PointerEvent) => { ev = e; raf ||= requestAnimationFrame(paint) }
    addEventListener('pointermove', move, { passive: true })
    return () => { removeEventListener('pointermove', move); cancelAnimationFrame(raf) }
  }, [box, tilt])
}

/** Pages lie next to each other: the next one comes in from the side it is on. Together this is well under 400 ms. */
const PASS: Variants = {
  from: (way: number) => ({ opacity: 0, x: 26 * way }),
  here: { opacity: 1, x: 0, transition: { duration: 0.2, ease: [0.2, 0.8, 0.2, 1] } },
  gone: (way: number) => ({ opacity: 0, x: -16 * way, transition: { duration: 0.09, ease: 'easeIn' } }),
}
const HELD: Variants = { from: { opacity: 1 }, here: { opacity: 1 }, gone: { opacity: 1, transition: { duration: 0 } } }

export function Dashboard() {
  const page = useLayout(activePage)
  const place = useLayout((s) => activeProfile(s).pages.findIndex((p) => p.id === page.id))
  const [step, setStep] = useState({ id: page.id, place, way: 1 })
  if (step.id !== page.id) setStep({ id: page.id, place, way: place < step.place ? -1 : 1 })
  const way = step.way
  const setLayouts = useLayout((s) => s.setLayouts)
  const editing = useUi((s) => s.editing)
  const tilt = useSettings((s) => s.tilt && s.depth === '3d')
  const { width, containerRef, mounted } = useContainerWidth({ measureBeforeMount: true })
  const bp: Bp = getBreakpointFromWidth(BREAKPOINTS, width)
  const calm = useCalm()
  const [stackOn, setStackOn] = useState<string | null>(null)
  const [anew, setAnew] = useState(0)
  const wrap = useRef<HTMLDivElement>(null)
  useLamp(wrap, tilt && !editing && !calm)
  const small = useSmall()
  const items = useMemo(() => page.items.filter((i) => shownOn(i, small)), [page.items, small])
  const pages = useLayout((s) => activeProfile(s).pages)
  const x = useSwipe(wrap, { on: small && !editing, calm, at: pages.findIndex((p) => p.id === page.id), count: pages.length, go: (i) => useLayout.getState().setPage(pages[i]!.id) })
  const save = useCallback((_l: Layout, all: Partial<Record<string, Layout>>) => {
    // In the middle of a drag this is only a preview. It is kept once the card is let go.
    if (!useUi.getState().editing || held.current) return
    // Only the size on screen. The others may have been changed in another window, and this one has an old copy of them.
    if (all[bp]) setLayouts(page.id, { [bp]: all[bp].map(({ i, x, y, w, h }) => ({ i, x, y, w, h })) })
  }, [page.id, bp, setLayouts])
  /** The card in the hand, and how the page was when it was picked up. */
  const held = useRef<{ id: string; start: LayoutItem[]; page: Page; off?: boolean } | null>(null)
  // Escape in the middle of a drag puts the card back and stays in the editor.
  useEffect(() => {
    const esc = (e: KeyboardEvent) => { const h = held.current; if (e.key !== 'Escape' || !h) return; e.stopImmediatePropagation(); e.preventDefault(); h.off = true; last.current = null; toast('It goes back where it was when you let go.') }
    addEventListener('keydown', esc, true)
    return () => removeEventListener('keydown', esc, true)
  }, [])
  const last = useRef<{ key: string; out: Layout } | null>(null)
  /** The grid asks this for every new position, so what shows while dragging is what you get when you let go. */
  const compactor = useMemo<Compactor>(() => ({
    type: 'vertical', allowOverlap: false,
    compact: (all, cols) => {
      const h = held.current
      const me = h && all.find((c) => c.i === h.id)
      if (!h || !me) return verticalCompactor.compact(all, cols)
      if (h.off) { const was = new Map(h.start.map((c) => [c.i, c])); return all.map((c) => ({ ...c, ...(({ x, y, w, h }) => ({ x, y, w, h }))(was.get(c.i) ?? c) })) }
      const key = [me.x, me.y, me.w, me.h].join()
      if (last.current?.key !== key) {
        const next = new Map(reflow(h.start, h.id, me, cols).map((c) => [c.i, c]))
        last.current = { key, out: all.map((c) => { const n = next.get(c.i); return n ? { ...c, x: n.x, y: n.y, w: n.w, h: n.h } : c }) }
      }
      return last.current.out.map((c) => ({ ...c }))
    },
  }), [])
  const pick = (l: Layout, it: LayoutItem | null) => { last.current = null; held.current = it && { id: it.i, start: l.map((c) => ({ ...c })), page: activePage(useLayout.getState()) } }
  const letGo = (what: string) => (l: Layout) => {
    const h = held.current
    held.current = null
    // The grid keeps its own copy of where things are. Without a last move of the pointer that is still the drag, so it starts over.
    if (h?.off) { setLayouts(page.id, h.page.layouts); setAnew((n) => n + 1); return }
    // As it is now, not as it was when the card was picked up: what another window did meanwhile is no part of this.
    const here = useLayout.getState().profiles.flatMap((p) => p.pages).find((p) => p.id === page.id)
    if (h && here) change(what, () => setLayouts(page.id, { [bp]: l.map(({ i, x, y, w, h: tall }) => ({ i, x, y, w, h: tall })) }), here)
  }
  return (
    <div ref={wrap} className={cx('board', editing && 'editing')}>
      <motion.div ref={containerRef} style={{ x }}>
        <AnimatePresence mode="wait" initial={false} custom={way}>
          {mounted && (
            <motion.div key={page.id} custom={way} variants={calm ? HELD : PASS} initial="from" animate="here" exit="gone">
              {items.length ? (
                <Responsive key={anew}
                  width={width} breakpoints={BREAKPOINTS} cols={COLS} layouts={page.layouts} rowHeight={bp === 'xs' ? 60 : 62} margin={bp === 'xs' ? [12, 12] : [16, 16]} containerPadding={[0, 0]}
                  compactor={compactor} dragConfig={{ enabled: editing, bounded: false, handle: '.card-move', threshold: 3 }} resizeConfig={{ enabled: editing, handles: ['se', 'sw', 'e', 's'] }}
                  onDragStart={pick} onDragStop={letGo('Move')} onResizeStart={pick} onResizeStop={letGo('Resize')} onLayoutChange={save}>
                  {items.map((it) => <div key={it.id} data-item={it.id} className={cx(stackOn === it.id && 'stack-target')}><Card item={it} bp={bp} editing={editing} setStackOn={setStackOn} others={items} /></div>)}
                </Responsive>
              ) : <div className="blank"><Empty title="An empty stretch of sea" action={<Button tone="main" onClick={() => ui({ sheet: 'widgets', editing: true })}><Plus size={16} /> Add a widget</Button>}>{page.items.length ? 'The widgets of this page are set to show only on the other size of screen. Arrange this page, under More, brings them back.' : 'This page has no widgets yet.'}</Empty></div>}
            </motion.div>
          )}
        </AnimatePresence>
      </motion.div>
    </div>
  )
}

function Card({ item, bp, editing, setStackOn, others }: { item: Item; bp: Bp; editing: boolean; setStackOn: (id: string | null) => void; others: Item[] }) {
  const { removeWidget, stack, unstack, flip, nudge } = useLayout()
  const w = item.widgets[item.active] ?? item.widgets[0]!
  const def = WIDGETS[w.type as WidgetType]
  const many = item.widgets.length > 1
  const flat = useSettings((s) => s.depth === '2d')
  const [told, setTold] = useState('')
  const skin = useSkin(w)
  if (!def) return null
  const View = def.view
  const { title } = skin
  const label = title || def.name
  const name = (i: Item) => WIDGETS[(i.widgets[i.active] ?? i.widgets[0]!).type as WidgetType]?.name ?? 'Widget'
  /** Drag this handle onto another card to stack the two. */
  const startStack = (e: React.PointerEvent<HTMLButtonElement>) => {
    e.preventDefault(); e.stopPropagation()
    const btn = e.currentTarget
    btn.setPointerCapture(e.pointerId)
    const ghost = document.createElement('div')
    ghost.className = 'stack-ghost'
    ghost.textContent = def.name
    document.body.append(ghost)
    let target: string | null = null
    const move = (x: PointerEvent) => {
      ghost.style.transform = `translate(${x.clientX}px, ${x.clientY}px)`
      const hit = document.elementsFromPoint(x.clientX, x.clientY).map((n) => (n as HTMLElement).closest<HTMLElement>('[data-item]')?.dataset.item).find((id) => id && id !== item.id) ?? null
      if (hit !== target) { target = hit; setStackOn(hit) }
    }
    const up = () => {
      btn.removeEventListener('pointermove', move)
      btn.removeEventListener('pointerup', up)
      btn.removeEventListener('pointercancel', up)
      ghost.remove()
      setStackOn(null)
      if (target) { const onto = target; change('Stack', () => stack(item.id, onto)) }
    }
    move(e.nativeEvent)
    btn.addEventListener('pointermove', move)
    btn.addEventListener('pointerup', up)
    btn.addEventListener('pointercancel', up)
  }
  const menu: (MenuItem | 'line')[] = [
    { label: 'Change this widget', icon: <SlidersHorizontal size={14} />, run: () => ui({ editWidget: { page: activePage(useLayout.getState()).id, id: w.id } }) },
    { label: `Pop out ${label}`, icon: <PictureInPicture2 size={14} />, run: () => void popOut(`w:${w.id}`) }, 'line',
    ...others.filter((o) => o.id !== item.id).map((o) => ({ label: `Stack onto ${name(o)}`, icon: <Layers size={14} />, run: () => change('Stack', () => stack(item.id, o.id)) })),
    ...(many ? (['line', { label: `Take ${def.name} out of the stack`, run: () => change('Take out of the stack', () => unstack(item.id, w.id)) }] as const) : []),
    'line', { label: `Remove ${label}`, icon: <X size={14} />, danger: true, run: () => change(`Remove ${def.name}`, () => removeWidget(item.id, w.id)) },
  ]
  return (
    <section className={cx('card', skin.bare && 'bare', skin.loose && 'loose', title && 'named', `w-${w.type}`)} aria-label={label} {...skin.attrs}>
      <div className="card-in" inert={editing}>
        {title && <h2 className="card-title">{title}</h2>}
        <AnimatePresence mode="popLayout" initial={false}>
          <motion.div key={w.id} className="card-body" initial={{ opacity: 0, rotateX: flat ? 0 : -30, y: 14 }} animate={{ opacity: 1, rotateX: 0, y: 0 }} exit={{ opacity: 0, rotateX: flat ? 0 : 30, y: -14 }} transition={{ duration: 0.28 }}>
            <Guard instead={(again) => <p className="fine">{def.name} ran into a problem. Everything else still works. <button type="button" className="link" onClick={again}>Try again</button></p>}><ThisWidget value={w}><Suspense fallback={<div className="loading" role="status" aria-label="Loading"><i /><i /><i /></div>}><View /></Suspense></ThisWidget></Guard>
          </motion.div>
        </AnimatePresence>
      </div>
      {many && <nav className="dots" aria-label="Stacked widgets">
        <IconButton label="Previous in stack" onClick={() => flip(item.id, item.active - 1)}><ChevronLeft size={13} /></IconButton>
        {item.widgets.map((x, i) => <button key={x.id} type="button" aria-label={WIDGETS[x.type as WidgetType]?.name} aria-pressed={i === item.active} onClick={() => flip(item.id, i)} />)}
        <IconButton label="Next in stack" onClick={() => flip(item.id, item.active + 1)}><ChevronRight size={13} /></IconButton>
      </nav>}
      {editing && <div className="card-edit">
        <button type="button" className="card-move" aria-label={`Move ${label}. Arrow keys move, Shift and arrow keys resize.`} onKeyDown={(e) => {
          const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key]
          if (!d) return
          e.preventDefault()
          change(e.shiftKey ? 'Resize' : 'Move', () => nudge(item.id, bp, e.shiftKey ? { w: d[0], h: d[1] } : { x: d[0], y: d[1] }))
          const c = activePage(useLayout.getState()).layouts[bp]?.find((q) => q.i === item.id)
          if (c) setTold(`${label}: column ${c.x + 1}, row ${c.y + 1}, ${c.w} wide, ${c.h} tall`)
        }}><GripVertical size={15} /><Icon name={def.icon} size={14} /> {label}</button>
        <span className="sr" aria-live="polite">{told}</span>
        <span className="grow" />
        <button type="button" className="icon-btn stack-handle" aria-label={`Drag onto another widget to stack ${label}`} title="Drag onto another widget to stack them" onPointerDown={startStack}><Layers size={15} /></button>
        <Menu label={`Options for ${label}`} trigger={<Ellipsis size={16} />} items={menu} />
      </div>}
    </section>
  )
}
