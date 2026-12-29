import { ChevronLeft, ChevronRight, Ellipsis, GripVertical, Layers, Plus, X } from 'lucide-react'
import { AnimatePresence, motion } from 'motion/react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { getBreakpointFromWidth, Responsive, useContainerWidth, verticalCompactor, type Layout } from 'react-grid-layout'
import { activePage, BREAKPOINTS, COLS, useLayout, type Bp, type Item, type WidgetType } from '../store/layout'
import { useSettings } from '../store/settings'
import { ui, useUi } from '../store/ui'
import { WIDGETS } from '../widgets'
import { Button, cx, Empty, IconButton, Menu, type MenuItem } from './kit'
import { useCalm } from './calm'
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

export function Dashboard() {
  const page = useLayout(activePage)
  const setLayouts = useLayout((s) => s.setLayouts)
  const editing = useUi((s) => s.editing)
  const tilt = useSettings((s) => s.tilt && s.depth === '3d')
  const { width, containerRef, mounted } = useContainerWidth({ measureBeforeMount: true })
  const bp: Bp = getBreakpointFromWidth(BREAKPOINTS, width)
  const calm = useCalm()
  const [stackOn, setStackOn] = useState<string | null>(null)
  const wrap = useRef<HTMLDivElement>(null)
  useLamp(wrap, tilt && !editing && !calm)
  const save = useCallback((_l: Layout, all: Partial<Record<string, Layout>>) => {
    if (!useUi.getState().editing) return
    // Only the size on screen. The others may have been changed in another window, and this one has an old copy of them.
    if (all[bp]) setLayouts(page.id, { [bp]: all[bp].map(({ i, x, y, w, h }) => ({ i, x, y, w, h })) })
  }, [page.id, bp, setLayouts])
  return (
    <div ref={wrap} className={cx('board', editing && 'editing')}>
      <div ref={containerRef}>
        <AnimatePresence mode="wait" initial={false}>
          {mounted && (
            <motion.div key={page.id} initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -16 }} transition={{ duration: 0.24, ease: [0.2, 0.8, 0.2, 1] }}>
              {page.items.length ? (
                <Responsive
                  width={width} breakpoints={BREAKPOINTS} cols={COLS} layouts={page.layouts} rowHeight={bp === 'xs' ? 60 : 62} margin={bp === 'xs' ? [12, 12] : [16, 16]} containerPadding={[0, 0]}
                  compactor={verticalCompactor} dragConfig={{ enabled: editing, bounded: false, handle: '.card-move', threshold: 3 }} resizeConfig={{ enabled: editing, handles: ['se', 'sw', 'e', 's'] }}
                  onLayoutChange={save}>
                  {page.items.map((it) => <div key={it.id} data-item={it.id} className={cx(stackOn === it.id && 'stack-target')}><Card item={it} bp={bp} editing={editing} setStackOn={setStackOn} others={page.items} /></div>)}
                </Responsive>
              ) : <div className="blank"><Empty title="An empty stretch of sea" action={<Button tone="main" onClick={() => ui({ sheet: 'widgets', editing: true })}><Plus size={16} /> Add a widget</Button>}>This page has no widgets yet.</Empty></div>}
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  )
}

function Card({ item, bp, editing, setStackOn, others }: { item: Item; bp: Bp; editing: boolean; setStackOn: (id: string | null) => void; others: Item[] }) {
  const { removeWidget, stack, unstack, flip, nudge } = useLayout()
  const w = item.widgets[item.active] ?? item.widgets[0]!
  const def = WIDGETS[w.type as WidgetType]
  const many = item.widgets.length > 1
  const flat = useSettings((s) => s.depth === '2d')
  if (!def) return null
  const View = def.view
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
      if (target) stack(item.id, target)
    }
    move(e.nativeEvent)
    btn.addEventListener('pointermove', move)
    btn.addEventListener('pointerup', up)
    btn.addEventListener('pointercancel', up)
  }
  const menu: (MenuItem | 'line')[] = [
    ...others.filter((o) => o.id !== item.id).map((o) => ({ label: `Stack onto ${name(o)}`, icon: <Layers size={14} />, run: () => stack(item.id, o.id) })),
    ...(many ? (['line', { label: `Take ${def.name} out of the stack`, run: () => unstack(item.id, w.id) }] as const) : []),
    'line', { label: `Remove ${def.name}`, icon: <X size={14} />, danger: true, run: () => removeWidget(item.id, w.id) },
  ]
  return (
    <section className={cx('card', def.bare && 'bare', `w-${w.type}`)} aria-label={def.name}>
      <div className="card-in">
        <AnimatePresence mode="popLayout" initial={false}>
          <motion.div key={w.id} className="card-body" initial={{ opacity: 0, rotateX: flat ? 0 : -30, y: 14 }} animate={{ opacity: 1, rotateX: 0, y: 0 }} exit={{ opacity: 0, rotateX: flat ? 0 : 30, y: -14 }} transition={{ duration: 0.28 }}>
            <Guard instead={(again) => <p className="fine">{def.name} ran into a problem. Everything else still works. <button type="button" className="link" onClick={again}>Try again</button></p>}><View /></Guard>
          </motion.div>
        </AnimatePresence>
      </div>
      {many && <nav className="dots" aria-label="Stacked widgets">
        <IconButton label="Previous in stack" onClick={() => flip(item.id, item.active - 1)}><ChevronLeft size={13} /></IconButton>
        {item.widgets.map((x, i) => <button key={x.id} type="button" aria-label={WIDGETS[x.type as WidgetType]?.name} aria-pressed={i === item.active} onClick={() => flip(item.id, i)} />)}
        <IconButton label="Next in stack" onClick={() => flip(item.id, item.active + 1)}><ChevronRight size={13} /></IconButton>
      </nav>}
      {editing && <div className="card-edit">
        <button type="button" className="card-move" aria-label={`Move ${def.name}. Arrow keys move, Shift and arrow keys resize.`} onKeyDown={(e) => {
          const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key]
          if (!d) return
          e.preventDefault()
          nudge(item.id, bp, e.shiftKey ? { w: d[0], h: d[1] } : { x: d[0], y: d[1] })
        }}><GripVertical size={15} /><Icon name={def.icon} size={14} /> {def.name}</button>
        <span className="grow" />
        <button type="button" className="icon-btn stack-handle" aria-label={`Drag onto another widget to stack ${def.name}`} title="Drag onto another widget to stack them" onPointerDown={startStack}><Layers size={15} /></button>
        <Menu label={`Options for ${def.name}`} trigger={<Ellipsis size={16} />} items={menu} />
      </div>}
    </section>
  )
}
