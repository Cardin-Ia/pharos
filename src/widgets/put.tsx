import { CornerUpRight } from 'lucide-react'
import { useEffect } from 'react'
import { create } from 'zustand'
import type { WidgetType } from '../store/layout'
import { Icon } from '../ui/Icon'
import { Dialog, type MenuItem } from '../ui/kit'
import { placesFor, put, type Thing } from './across'
import { WIDGETS } from './index'

type Items = (MenuItem | 'line')[]
const usePut = create<{ here: boolean; x: Thing | null; own?: string }>(() => ({ here: false, x: null }))

/** The way without dragging: the menu of a row leads to every place on this page that would take it. */
export function withPut(items: Items, x: Thing | null, own?: string): Items {
  if (!x || !usePut.getState().here || !placesFor(x, own).length) return items
  const at = items.lastIndexOf('line'), line: MenuItem = { label: 'Put it in another widget', icon: <CornerUpRight size={16} />, run: () => usePut.setState({ x, own }) }
  return at < 0 ? [...items, line] : [...items.slice(0, at), line, ...items.slice(at)]
}

export function PutBox() {
  const { x, own } = usePut()
  // A widget in a window of its own has no others next to it.
  useEffect(() => { usePut.setState({ here: true }); return () => usePut.setState({ here: false, x: null }) }, [])
  if (!x) return null
  const close = () => usePut.setState({ x: null })
  const places = placesFor(x, own)
  return (
    <Dialog open onClose={close} title={`Put "${x.title.length > 40 ? `${x.title.slice(0, 40).trim()}...` : x.title}" in`} className="put-box">
      <ul>{places.map(({ w, name, spots }, i) => {
        const icon = <Icon name={WIDGETS[w.type as WidgetType].icon} size={17} />
        return <li key={w.id} role={spots ? 'group' : undefined} aria-label={spots ? name : undefined}>
          {spots ? <><h3>{icon}{name}</h3><div>{spots.map((s, j) => <button key={s.key} type="button" className="put-spot" data-first={!i && !j ? '' : undefined} onClick={() => { close(); put(x, w, s.key) }}>{s.name}</button>)}</div></>
            : <button type="button" className="put-in" data-first={i ? undefined : ''} onClick={() => { close(); put(x, w, null) }}>{icon}{name}</button>}
        </li>
      })}</ul>
    </Dialog>
  )
}
