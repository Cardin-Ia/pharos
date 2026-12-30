import { useEffect, useMemo, useRef, useState, type PointerEvent, type ReactNode } from 'react'
import { verticalCompactor } from 'react-grid-layout'
import { adjust, makeRoom, pixels, type Handle } from '../core/free'
import { bottomOf, type Cell } from '../core/grid'
import { guidesFor } from '../core/guides'
import { activePage, COLS, useLayout, type Bp, type Item, type Page } from '../store/layout'
import { change } from '../store/undo'
import { cx } from './kit'

type Wide = Exclude<Bp, 'xs'>
export type FreeMove = (id: string, dx: number, dy: number, resize: boolean) => Cell | undefined
interface Props {
  page: Page
  items: Item[]
  bp: Wide
  width: number
  row: number
  gap: number
  loose: boolean
  editing: boolean
  classFor(item: Item): string
  card(item: Item, move: FreeMove): ReactNode
}

const handles = ['se', 'sw', 'e', 's'] as const
interface Drag { pointer: number; handle: Handle; start: Cell; x: number; y: number }

/** All measurements here are relative to the board, including after a scroll.
 * A gesture only writes to the layout once, on release. */
export function FreeBoard({ page, items, bp, width, row, gap, loose, editing, classFor, card }: Props) {
  const { cells, order, base } = useMemo(() => {
    const visible = new Map(items.map(item => [item.id, item.free?.[bp]]))
    const grid = (page.layouts[bp] ?? []).filter(c => visible.has(c.i))
    const positions = loose ? grid : verticalCompactor.compact(grid, COLS[bp])
    const cells = positions.map(c => pixels(c, visible.get(c.i), width, COLS[bp], row, gap))
    const order = new Map(items.map(item => [item.id, item.free?.[bp]?.order ?? (item.free?.[bp] ? 1 : 0)]))
    return { cells, order, base: makeRoom(cells, undefined, order) }
  }, [page.layouts, items, bp, width, row, gap, loose])
  const drag = useRef<Drag | null>(null)
  const [preview, show] = useState<Cell | null>(null)
  const cancel = () => { drag.current = null; show(null) }
  useEffect(() => {
    cancel()
    const escape = (e: KeyboardEvent) => {
      if (!drag.current || e.key !== 'Escape') return
      e.stopImmediatePropagation()
      e.preventDefault()
      cancel()
    }
    window.addEventListener('keydown', escape, true)
    window.addEventListener('blur', cancel)
    return () => { window.removeEventListener('keydown', escape, true); window.removeEventListener('blur', cancel) }
  }, [base, editing])
  const layout = preview ? makeRoom<Cell>(cells, preview, order) : base
  const lines = preview ? guidesFor(layout, preview.i, width) : []
  const save = (start: Cell, next: Cell, resize: boolean) => {
    if (next.x === start.x && next.y === start.y && next.w === start.w && next.h === start.h) return
    const state = useLayout.getState()
    if (activePage(state) !== page) return
    change(resize ? 'Resize' : 'Move', () => state.placeFreely(page.id, bp, next, width, row + gap))
  }
  const nudge: FreeMove = (id, dx, dy, resize) => {
    const start = base.find(c => c.i === id)
    if (!start || drag.current) return
    const next = adjust(start, resize ? 'se' : 'move', dx, dy, width)
    save(start, next, resize)
    return next
  }
  const begin = (e: PointerEvent<HTMLDivElement>) => {
    if (!editing || drag.current || e.button !== 0 || !e.isPrimary) return
    const target = (e.target as Element).closest<HTMLElement>('.card-move, [data-resize]')
    if (!target) return
    const id = target.closest<HTMLElement>('[data-item]')?.dataset.item
    const start = base.find(c => c.i === id)
    if (!start) return
    const rect = e.currentTarget.getBoundingClientRect()
    const handle = (target.dataset.resize ?? 'move') as Handle
    drag.current = { pointer: e.pointerId, handle, start, x: e.clientX - rect.left, y: e.clientY - rect.top }
    target.setPointerCapture(e.pointerId)
  }
  const track = (e: PointerEvent<HTMLDivElement>) => {
    const d = drag.current
    if (!d || e.pointerId !== d.pointer) return
    const rect = e.currentTarget.getBoundingClientRect()
    const dx = Math.round(e.clientX - rect.left - d.x), dy = Math.round(e.clientY - rect.top - d.y)
    const next = adjust(d.start, d.handle, dx, dy, width)
    if (e.type === 'pointerup') {
      cancel()
      save(d.start, next, d.handle !== 'move')
    } else show(next)
  }
  const byId = new Map(layout.map(c => [c.i, c]))
  return <div className="react-grid-layout free-board" style={{ height: bottomOf(layout) }}
    onPointerDown={begin} onPointerMove={track} onPointerUp={track} onPointerCancel={cancel}
    onLostPointerCapture={e => { if (drag.current?.pointer === e.pointerId) cancel() }}>
    {lines.map(g => <i key={g.along + g.end + !!g.mid} className="guide-line" data-along={g.along} data-mid={g.page ? 'page' : g.mid ? 'card' : undefined} aria-hidden
      style={g.along === 'x' ? { left: g.at, top: g.from, height: g.to - g.from } : { top: g.at, left: g.from, width: g.to - g.from }} />)}
    {items.map(item => {
      const c = byId.get(item.id)
      if (!c) return null
      const active = preview?.i === item.id
      return <div key={item.id} data-item={item.id} className={cx('react-grid-item', classFor(item), active && (drag.current?.handle === 'move' ? 'react-draggable-dragging' : 'resizing'))}
        style={{ position: 'absolute', left: 0, top: 0, transform: `translate(${c.x}px, ${c.y}px)`, width: c.w, height: c.h }}>
        {card(item, nudge)}
        {editing && handles.map(edge => <span key={edge} className={`react-resizable-handle react-resizable-handle-${edge}`} data-resize={edge} aria-hidden />)}
      </div>
    })}
  </div>
}
