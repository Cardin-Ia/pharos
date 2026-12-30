import { X } from 'lucide-react'
import { lazy, Suspense, useEffect, useMemo, useState, type ComponentType } from 'react'
import { Arrivals } from '../app/Arrivals'
import { DemoLabel } from '../app/Bars'
import { firstSize, PLACE_INFO } from '../modes/blocks'
import { Cards, Panel } from '../modes/Parts'
import { platform } from '../platform'
import { PREFIX } from '../platform/storage'
import { isBlock, partsOf, useContents, type Part, type Place } from '../store/contents'
import { stayBy, useLayout, type Page, type WidgetRef } from '../store/layout'
import { Beam } from '../ui/Beam'
import { Button, Empty, IconButton } from '../ui/kit'
import { WidgetCard } from '../ui/WidgetCard'
import { WIDGETS } from '../widgets'
import { closeMe, heldIn, HERE, holds, Inside, popped, sayDrawn, widgetOf, type Show } from './pops'

import { useCrew } from '../crew/state'
const Crew = lazy(() => import('../crew/Crew'))
const Buddy = lazy(() => import('../buddies/Buddy'))
/** Parts of the app that are not widgets and can pop out too, by the name in `x:<name>`. */
const EXTRAS: Record<string, { name: string; view: ComponentType }> = {
  player: { name: 'Mini player', view: lazy(() => import('../widgets/mini').then((m) => ({ default: m.MiniOut }))) },
}

/** The widgets of a page in the order they stand in, each about as big as it is there. */
function partsOfPage(p: Page): Part[] {
  const at = new Map((p.layouts.lg ?? []).map((c) => [c.i, c]))
  const order = [...p.items].sort((a, b) => { const [x, y] = [at.get(a.id), at.get(b.id)]; return (x?.y ?? 0) - (y?.y ?? 0) || (x?.x ?? 0) - (y?.x ?? 0) })
  return order.flatMap((i) => i.widgets.map((w) => ({ ...w, size: firstSize(at.get(i.id) ?? { w: 4, h: 4 }) })))
}

/** Finds what is meant by it, as it is saved right now. */
function useWhat(show: Show) {
  const profiles = useLayout((s) => s.profiles)
  const contents = useContents()
  return useMemo((): { name: string; one?: WidgetRef; many?: Part[]; place?: Place; page?: string; ids: string[] } | null => {
    const id = show.slice(2)
    if (show === 'buddy') return { name: 'Buddy', ids: [] }
    if (show.startsWith('x:')) return EXTRAS[id] ? { name: EXTRAS[id].name, ids: [id] } : null
    if (show.startsWith('m:')) { const place = id as Place; return { name: PLACE_INFO[place].name, place, ids: partsOf(contents, place).filter((p) => !isBlock(p.type)).map((p) => p.id) } }
    const pages = profiles.flatMap((p) => p.pages)
    if (show.startsWith('p:')) { const p = pages.find((x) => x.id === id); return p ? { name: p.name, page: p.id, many: partsOfPage(p), ids: p.items.flatMap((i) => i.widgets.map((w) => w.id)) } : null }
    const it = widgetOf(id, profiles, contents.by)
    const one = it?.w
    return one ? { name: (typeof one.set?.title === 'string' && one.set.title.trim()) || (WIDGETS[one.type]?.name ?? 'Widget'), one, page: it.page, ids: [one.id] } : null
  }, [show, profiles, contents])
}

export function PopBody({ show, close }: { show: Show; close: () => void }) {
  const crewOn = useCrew((s) => s.ways.on !== false)
  const what = useWhat(show)
  const ids = what?.ids.join('\n') ?? ''
  useEffect(() => holds(show, ids.split('\n')), [show, ids])
  const page = what?.page
  useEffect(() => { stayBy(page); return () => stayBy(undefined) }, [page])
  if (!what) return <Empty title="This is not here any more" action={<Button small onClick={close}>Close</Button>}>It was taken away in Pharos.</Empty>
  const X = show.startsWith('x:') ? EXTRAS[show.slice(2)]?.view : null
  return (
    <div className="pop-body" data-kind={show === 'buddy' ? 'buddy' : show[0]}>
      {what.one && <WidgetCard w={what.one} />}
      {what.many && (what.many.length ? <Cards list={what.many} /> : <Empty title="An empty page">Add widgets to it in Pharos and they show up here.</Empty>)}
      {what.place && <Panel place={what.place} pop={false} />}
      {show === 'buddy' && <Suspense><Buddy />{crewOn && <Crew />}</Suspense>}
      {X && <Suspense><X /></Suspense>}
    </div>
  )
}
/** The same on the page itself, for a phone. What is in it counts as being in a window of its own. */
export const PopHere = ({ show, close }: { show: Show; close: () => void }) => <Inside value={HERE}><PopBody show={show} close={close} /></Inside>

const TOLD = `${PREFIX}pop-told`
/** Everything in a pop-out window. */
export default function PopWindow() {
  const what = useWhat(popped ?? 'x:none')
  const [told, setTold] = useState(() => heldIn !== 'window' || !!localStorage.getItem(TOLD))
  useEffect(sayDrawn, [])
  useEffect(() => { document.title = what ? `${what.name} · Pharos` : 'Pharos' }, [what])
  useEffect(() => {
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape' && platform.pop && !e.defaultPrevented && !document.querySelector('.menu, dialog[open]')) closeMe() }
    addEventListener('keydown', esc)
    return () => removeEventListener('keydown', esc)
  }, [])
  return (
    <div className="pop">
      {heldIn === 'app' && <header className="pop-bar"><b>{what?.name ?? 'Pharos'}</b><IconButton label="Close this window" onClick={closeMe}><X size={15} /></IconButton></header>}
      <DemoLabel />
      {!told && <p className="pop-note" role="note"><span>This browser cannot keep a window in front of others. It works like any other window.</span><button type="button" className="link" onClick={() => { localStorage.setItem(TOLD, '1'); setTold(true) }}>Got it</button></p>}
      <main className="pop-main">{popped ? <PopBody show={popped} close={closeMe} /> : <Empty title="Nothing to show" />}</main>
      {/* The buddy brings the signals himself. */}
      {popped !== 'buddy' && <><Beam /><Arrivals /></>}
    </div>
  )
}
