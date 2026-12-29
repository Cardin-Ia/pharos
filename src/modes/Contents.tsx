import { PictureInPicture2, Plus, Redo2, Search, SlidersHorizontal, Undo2, X } from 'lucide-react'
import { useState } from 'react'
import { caps } from '../platform'
import { LIMITS } from '../popout/Offer'
import { popKind, popOut } from '../popout/pops'
import { BLOCKS, isBlock, isPlace, fitsIn, MOST, partsOf, PLACES, single, useContents, type Place, type Size } from '../store/contents'
import { uid } from '../store/persist'
import { ui, useUi } from '../store/ui'
import { changeMode, redo, undo, useUndo } from '../store/undo'
import { Icon } from '../ui/Icon'
import { Button, cx, DesktopBadge, Dialog, IconButton, Segmented } from '../ui/kit'
import { onlyDesktop, WIDGETS } from '../widgets'
import { Grip, useCarry } from '../widgets/more/views/bits'
import { firstSize, infoOf, PLACE_INFO, settingsOf } from './blocks'

const ABOUT: Record<Place, string> = {
  island: 'What opens when you press the island, from top to bottom.',
  dock: 'The strip, from top to bottom. A widget gets a button there and opens next to it.',
  deck: 'What is on the big screen of buttons, from top to bottom. The buttons themselves are set up on the deck.',
  tray: caps.tray ? 'What drops from the icon near the clock.' : 'What drops from the icon near the clock in the desktop app. Here it can pop out, and what you choose goes along in an export.',
  minimal: 'What is on the quiet page, from top to bottom.',
}
const SIZES: { id: Size; name: string }[] = [{ id: 's', name: 'S' }, { id: 'm', name: 'M' }, { id: 'l', name: 'L' }]

/** What each mode holds. Every change shows behind the drawer right away and is one step to undo. */
export function ContentsSheet() {
  const tab = useUi((s) => s.settingsTab)
  const place: Place = isPlace(tab) ? tab : 'island'
  const list = useContents((s) => partsOf(s, place))
  const own = useContents((s) => !!s.by[place])
  const { add, move, remove, resize, put } = useContents.getState()
  const { past, next } = useUndo()
  const [q, setQ] = useState('')
  const [told, tell] = useState('')
  const ids = list.map((p) => p.id)
  const full = list.length >= MOST
  const nameOf = (id: string) => { const p = list.find((x) => x.id === id); return p ? infoOf(p.type)?.name ?? '' : '' }
  const shift = (id: string, onto: string) => { changeMode(`Move ${nameOf(id)}`, place, () => move(place, id, onto)); tell(`${nameOf(id)} is number ${ids.indexOf(onto) + 1} of ${ids.length}`) }
  const { held, start } = useCarry('data-part', (id, onto) => shift(id, onto))
  const put1 = (type: string) => {
    const d = infoOf(type)!
    const id = uid()
    changeMode(`Add ${d.name}`, place, () => add(place, { id, type, size: 'size' in d ? firstSize(d.size) : 'm' }))
    // Another window may have taken the last place in the meantime.
    tell(partsOf(useContents.getState(), place).some((x) => x.id === id) ? `${d.name} added to ${PLACE_INFO[place].it}` : `${d.name} was not added.`)
  }
  const has = (x: { name: string; about: string; words?: string }) => q.toLowerCase().split(/\s+/).every((w) => `${x.name} ${x.about} ${x.words ?? ''}`.toLowerCase().includes(w))
  const blocks = Object.keys(BLOCKS).filter((t) => fitsIn(t, place) && !(single(t) && list.some((p) => p.type === t)) && has(infoOf(t)!))
  const widgets = Object.entries(WIDGETS).filter(([, w]) => has(w))
  const close = () => ui({ sheet: 'none' })
  const row = (t: string) => { const d = infoOf(t)!; return <li key={t}><button type="button" disabled={full} onClick={() => put1(t)}><span className="glyph" aria-hidden><Icon name={d.icon} size={20} /></span><span><b>{d.name}{!isBlock(t) && onlyDesktop(t) && <DesktopBadge />}</b><small>{full ? 'No room. Take something out first.' : d.about}</small></span><Plus size={16} aria-hidden /></button></li> }
  return (
    <Dialog open onClose={close} title="What is in each mode" className="drawer contents" footer={<>
      <IconButton label={past.length ? `Undo: ${past.at(-1)!.what}` : 'Nothing to undo'} aria-disabled={!past.length} onClick={undo}><Undo2 size={17} /></IconButton>
      <IconButton label={next.length ? `Redo: ${next.at(-1)!.what}` : 'Nothing to redo'} aria-disabled={!next.length} onClick={redo}><Redo2 size={17} /></IconButton>
      {own && <Button onClick={() => changeMode(`Start over with ${PLACE_INFO[place].it}`, place, () => put(place, undefined))}>Start over</Button>}
      <span className="grow" /><Button aria-label="Pop out" onClick={() => { void popOut(`m:${place}`); close() }}><PictureInPicture2 size={15} /><span className="word">Pop out</span></Button><Button tone="main" onClick={close}>Done</Button></>}>
      <div className="place-tabs"><Segmented label="Mode" value={place} set={(p) => ui({ settingsTab: p })} options={PLACES.map((p) => ({ id: p, name: PLACE_INFO[p].name }))} /></div>
      <p className="quiet">{ABOUT[place]}</p>
      <ol className="part-rows">
        {list.map((p) => {
          const d = infoOf(p.type)
          if (!d) return null
          const own = typeof p.set?.title === 'string' ? p.set.title.trim() : ''
          return (
            <li key={p.id} data-part={p.id} className={cx(held?.id === p.id && 'held', held?.over === p.id && 'over')}>
              <Grip name={d.name} id={p.id} ids={ids} move={shift} start={start} />
              <span className="glyph" aria-hidden><Icon name={d.icon} size={17} /></span>
              <span className="part-name"><b>{own || d.name}</b>{own && <small>{d.name}</small>}</span>
              {!isBlock(p.type) && <Segmented label={`Size of ${d.name}`} value={p.size} set={(s) => changeMode(`Resize ${d.name}`, place, () => resize(place, p.id, s))} options={SIZES} />}
              {(!isBlock(p.type) || Object.keys(settingsOf(p.type)).length > 0) && <IconButton label={`Change ${d.name}`} onClick={() => ui({ editWidget: { id: p.id } })}><SlidersHorizontal size={15} /></IconButton>}
              <IconButton label={`Take ${d.name} out`} onClick={() => changeMode(`Take out ${d.name}`, place, () => remove(place, p.id))}><X size={15} /></IconButton>
            </li>
          )
        })}
        {!list.length && <li className="quiet">Nothing in here. Add something below.</li>}
      </ol>
      <span className="sr" aria-live="polite">{told}</span>
      <p className="fine">Pop out opens it as a small dashboard of its own. {LIMITS[popKind()]}</p>
      <label className="find wide"><Search size={15} aria-hidden /><input aria-label="Find something to add" placeholder="Find something to add" value={q} onChange={(e) => setQ(e.target.value)} /></label>
      {full && <p className="warn" role="status">This mode is full. It holds {MOST} parts and widgets, so take one out before you add another.</p>}
      {blocks.length > 0 && <section className="shelf"><h3>Parts</h3><ul className="picker">{blocks.map(row)}</ul></section>}
      {widgets.length > 0 && <section className="shelf"><h3>Widgets</h3><ul className="picker">{widgets.map(([t]) => row(t))}</ul></section>}
      {!blocks.length && !widgets.length && <p className="quiet">Nothing like that.</p>}
    </Dialog>
  )
}
