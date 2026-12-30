import { AppWindow, ArrowLeft, ChevronLeft, ChevronRight, CircleDot, Monitor, Pencil, Plus, ShieldAlert, Trash2 } from 'lucide-react'
import { AnimatePresence, motion } from 'motion/react'
import { lazy, Suspense, useState } from 'react'
import { boardsUnder, needsDesktop } from '../core/actions'
import type { Slot } from '../core/types'
import { frontPage, useKeyNow } from '../engine/keys'
import { startRecording } from '../engine/recorder'
import { runAction, slideAction } from '../engine/run'
import { caps, platform } from '../platform'
import { isTrusted, useDeck } from '../store/deck'
import { useSystem } from '../store/keys'
import { useLinked } from '../store/linked'
import { buzz } from '../phone/buzz'
import { useSettings } from '../store/settings'
import { confirmBox, nameBox, toast, ui } from '../store/ui'
import { Sign } from '../widgets/landing'
import { Button, cx, IconButton } from './kit'
import { PageApps } from './PageApps'
import { inkOn, KeyFace } from './KeyFace'

export { inkOn }
const LinkedDeck = lazy(() => import('../phone/Linked').then((m) => ({ default: m.LinkedDeck })))

export function DeckKey({ slot, onPress, editing, state }: { slot: Slot; onPress: () => void; editing?: boolean; state?: 'busy' | 'ok' | null }) {
  const action = slot.kind === 'action' ? slot.action : null
  const now = useKeyNow(action)
  const face = action ?? (slot as Exclude<Slot, { kind: 'action' }>)
  const locked = !!action && needsDesktop(action) && !caps.commands
  const review = !!action && !locked && !isTrusted(action)
  const kind = !action ? 'folder' : action.slide ? 'slider' : action.shows ? 'switch' : 'button'
  return (
    <KeyFace k={{ kind, label: face.label, icon: face.icon, color: face.color }} now={locked ? null : now} className={cx(locked && 'locked', state)} onPress={onPress}
      onSlide={action?.slide && !editing && !locked && !review ? (v) => void slideAction(action.id, v) : undefined}
      also={`${locked ? ', needs the desktop app' : ''}${review ? ', needs review' : ''}`} title={locked ? 'Needs the desktop app' : now?.soft ? `${face.label}. Shows what was pressed last.` : face.label}
      tag={locked ? <span className="key-tag"><Monitor size={11} aria-hidden /><span>Desktop app</span></span> : review ? <span className="key-tag"><ShieldAlert size={11} aria-hidden /><span>Review</span></span> : undefined}>
      {editing && <span className="key-edit"><Pencil size={12} aria-hidden /></span>}
    </KeyFace>
  )
}

