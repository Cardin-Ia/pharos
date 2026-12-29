import { ArrowLeft, ChevronLeft, ChevronRight, Monitor, Pencil, Plus, ShieldAlert, Trash2 } from 'lucide-react'
import { AnimatePresence, motion } from 'motion/react'
import { useState } from 'react'
import { boardsUnder, needsDesktop } from '../core/actions'
import type { Slot } from '../core/types'
import { runAction } from '../engine/run'
import { caps } from '../platform'
import { isTrusted, useDeck } from '../store/deck'
import { useSettings } from '../store/settings'
import { confirmBox, nameBox, ui } from '../store/ui'
import { Button, cx, IconButton } from './kit'
import { Icon } from './Icon'

export const inkOn = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)) as [number, number, number]
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.3 ? '#101418' : '#ffffff'
}

export function DeckKey({ slot, onPress, editing, state }: { slot: Slot; onPress: () => void; editing?: boolean; state?: 'busy' | 'ok' | null }) {
  const isAction = slot.kind === 'action'
  const face = isAction ? slot.action : slot
  const locked = isAction && needsDesktop(slot.action) && !caps.commands
  const review = isAction && !locked && !isTrusted(slot.action)
  return (
    <button type="button" className={cx('key', slot.kind === 'folder' && 'folder', locked && 'locked', state)} style={{ '--key': face.color, '--key-ink': inkOn(face.color) } as React.CSSProperties}
      onClick={onPress} aria-label={`${face.label}${slot.kind === 'folder' ? ', folder' : ''}${locked ? ', needs the desktop app' : ''}${review ? ', needs review' : ''}`} title={locked ? 'Needs the desktop app' : face.label}>
      <span className="key-cap"><Icon name={face.icon} size={26} stroke={1.9} /></span>
      <span className="key-label">{face.label}</span>
      {locked && <span className="key-tag"><Monitor size={11} aria-hidden /><span>Desktop app</span></span>}
      {review && <span className="key-tag"><ShieldAlert size={11} aria-hidden /><span>Review</span></span>}
      {editing && <span className="key-edit"><Pencil size={12} aria-hidden /></span>}
    </button>
  )
}

export function DeckGrid({ big, columns, page }: { big?: boolean; columns?: number; page?: string }) {
  const deck = useDeck()
  const { deckColumns } = useSettings()
  const [at, setAt] = useState(page ?? deck.pages[0]!)
  const [edit, setEdit] = useState(false)
  const [state, setState] = useState<{ id: string; s: 'busy' | 'ok' } | null>(null)
  const [drag, setDrag] = useState<number | null>(null)
  const board = deck.boards[at] ?? deck.boards[deck.pages[0]!]!
  const press = async (slot: Slot) => {
    if (edit) { ui({ editSlot: { board: board.id, id: slot.id } }); return }
    if (slot.kind === 'folder') { setAt(slot.board); return }
    setState({ id: slot.id, s: 'busy' })
    const ok = await runAction(slot.action.id)
    setState(ok ? { id: slot.id, s: 'ok' } : null)
    if (ok) setTimeout(() => setState((x) => (x?.id === slot.id ? null : x)), 700)
  }
  return (
    <div className={cx('deck', big && 'wide-keys', edit && 'editing')}>
      <div className="deck-bar">
        {board.parent ? <IconButton label="Back" onClick={() => setAt(board.parent!)}><ArrowLeft size={16} /></IconButton> : null}
        {board.parent ? <b>{board.name}</b> : deck.pages.length > 1 || edit ? deck.pages.map((p) => <button key={p} type="button" className="tab" aria-pressed={p === board.id} onClick={() => setAt(p)}>{deck.boards[p]?.name}</button>) : <b>{big ? board.name : ''}</b>}
        {edit && !board.parent && <IconButton label="Add a deck page" onClick={() => setAt(deck.addBoard(`Page ${deck.pages.length + 1}`))}><Plus size={15} /></IconButton>}
        {edit && !board.parent && <IconButton label={`Rename ${board.name}`} onClick={() => void renameBoard(board.id)}><Pencil size={14} /></IconButton>}
        {edit && !board.parent && deck.pages.length > 1 && <IconButton label={`Delete ${board.name}`} onClick={() => void dropPage(board.id).then((ok) => { if (ok) setAt(useDeck.getState().pages[0]!) })}><Trash2 size={14} /></IconButton>}
        <span className="grow" />
        <button type="button" className="link" aria-pressed={edit} onClick={() => setEdit(!edit)}>{edit ? 'Done' : 'Edit'}</button>
      </div>
      <AnimatePresence mode="popLayout" initial={false}>
        <motion.div key={board.id} className="keys" style={{ '--cols': columns ?? deckColumns } as React.CSSProperties} initial={{ opacity: 0, scale: board.parent ? 0.92 : 1.05 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.2 }}>
          {board.slots.map((s, i) => (
            <div key={s.id} className={cx('key-wrap', drag === i && 'dragging')} draggable={edit} onDragStart={(e) => { setDrag(i); e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', s.id) }} onDragEnd={() => setDrag(null)}
              onDragOver={(e) => { if (drag !== null) e.preventDefault() }} onDrop={(e) => { e.preventDefault(); if (drag !== null) deck.moveSlot(board.id, drag, i); setDrag(null) }}
              onKeyDown={(e) => { if (edit && e.altKey && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) { e.preventDefault(); deck.moveSlot(board.id, i, i + (e.key === 'ArrowLeft' ? -1 : 1)) } }}>
              <DeckKey slot={s} editing={edit} state={state?.id === s.id ? state.s : null} onPress={() => void press(s)} />
              {edit && <span className="key-move">
                <IconButton label={`Move ${s.kind === 'action' ? s.action.label : s.label} earlier`} disabled={i === 0} onClick={() => deck.moveSlot(board.id, i, i - 1)}><ChevronLeft size={13} /></IconButton>
                <IconButton label={`Move ${s.kind === 'action' ? s.action.label : s.label} later`} disabled={i === board.slots.length - 1} onClick={() => deck.moveSlot(board.id, i, i + 1)}><ChevronRight size={13} /></IconButton>
              </span>}
            </div>
          ))}
          {(edit || !board.slots.length) && <button type="button" className="key new" onClick={() => ui({ editSlot: { board: board.id, id: null } })}><span className="key-cap"><Plus size={24} /></span><span className="key-label">Add button</span></button>}
        </motion.div>
      </AnimatePresence>
      {!board.slots.length && !board.parent && deck.pages.length === 1 && <p className="deck-start quiet">Nothing here yet. <Button small onClick={() => deck.addStarters()}>Add a few ready-made buttons</Button></p>}
    </div>
  )
}
async function dropPage(id: string): Promise<boolean> {
  const d = useDeck.getState()
  const n = [...boardsUnder(d, id)].reduce((a, b) => a + (d.boards[b]?.slots.filter((s) => s.kind === 'action').length ?? 0), 0)
  if (n && !(await confirmBox({ title: `Delete ${d.boards[id]?.name}?`, body: `${n === 1 ? 'The button on it goes' : `The ${n} buttons on it, folders included, go`} for good.`, yes: 'Delete', danger: true }))) return false
  d.removePage(id)
  return true
}
async function renameBoard(id: string) {
  const d = useDeck.getState()
  const name = await nameBox('Name this page', d.boards[id]?.name)
  if (name) d.renameBoard(id, name)
}
