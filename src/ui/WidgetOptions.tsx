import { useEffect, useRef } from 'react'
import { choices, fit, valuesOf, type Option, type Options, type Value } from '../core/options'
import { infoOf, settingsOf } from '../modes/blocks'
import { isBlock, partsOf, placeOf, setWidget, useContents } from '../store/contents'
import { activeProfile, useLayout, type Page, type WidgetRef, type WidgetType } from '../store/layout'
import { ui, useUi } from '../store/ui'
import { change, changeMode } from '../store/undo'
import { WIDGETS } from '../widgets'
import { COMMON } from '../widgets/options'
import { Button, Dialog, Row, Segmented, Slider, Switch } from './kit'
import { Dress } from './Dress'

export function Field({ o, v, set }: { o: Option; v: Value; set: (v: Value | undefined) => void }) {
  switch (o.kind) {
    case 'switch': return <Row title={o.name} hint={o.hint}><Switch label={o.name} on={v as boolean} set={set} /></Row>
    case 'number': return <Row title={o.name} hint={o.hint}><Slider label={o.name} min={o.min} max={o.max} step={o.step} value={v as number} show={o.show} set={set} /></Row>
    case 'text': return <Row title={o.name} hint={o.hint}><input aria-label={o.name} placeholder={o.placeholder} maxLength={o.max} value={v as string} onChange={(e) => set(e.target.value || undefined)} /></Row>
    case 'color': return <Row title={o.name} hint={o.hint}><span className="btn-line"><input type="color" aria-label={o.name} value={(v as string) || '#ffcb70'} onChange={(e) => set(e.target.value)} />{v ? <Button small onClick={() => set(undefined)}>Use the theme's</Button> : <small className="quiet">As the theme</small>}</span></Row>
    case 'pick': {
      const now = choices(o)
      const all = now.some((c) => c.id === v) ? now : [...now, { id: v as string, name: v as string }]
      return (
        <Row title={o.name} hint={o.hint}>
          {all.length < 4
            ? <Segmented label={o.name} value={v as string} set={set} options={all} />
            : <select aria-label={o.name} value={v as string} onChange={(e) => set(e.target.value)}>{all.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>}
        </Row>
      )
    }
  }
}

/** These have a panel of their own, see ./Dress.tsx. */
const { paint: _p, fade: _f, photo: _i, ...PLAIN } = COMMON

export function WidgetOptions() {
  const at = useUi((s) => s.editWidget)
  return !at ? null : at.page ? <Sheet key={at.id} id={at.id} page={at.page} /> : <PartSheet key={at.id} id={at.id} />
}

/** Settings of one widget. Everything shows at once behind the dialog, and closing it makes one step to undo. */
function Sheet({ id, page }: { id: string; page: string }) {
  const here = useLayout((s) => activeProfile(s).pages.find((p) => p.id === page) ?? s.profiles.flatMap((p) => p.pages).find((p) => p.id === page))
  const w = here?.items.flatMap((x) => x.widgets).find((x) => x.id === id)
  const def = w && WIDGETS[w.type as WidgetType]
  const before = useRef<Page | undefined>(here)
  // Taken away in another window, or another page is open now.
  useEffect(() => { if (!w) ui({ editWidget: null }) }, [w])
  if (!w || !def) return null
  const close = () => { if (before.current) change(`Change ${def.name}`, () => {}, before.current); ui({ editWidget: null }) }
  return <Fields w={w} close={close} />
}

/** The same for a part of a mode. */
function PartSheet({ id }: { id: string }) {
  const place = placeOf(id)
  const list = useContents((s) => (place ? partsOf(s, place) : null))
  const w = list?.find((x) => x.id === id)
  const before = useRef(list)
  useEffect(() => { if (!w) ui({ editWidget: null }) }, [w])
  if (!w || !place) return null
  return <Fields w={w} close={() => { if (before.current) changeMode(`Change ${infoOf(w.type)!.name}`, place, () => {}, before.current); ui({ editWidget: null }) }} />
}

function Fields({ w, close }: { w: WidgetRef; close: () => void }) {
  const fields = (options: Options) => {
    const v = valuesOf(options, w.set)
    // What is as it was at first is not kept, so a better first setting in a later version reaches it.
    return Object.entries(options).map(([k, o]) => <Field key={k} o={o} v={v[k]!} set={(x) => setWidget(w.id, { [k]: x === undefined || fit(o, x) === o.first ? undefined : fit(o, x) })} />)
  }
  return (
    <Dialog open onClose={close} title={infoOf(w.type)!.name} className="drawer" footer={<>{w.set && <Button onClick={() => setWidget(w.id, Object.fromEntries(Object.keys(w.set!).map((k) => [k, undefined])))}>Start over</Button>}<span className="grow" /><Button tone="main" onClick={close}>Done</Button></>}>
      {fields(settingsOf(w.type))}
      {!isBlock(w.type) && <><Dress w={w} />{fields(PLAIN)}</>}
    </Dialog>
  )
}