export function DeckGrid({ big, columns, page }: { big?: boolean; columns?: number; page?: string }) {
  const deck = useDeck()
  const { deckColumns } = useSettings()
  const [at, setAt] = useState(page ?? deck.pages[0]!)
  const [edit, setEdit] = useState(false)
  const [state, setState] = useState<{ id: string; s: 'busy' | 'ok' } | null>(null)
  const [drag, setDrag] = useState<number | null>(null)
  const [over, setOver] = useState<number | null>(null)
  const letGo = (to: number) => {
    const from = drag, id = from !== null && board.slots[from]?.id
    setDrag(null); setOver(null)
    if (from === null || !id || from === to) return
    deck.moveSlot(board.id, from, to)
    toast('Button moved.', 'good', { label: 'Undo', run: () => { const d = useDeck.getState(), now = d.boards[board.id]?.slots ?? []; d.moveSlot(board.id, now.findIndex((x) => x.id === id), Math.min(from, now.length - 1)) } })
  }
  const [apps, setApps] = useState(false)
  // A website that is paired with the desktop app has its buttons next to its own.
  const linked = useLinked((s) => !!s.paired) && !caps.desktop && !page
  const [there, setThere] = useState(false)
  // The page of the app in front comes up by itself, and afterwards the one from before is back.
  const front = frontPage(deck, useSystem((s) => s.front))
  const [was, setWas] = useState<{ front: string | null; at: string }>({ front: null, at })
  if (!page && !edit && front !== was.front) { setWas({ front, at: was.front ? was.at : at }); setAt(front ?? was.at) }
  const board = deck.boards[at] ?? deck.boards[deck.pages[0]!]!
  const press = async (slot: Slot) => {
    buzz()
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
        {board.parent ? <b>{board.name}</b> : deck.pages.length > 1 || edit || linked ? deck.pages.map((p) => <button key={p} type="button" className="tab" aria-pressed={p === board.id && !there} onClick={() => { setAt(p); setThere(false) }}>{deck.boards[p]?.name}</button>) : <b>{big ? board.name : ''}</b>}
        {linked && !edit && !board.parent && <button type="button" className="tab" aria-pressed={there} onClick={() => setThere(true)}><Monitor size={13} aria-hidden /> Your computer</button>}
        {edit && !board.parent && <IconButton label="Add a deck page" onClick={() => setAt(deck.addBoard(`Page ${deck.pages.length + 1}`))}><Plus size={15} /></IconButton>}
        {edit && !board.parent && <IconButton label={`Rename ${board.name}`} onClick={() => void renameBoard(board.id)}><Pencil size={14} /></IconButton>}
        {edit && !board.parent && deck.pages.length > 1 && <IconButton label={`Delete ${board.name}`} onClick={() => void dropPage(board.id).then((ok) => { if (ok) setAt(useDeck.getState().pages[0]!) })}><Trash2 size={14} /></IconButton>}
        {edit && <IconButton label={`Apps for ${board.name}`} aria-pressed={!!board.apps} onClick={() => setApps(true)}><AppWindow size={15} /></IconButton>}
        <span className="grow" />
        {/* What is recorded ends up in the editor, which only the main window has room for. */}
        {edit && platform.role === 'main' && <button type="button" className="link rec" onClick={() => { setEdit(false); startRecording(board.id) }}><CircleDot size={14} aria-hidden /> Record</button>}
        {!(there && linked) && <button type="button" className="link" aria-pressed={edit} onClick={() => setEdit(!edit)}>{edit ? 'Done' : 'Edit'}</button>}
      </div>
      {there && linked ? <div className="deck-there" style={{ '--cols': columns ?? deckColumns } as React.CSSProperties}><Suspense fallback={null}><LinkedDeck /></Suspense></div> : <AnimatePresence mode="popLayout" initial={false}>
        <motion.div key={board.id} className="keys" style={{ '--cols': columns ?? deckColumns } as React.CSSProperties} initial={{ opacity: 0, scale: board.parent ? 0.92 : 1.05 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.2 }}>
          {board.slots.map((s, i) => (
            <div key={s.id} className={cx('key-wrap', drag === i && 'dragging')} draggable={edit} onDragStart={(e) => { setDrag(i); e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', s.id) }} onDragEnd={() => { setDrag(null); setOver(null) }}
              onDragOver={(e) => { if (drag === null) return; e.preventDefault(); if (over !== i) setOver(i) }} onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver((x) => (x === i ? null : x)) }} onDrop={(e) => { e.preventDefault(); letGo(i) }}
              onKeyDown={(e) => { if (edit && e.altKey && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) { e.preventDefault(); deck.moveSlot(board.id, i, i + (e.key === 'ArrowLeft' ? -1 : 1)) } }}>
              <DeckKey slot={s} editing={edit} state={state?.id === s.id ? state.s : null} onPress={() => void press(s)} />
              {drag !== null && over === i && drag !== i && <Sign says="Drop to move it here" />}
              {edit && <span className="key-move">
                <IconButton label={`Move ${s.kind === 'action' ? s.action.label : s.label} earlier`} disabled={i === 0} onClick={() => deck.moveSlot(board.id, i, i - 1)}><ChevronLeft size={13} /></IconButton>
                <IconButton label={`Move ${s.kind === 'action' ? s.action.label : s.label} later`} disabled={i === board.slots.length - 1} onClick={() => deck.moveSlot(board.id, i, i + 1)}><ChevronRight size={13} /></IconButton>
              </span>}
            </div>
          ))}
          {(edit || !board.slots.length) && <button type="button" className="key new" onClick={() => ui({ editSlot: { board: board.id, id: null } })}><span className="key-cap"><Plus size={24} /></span><span className="key-label">Add button</span></button>}
        </motion.div>
      </AnimatePresence>}
      {apps && <PageApps board={board} close={() => setApps(false)} />}
      {!board.slots.length && !(there && linked) && <div className="empty deck-start"><b>Your own buttons go here</b><p>One press on a button does something for you, or a few things in a row. Press Add button to make your first one{!board.parent && deck.pages.length === 1 ? ', or start with some that are ready' : ''}.</p>{!board.parent && deck.pages.length === 1 && <Button small onClick={() => deck.addStarters()}><Plus size={14} /> Add a few ready-made buttons</Button>}</div>}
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
