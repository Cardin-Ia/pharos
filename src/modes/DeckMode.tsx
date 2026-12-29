import { BuddySlot } from '../buddies/Slot'
import { ModeMenu, useUnread } from '../app/Bars'
import { Bell, SlidersHorizontal } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useSettings } from '../store/settings'
import { ui } from '../store/ui'
import { DeckGrid } from '../ui/Deck'
import { IconButton, timeOf, useNow } from '../ui/kit'
import { useNext } from './next'
import { editContents, Parts } from './Parts'

/** Big keys, made for a small touchscreen propped up next to the keyboard. */
export function DeckMode() {
  const now = useNow(1000)
  const { clock24, deckColumns } = useSettings()
  const n = useUnread()
  const { list, timer } = useNext(1)
  const [cols, setCols] = useState(3)
  useEffect(() => {
    // As many columns as fit with keys no smaller than a thumb wants, up to the number picked in Settings.
    const fit = () => setCols(Math.max(2, Math.min(innerWidth > innerHeight ? Math.max(deckColumns, 5) : deckColumns, Math.floor(innerWidth / 104))))
    fit()
    addEventListener('resize', fit)
    return () => removeEventListener('resize', fit)
  }, [deckColumns])
  return (
    <main className="deck-mode">
      <header><BuddySlot /><b>{timeOf(now, clock24)}</b><span>{timer ? `${timer.text} left` : list[0] ? `${list[0].title} ${list[0].when}` : ''}</span>
        <IconButton label="Choose what is in here" onClick={() => editContents('deck')}><SlidersHorizontal size={18} /></IconButton><IconButton label={`Signals${n ? `, ${n} unread` : ''}`} className="bell" onClick={() => ui({ sheet: 'signals' })}><Bell size={19} />{n > 0 && <span className="count">{n}</span>}</IconButton><ModeMenu /></header>
      <Parts place="deck" own={(p) => (p.type === '@deck' ? <DeckGrid big columns={cols} /> : undefined)} />
    </main>
  )
}
