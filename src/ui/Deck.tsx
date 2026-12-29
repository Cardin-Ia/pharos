import { ArrowLeft, Monitor, Pencil, Plus, ShieldAlert } from 'lucide-react'
import { AnimatePresence, motion } from 'motion/react'
import { useState } from 'react'
import { needsDesktop } from '../core/actions'
import type { Slot } from '../core/types'
import { runAction } from '../engine/run'
import { caps } from '../platform'
import { isTrusted, useDeck } from '../store/deck'
import { useSettings } from '../store/settings'
import { nameBox, ui } from '../store/ui'
import { cx, IconButton } from './kit'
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
      {locked && <span className="key-tag"><Monitor size={11} aria-hidden /> Desktop app</span>}
      {review && <span className="key-tag"><ShieldAlert size={11} aria-hidden /> Review</span>}
      {editing && <span className="key-edit"><Pencil size={12} aria-hidden /></span>}
    </button>
  )
}

export function DeckGrid({ big, columns }: { big?: boolean; columns?: number }) {
  const deck = useDeck()
  const { deckColumns } = useSettings()
  const [at, setAt] = useState(deck.pages[0]!)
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
    <div className={cx('deck', big && 'big', edit && 'editing')}>
      <div className="deck-bar">
        {board.parent ? <IconButton label="Back" onClick={() => setAt(board.parent!)}><ArrowLeft size={16} /></IconButton> : null}
        {board.parent ? <b>{board.name}</b> : deck.pages.length > 1 || edit ? deck.pages.map((p) => <button key={p} type="button" className="tab" aria-pressed={p === board.id} onClick={() => (edit && p === board.id ? void renameBoard(p) : setAt(p))}>{deck.boards[p]?.name}</button>) : <b>{big ? board.name : ''}</b>}
        {edit && !board.parent && <IconButton label="Add a deck page" onClick={() => setAt(deck.addBoard(`Page ${deck.pages.length + 1}`))}><Plus size={15} /></IconButton>}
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
            </div>
          ))}
          {(edit || !board.slots.length) && <button type="button" className="key new" onClick={() => ui({ editSlot: { board: board.id, id: null } })}><span className="key-cap"><Plus size={24} /></span><span className="key-label">Add button</span></button>}
        </motion.div>
      </AnimatePresence>
    </div>
  )
}
async function renameBoard(id: string) {
  const d = useDeck.getState()
  const name = await nameBox('Name this page', d.boards[id]?.name)
  if (name) d.renameBoard(id, name)
}
