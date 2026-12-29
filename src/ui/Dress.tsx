import { ImagePlus, Palette, Shuffle, X } from 'lucide-react'
import { useState } from 'react'
import type { Value } from '../core/options'
import { isBlock, partsOf, placeOf, setWidget, useContents } from '../store/contents'
import { activePage, useLayout, type WidgetRef } from '../store/layout'
import { putPicture } from '../store/pictures'
import { uid } from '../store/persist'
import { toast } from '../store/ui'
import { change } from '../store/undo'
import { SWATCHES } from '../theme/skin'
import { Button, cx, pickFile, Radios, Row } from './kit'

const DRESS = ['paint', 'fade', 'photo', 'font', 'corners', 'accent'] as const
type Patch = Record<string, Value | undefined>
/** The widgets that are around this one: on its page, or in its mode. */
const around = (id: string): WidgetRef[] => {
  const place = placeOf(id)
  if (place) return partsOf(useContents.getState(), place).filter((x) => !isBlock(x.type))
  const pages = useLayout.getState().profiles.flatMap((p) => p.pages)
  return pages.find((p) => p.items.some((i) => i.widgets.some((x) => x.id === id)))?.items.flatMap((i) => i.widgets) ?? []
}

/** What a widget wears: a ready color or one of your own, a fade, or a photo. Whatever is picked, its text stays readable. */
export function Dress({ w }: { w: WidgetRef }) {
  const [busy, setBusy] = useState(false)
  const set = (p: Patch) => setWidget(w.id, p)
  const text = (k: string) => (typeof w.set?.[k] === 'string' ? (w.set[k] as string) : '')
  const paint = text('paint'), fade = text('fade'), photo = text('photo')
  const ready = SWATCHES.find((s) => s.from === paint && s.to === fade)?.id
  const pick = async () => {
    const [f] = await pickFile('image/*')
    if (!f) return
    const id = uid()
    setBusy(true)
    try { await putPicture(id, f); set({ photo: id }) } catch (e) { toast((e as Error).message, 'bad') } finally { setBusy(false) }
  }
  const everywhere = () => {
    const now = Object.fromEntries(DRESS.map((k) => [k, w.set?.[k]]))
    const all = around(w.id)
    for (const x of all) if (x.id !== w.id) setWidget(x.id, now)
    toast(`All ${all.length} widgets here wear this now.`, 'good')
  }
  return (
    <section className="dress" aria-label="Style">
      <h3>Style</h3>
      <Radios className="swatches" label="Card color">
        <button type="button" role="radio" aria-checked={!paint && !photo} aria-label="As the theme" title="As the theme" className="sw-theme" onClick={() => set({ paint: undefined, fade: undefined, photo: undefined })}><Palette size={16} /></button>
        {SWATCHES.map((s) => <button key={s.id} type="button" role="radio" aria-checked={!photo && ready === s.id} aria-label={s.name} title={s.name} style={{ background: `linear-gradient(160deg, ${s.from}, ${s.to})` }} onClick={() => set({ paint: s.from, fade: s.to, photo: undefined })} />)}
      </Radios>
      <Row title="Your own color" hint="The second one is what it fades into.">
        <span className="btn-line">
          <input type="color" aria-label="Card color" value={paint || '#ffd3dd'} onChange={(e) => set({ paint: e.target.value, photo: undefined })} />
          <input type="color" aria-label="Fades into" value={fade || paint || '#fff0ec'} onChange={(e) => set({ paint: paint || '#ffd3dd', fade: e.target.value, photo: undefined })} />
        </span>
      </Row>
      <Row title="Photo behind it" hint="Stays on this device.">
        <span className="btn-line"><Button small disabled={busy} onClick={() => void pick()}><ImagePlus size={14} /> {photo ? 'Another' : 'Choose'}</Button>{photo && <Button small onClick={() => set({ photo: undefined })}><X size={14} /> Remove</Button>}</span>
      </Row>
      <Button small className={cx('dress-all')} onClick={everywhere}>Use this style for every widget here</Button>
    </section>
  )
}

/** Colors for a whole page at once. */
export function DressAll() {
  const page = useLayout(activePage)
  const list = page.items.flatMap((i) => i.widgets)
  if (!list.length) return null
  const each = (what: string, f: (i: number) => Patch) => change(what, () => list.forEach((w, i) => setWidget(w.id, f(i))))
  const shuffle = () => {
    const soft = SWATCHES.slice(0, 8)
    // Neighbors never get the same one: a random start, and then around in one direction.
    const from = Math.floor(Math.random() * soft.length), by = [1, 3, 5][Math.floor(Math.random() * 3)]!
    each('Color the widgets', (i) => { const s = soft[(from + i * by) % soft.length]!; return { paint: s.from, fade: s.to, photo: undefined } })
  }
  const any = list.some((w) => DRESS.some((k) => w.set?.[k] !== undefined))
  return (
    <div className="dress-page">
      <Row title="Widget colors" hint="Works with every theme. For one widget: Edit layout, its menu, Change this widget.">
        <span className="btn-line"><Button small onClick={shuffle}><Shuffle size={14} /> Mix pastels</Button>{any && <Button small onClick={() => each('Clear the colors', () => Object.fromEntries(DRESS.map((k) => [k, undefined])))}>Clear</Button>}</span>
      </Row>
    </div>
  )
}
