import { Check, Plus, X } from 'lucide-react'
import { useState } from 'react'
import { drop, moved, paper, putBack, uid, useThings, write } from '../../../store/things'
import { cheer, toast } from '../../../store/ui'
import { Button, cx, Empty, IconButton } from '../../../ui/kit'
import { useMine } from '../../options'
import { options } from '../checklist'
import type { Item } from '../../../core/things'
import { AddLine, Grip, LeftOver, useAllWidgets, useCarry, useWidgetId } from './bits'
import { HeldRow } from '../../../ui/HeldRow'
import { changeLine, removeLine } from '../../rowmenu'

export default function Checklist() {
  const o = useMine(options)
  const id = useWidgetId('checklist')
  const papers = useThings((s) => s.papers)
  const here = useAllWidgets()
  const items = useThings((s) => paper(s, id, 'check')?.items) ?? []
  const [editing, setEditing] = useState<string | null>(null)
  const put = (fn: (x: Item[]) => Item[]) => write(id, 'check', (p) => ({ items: fn(p.items) }))
  const move = (a: string, b: string) => put((x) => moved(x, a, b))
  const carry = useCarry('data-row', move, (x) => { const i = items.find((y) => y.id === x); return i ? { kind: 'text', title: i.text } : null })
  const done = items.filter((i) => i.done)
  const shown = o.done === 'stay' ? items : [...items.filter((i) => !i.done), ...(o.done === 'end' ? done : [])]
  // Several lines pasted at once become several entries.
  const add = (text: string) => { const now = text.split('\n').map((t) => t.trim()).filter(Boolean).slice(0, 200).map((t) => ({ id: uid(), text: t.slice(0, 500), done: false })); put((x) => [...x, ...now].slice(0, 1000)) }
  const tick = (i: Item) => { put((x) => x.map((y) => (y.id === i.id ? { ...y, done: !i.done } : y))); if (!i.done && items.length > 1 && done.length === items.length - 1) cheer() }
  const remove = (i: Item) => { const at = items.findIndex((x) => x.id === i.id); put((x) => x.filter((y) => y.id !== i.id)); toast(`"${i.text}" deleted.`, 'info', { label: 'Undo', run: () => put((x) => putBack(x, i, at)) }) }
  const again = () => { const was = new Set(done.map((i) => i.id)); put((x) => x.map((y) => ({ ...y, done: false }))); toast('Ready to use again.', 'info', { label: 'Undo', run: () => put((x) => x.map((y) => (was.has(y.id) ? { ...y, done: true } : y))) }) }
  const lost = papers.flatMap((p) => (p.kind === 'check' && p.items.length && !here.has(p.id) ? [{ id: p.id, name: p.items.map((i) => i.text).join(', ') }] : []))
  return (
    <div className="tasks checklist" onPaste={(e) => { const t = e.clipboardData.getData('text'); if (t.trim().includes('\n') && !editing) { e.preventDefault(); add(t) } }}>
      <AddLine hint={items.length ? 'Add to the list' : 'Add the first thing'} label="Add to the list" add={add} />
      <ul>{shown.map((i) => (
        <HeldRow name={i.text} menu={() => [{ label: i.done ? 'Not done yet' : 'Done', icon: <Check size={16} />, run: () => tick(i) }, changeLine(() => setEditing(i.id)), 'line', removeLine(() => remove(i))]} give={() => ({ kind: 'text', title: i.text })} key={i.id} data-row={i.id} className={cx(i.done && 'done', carry.held?.id === i.id && 'held', carry.held?.over === i.id && carry.held.id !== i.id && 'over')}>
          <button type="button" className="tick" role="checkbox" aria-checked={i.done} aria-label={i.text} onClick={() => tick(i)}><Check size={13} strokeWidth={3} /></button>
          {editing === i.id
            ? <input autoFocus defaultValue={i.text} aria-label="Change it" maxLength={500} onBlur={(e) => { const v = e.target.value.trim(); if (v && v !== i.text) put((x) => x.map((y) => (y.id === i.id ? { ...y, text: v } : y))); setEditing(null) }} onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); if (e.key === 'Escape') { e.stopPropagation(); setEditing(null) } }} />
            : <button type="button" className="task-text" onClick={() => setEditing(i.id)}>{i.text}</button>}
          <Grip name={i.text} id={i.id} ids={shown.map((x) => x.id)} move={move} start={carry.start} />
          <IconButton label={`Delete ${i.text}`} onClick={() => remove(i)}><X size={14} /></IconButton>
        </HeldRow>
      ))}</ul>
      {!items.length && <Empty title="What goes on this list?" action={<Button small onClick={(e) => e.currentTarget.closest('.checklist')?.querySelector('input')?.focus()}><Plus size={14} /> Add the first thing</Button>}>For things you do again and again, like packing or shopping. Tick them off, then untick them all to use the list again. Paste several lines and each one becomes an entry.</Empty>}
      {!items.length && <LeftOver list={lost} use={(from) => { const old = paper(useThings.getState(), from, 'check'); if (old) { put(() => old.items); drop('papers', [from]) } }} bin={(x) => drop('papers', [x])} />}
      {done.length > 0 && <p className="list-foot">{o.count && <span>{done.length} of {items.length} done</span>}<button type="button" className="link" onClick={again}>Untick all</button></p>}
    </div>
  )
}
