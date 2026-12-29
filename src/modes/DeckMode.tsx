import { BuddySlot } from '../buddies/Slot'
import { ModeMenu, useUnread } from '../app/Bars'
import { Bell, SlidersHorizontal } from 'lucide-react'
import { useSettings } from '../store/settings'
import { ui } from '../store/ui'
import { IconButton, timeOf, useNow } from '../ui/kit'
import { useNext } from './next'
import { editContents, Parts } from './Parts'

/** Big keys, made for a small touchscreen propped up next to the keyboard. */
export function DeckMode() {
  const now = useNow(1000)
  const { clock24 } = useSettings()
  const n = useUnread()
  const { list, timer } = useNext(1)
  return (
    <main className="deck-mode">
      <header><BuddySlot /><b>{timeOf(now, clock24)}</b><span>{timer ? `${timer.text} left` : list[0] ? `${list[0].title} ${list[0].when}` : ''}</span>
        <IconButton label="Choose what is in here" onClick={() => editContents('deck')}><SlidersHorizontal size={18} /></IconButton><IconButton label={`Signals${n ? `, ${n} unread` : ''}`} className="bell" onClick={() => ui({ sheet: 'signals' })}><Bell size={19} />{n > 0 && <span className="count">{n}</span>}</IconButton><ModeMenu /></header>
      <Parts place="deck" />
    </main>
  )
}
