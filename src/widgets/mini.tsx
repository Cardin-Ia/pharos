import { PictureInPicture2, X } from 'lucide-react'
import type { ReactNode } from 'react'
import { usePlayer } from '../engine/player'
import { MINI, popKind, popOut, usePopped } from '../popout/pops'
import { useSettings } from '../store/settings'
import { cx, IconButton } from '../ui/kit'
import { Keys, Place, Silence, Sleeve, Where } from './player'

/** The song, its cover, its buttons and how far it is, in as little room as that takes. */
function Song({ children }: { children?: ReactNode }) {
  // The same player and the same controls as the big widget, so the two can never say different things.
  const p = usePlayer()
  if (!p.shown) return <div className="mini-quiet"><Silence player={p} small /><span className="p-keys">{children}</span></div>
  const { track, stale } = p.shown
  return (
    <div className={cx('mini-song', track.playing && !stale && 'playing')} data-pending={p.pending ? '' : undefined}>
      <Sleeve track={track} record={false} />
      <div className="p-words"><b title={track.title}>{track.title}</b><small title={track.artist}>{track.artist}</small><Where player={p} /></div>
      <div className="p-keys"><Keys player={p} />{children}</div>
      <Place player={p} />
    </div>
  )
}

/** In a window of its own. */
export const MiniOut = () => <section className="mini out w-media" aria-label="Mini player"><Song /></section>

/** The bar at the bottom of the page. While the player is out in a window, that one is enough. */
export default function Mini() {
  const out = usePopped(MINI)
  if (out) return null
  const kind = popKind()
  return (
    <section className="mini w-media" aria-label="Mini player">
      <Song>
        {/* A phone has no window to put it in. Settings says so. */}
        {kind !== 'page' && <IconButton label={kind === 'top' ? 'Pop out, on top of everything' : 'Pop out into a small window'} className="aside" onClick={() => void popOut(MINI)}><PictureInPicture2 size={15} /></IconButton>}
        <IconButton label="Put the mini player away" className="aside" onClick={() => useSettings.setState({ mini: false })}><X size={16} /></IconButton>
      </Song>
    </section>
  )
}
