import { PictureInPicture2, SlidersHorizontal, Undo2 } from 'lucide-react'
import { lazy, Suspense, useEffect, useRef } from 'react'
import { PLACE_INFO } from '../modes/blocks'
import { caps } from '../platform'
import type { Place } from '../store/contents'
import type { Mode } from '../core/types'
import { ui } from '../store/ui'
import { Button, Dialog, Empty } from '../ui/kit'
import { bringBack, popKind, popOut, popPlain, showOf, usePopped, usePops } from './pops'

const PopHere = lazy(() => import('./PopPage').then((m) => ({ default: m.PopHere })))

/** What this browser can and cannot promise, said once, next to the button. */
export const LIMITS = {
  top: caps.desktop ? 'It stays on top of everything. Move and size it as you like, and it comes back in the same place.' : 'It stays in front of other tabs and apps. There is room for one at a time, the browser decides where it opens, and it closes with this tab.',
  window: 'This browser cannot keep a window in front of others, so it opens as a normal small window.',
  page: 'A phone browser cannot float things over other apps, so it opens here on the page.',
}

/** The strip above the page in the island and dock modes of the web version: the way out into a window of its own. */
export function Offer({ place }: { place: 'island' | 'dock' }) {
  const show = `m:${place}` as const
  const out = usePopped(show)
  const kind = popKind()
  const { name } = PLACE_INFO[place]
  return (
    <section className="pop-offer" aria-label="Pop out">
      <div><b>{out ? `${name === 'Island' ? 'The island' : 'The side dock'} is in its own window` : kind === 'page' ? `Open ${PLACE_INFO[place].it} as a small dashboard` : `Take ${PLACE_INFO[place].it} with you`}</b><small>{out ? 'Everything in it is live, here and there.' : LIMITS[kind]}</small></div>
      <span className="btn-line">
        {out && kind === 'top' && !caps.desktop && <button type="button" className="link" onClick={() => popPlain(show)}>It stays black</button>}
        {out ? <Button small onClick={() => bringBack(show)}><Undo2 size={14} /> Bring it back</Button> : <Button small tone="main" onClick={() => void popOut(show)}><PictureInPicture2 size={14} /> {kind === 'page' ? 'Open it' : 'Pop it out'}</Button>}
        <Button small onClick={() => ui({ sheet: 'modes', settingsTab: place })}><SlidersHorizontal size={14} /> Choose what is in it</Button>
      </span>
    </section>
  )
}

/** Picking the island or the dock in a browser opens it popped out, as the desktop app does, when that click still counts. */
export function usePopWithMode(mode: Mode) {
  const was = useRef(mode)
  const mine = useRef<Place | null>(null)
  useEffect(() => {
    if (was.current === mode) return
    was.current = mode
    if (mine.current) { bringBack(`m:${mine.current}`); mine.current = null }
    if (caps.desktop || (mode !== 'island' && mode !== 'dock') || popKind() !== 'top' || !navigator.userActivation?.isActive) return
    mine.current = mode
    void popOut(`m:${mode}`)
  }, [mode])
}

/** For where no window can be had: the same thing on the page. */
export function HerePop() {
  const show = usePops((s) => s.here)
  const close = () => usePops.setState({ here: null })
  return show && <Dialog open onClose={close} title={show.startsWith('m:') ? PLACE_INFO[show.slice(2) as Place].name : 'Pop-out'} className="pop-here"><Suspense fallback={<div className="loading"><i /><i /><i /></div>}><PopHere show={show} close={close} /></Suspense></Dialog>
}

/** Stands in for something that plays in a pop-out right now, so that it never plays twice. */
export function Elsewhere({ id, what }: { id: string; what: string }) {
  const show = showOf(id)
  return <Empty title={`${what} is in the pop-out`} action={show && <Button small onClick={() => bringBack(show)}><Undo2 size={14} /> Bring it back</Button>}>It starts over when it moves, because the player does not tell Pharos how far it was.</Empty>
}
