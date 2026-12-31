import { ExternalLink, Link as LinkIcon, Pencil, Plus } from 'lucide-react'
import { useState } from 'react'
import { hostOf, toUrl } from '../../../core/embed'
import type { Shortcut } from '../../../core/things'
import { platform } from '../../../platform'
import { drop as remove, moved, paper, putBack, uid, useThings, write } from '../../../store/things'
import { toast } from '../../../store/ui'
import { cx, IconButton } from '../../../ui/kit'
import { useMine } from '../../options'
import { options } from '../quicklinks'
import { hasFiles, hasLink, hasText, useLanding } from '../../landing'
import { AddLine, copy, Edit, F, LeftOver, useAllWidgets, useCarry, useWidgetId } from './bits'
import { HeldRow } from '../../../ui/HeldRow'
import { changeLine, removeLine } from '../../rowmenu'

/** "bcourses.berkeley.edu" reads as "Bcourses". */
const nameFrom = (url: string) => { const h = hostOf(url).split('.'); const n = h.length > 2 ? h[0]! : (h.at(-2) ?? h[0]!); return n[0]!.toUpperCase() + n.slice(1) }
/** A page always gets the same one of the five colors, so it is quick to find. */
const color = (url: string) => [...hostOf(url)].reduce((a, c) => a + c.charCodeAt(0), 0) % 5

export default function QuickLinks() {
  const o = useMine(options)
  const id = useWidgetId('quicklinks')
  const links = useThings((s) => paper(s, id, 'links')?.links) ?? []
  const papers = useThings((s) => s.papers)
  const here = useAllWidgets()
  const [form, setForm] = useState<Shortcut | null>(null)
  const [adding, setAdding] = useState(false)
  const put = (fn: (x: Shortcut[]) => Shortcut[]) => write(id, 'links', (p) => ({ links: fn(p.links) }))
  const move = (a: string, b: string) => put((x) => moved(x, a, b))
  const carry = useCarry('data-row', move, (x) => { const l = links.find((y) => y.id === x); return l ? { kind: 'link', title: l.title, url: l.url } : null })
  const add = (text: string, dropped = false) => {
    // "Canvas bcourses.berkeley.edu" or only the address.
    const parts = text.trim().split(/\s+/)
    const url = toUrl(parts.at(-1)!)
    if (!url) { toast('Add a web address, like example.com.', 'bad'); return false }
    if (links.length >= 200) { toast('200 links are the most that fit here.', 'bad'); return false }
    const link = { id: uid(), title: parts.slice(0, -1).join(' ').slice(0, 80) || nameFrom(url), url }
    put((x) => [...x, link]); setAdding(false)
    if (dropped) toast('Link added.', 'good', { label: 'Undo', run: () => put((x) => x.filter((y) => y.id !== link.id)) })
  }
  // An open form takes text by itself, right where it is let go.
  const { ref, sign } = useLanding(
    (d) => (hasFiles(d) && !hasLink(d) ? { says: 'Only links can go here', no: true } : !hasLink(d) && !hasText(d) ? null : links.length >= 200 ? { says: '200 links are the most that fit here', no: true } : { says: 'Drop to add a link' }),
    (d) => { const t = (d.getData('text/uri-list') || d.getData('text')).split('\n').find((x) => x && !x.startsWith('#')); if (t) add(t.trim(), true) }, !form)
  const bin = (l: Shortcut) => { const was = links.findIndex((x) => x.id === l.id); put((x) => x.filter((y) => y.id !== l.id)); toast(`"${l.title}" deleted.`, 'info', { label: 'Undo', run: () => put((x) => putBack(x, l, was)) }) }
  const lost = papers.flatMap((p) => (p.kind === 'links' && p.links.length && !here.has(p.id) ? [{ id: p.id, name: p.links.map((l) => l.title).join(', ') }] : []))
  const list = o.look === 'list'
  const at = form ? links.findIndex((l) => l.id === form.id) : -1
  return (
    <div className={cx('qlinks', list ? 'as-list' : 'as-tiles')} ref={ref}>
      {sign}
      {!links.length && <><div className="empty"><b>Pages you open a lot</b><p>Keep the pages you use most here, one press away. Type an address below to add the first one.<span className="by-mouse"> You can also drop a link here.</span></p></div><AddLine hint="example.com" label="Add a link" add={add} /><LeftOver list={lost} use={(from) => { const old = paper(useThings.getState(), from, 'links'); if (old) { put(() => old.links); remove('papers', [from]) } }} bin={(x) => remove('papers', [x])} /></>}
      {links.length > 0 && <ul>
        {links.map((l) => (
          <HeldRow name={l.title} menu={() => [{ label: 'Open', icon: <ExternalLink size={16} />, run: () => void platform.openUrl(l.url) }, { label: 'Copy the link', icon: <LinkIcon size={16} />, run: () => void copy(l.url, 'Link copied') }, changeLine(() => setForm(l)), 'line', removeLine(() => bin(l))]} give={() => ({ kind: 'link', title: l.title, url: l.url })} key={l.id} data-row={l.id} className={cx(carry.held?.id === l.id && 'held', carry.held?.over === l.id && carry.held.id !== l.id && 'over')}>
            <a href={l.url} target="_blank" rel="noreferrer" draggable={false} title={hostOf(l.url)} onPointerDown={carry.start(l.id, l.title, true)} onClick={(e) => { e.preventDefault(); platform.openUrl(l.url) }}><i data-tint={color(l.url) + 1} aria-hidden>{[...l.title][0]!.toUpperCase()}</i><span><b>{l.title}</b>{list && <small>{hostOf(l.url)}</small>}</span></a>
            <IconButton label={`Change ${l.title}`} onClick={() => setForm(l)}><Pencil size={13} /></IconButton>
          </HeldRow>
        ))}
        {!adding && <li><button type="button" className="link-add" onClick={() => setAdding(true)}><i aria-hidden><Plus size={16} /></i><span>Add</span></button></li>}
      </ul>}
      {adding && links.length > 0 && <div onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); setAdding(false) } }}><AddLine hint="Canvas example.com" label="Add a link" add={add} focus /></div>}
      {form && <Form key={form.id} first={form} at={at} of={links.length} close={() => setForm(null)} save={(l, to) => put((x) => { const next = x.map((y) => (y.id === l.id ? l : y)); return next[to] ? moved(next, l.id, next[to].id) : next })}
        bin={() => bin(form)} />}
    </div>
  )
}

function Form({ first, at, of, close, save, bin }: { first: Shortcut; at: number; of: number; close: () => void; save: (l: Shortcut, to: number) => void; bin: () => void }) {
  const [title, setTitle] = useState(first.title)
  const [link, setLink] = useState(first.url)
  const [to, setTo] = useState(at)
  const url = toUrl(link)
  return (
    <Edit title={first.title} onClose={close} can={!!title.trim() && !!url} onSave={() => save({ id: first.id, title: title.trim(), url: url! }, to)} onDelete={bin}>
      <F name="Name" wide><input data-first value={title} maxLength={80} onChange={(e) => setTitle(e.target.value)} /></F>
      <F name="Address" wide><input inputMode="url" value={link} onChange={(e) => setLink(e.target.value)} /></F>
      {!url && <p className="error all">That is not a web address.</p>}
      {of > 1 && <F name="Place"><select value={to} onChange={(e) => setTo(+e.target.value)}>{Array.from({ length: of }, (_, i) => <option key={i} value={i}>{i + 1} of {of}</option>)}</select></F>}
    </Edit>
  )
}
