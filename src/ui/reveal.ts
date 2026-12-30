import { setMode } from '../engine/run'
import { isSmall, shownOn } from '../phone/small'
import { platform } from '../platform'
import { askMain } from '../popout/pops'
import { activeProfile, useLayout } from '../store/layout'
import { settings } from '../store/settings'
import { toast, ui } from '../store/ui'

/** Goes to a widget wherever it is, brings it to the front of its stack and lights it up for a moment. */
export function reveal(type: string): boolean {
  // The command bar in its own window has no widgets.
  if (platform.role === 'bar') { askMain({ open: { reveal: type } }); platform.win('show'); return true }
  const s = useLayout.getState()
  const p = activeProfile(s)
  for (const pages of [p.pages.filter((x) => x.id === p.page), p.pages]) {
    for (const page of pages) for (const item of page.items) {
      const at = item.widgets.findIndex((w) => w.type === type)
      if (at < 0 || !shownOn(item, isSmall())) continue
      if (settings().mode !== 'dashboard') setMode('dashboard')
      ui({ home: false })
      if (page.id !== p.page) s.setPage(page.id)
      if (at !== item.active) s.flip(item.id, at)
      spot(item.id)
      return true
    }
  }
  toast('That widget is not on this layout. Add it from Edit, Add a widget.')
  return false
}

export function spot(id: string, tries = 20) {
  const el = document.querySelector<HTMLElement>(`[data-item="${CSS.escape(id)}"]`)
  if (!el) { if (tries) setTimeout(() => spot(id, tries - 1), 60); return }
  el.scrollIntoView({ behavior: document.documentElement.dataset.calm === 'true' ? 'auto' : 'smooth', block: 'center' })
  el.classList.remove('spot'); void el.offsetWidth; el.classList.add('spot')
  setTimeout(() => el.classList.remove('spot'), 2600)
}
