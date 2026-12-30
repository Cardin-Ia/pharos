import { CopyPlus, Palette, SquareRoundCorner, Trash2, X } from 'lucide-react'
import type { Value } from '../core/options'
import { useLayout, type Item, type Page } from '../store/layout'
import { change } from '../store/undo'
import { CORNERS, SWATCHES } from '../theme/skin'
import { Button, IconButton, Menu } from './kit'

/** What can be done with several widgets at once. Each of these is one step to undo. */
export function BulkBar({ page, picked, pick }: { page: Page; picked: Item[]; pick: (ids: string[]) => void }) {
  const { setWidget, duplicate, removeItems } = useLayout()
  const n = picked.length
  const all = page.items.length
  const wear = (what: string, patch: Record<string, Value | undefined>) => change(what, () => { for (const i of picked) for (const w of i.widgets) setWidget(w.id, patch, page.id) }, page)
  return (
    <div className="bulk-bar" role="toolbar" aria-label="Selected widgets">
      <b aria-live="polite">{n} selected</b>
      <span className="swatches" role="group" aria-label="Color">
        <button type="button" aria-label="As the theme" title="As the theme" className="sw-theme" onClick={() => wear('Clear the colors', { paint: undefined, fade: undefined, photo: undefined })}><Palette size={14} /></button>
        {SWATCHES.slice(0, 8).map((s) => <button key={s.id} type="button" aria-label={s.name} title={s.name} style={{ background: `linear-gradient(160deg, ${s.from}, ${s.to})` }} onClick={() => wear('Color the widgets', { paint: s.from, fade: s.to, photo: undefined })} />)}
      </span>
      <Menu label="Corners" align="start" trigger={<SquareRoundCorner size={16} />} items={Object.entries(CORNERS).map(([id, c]) => ({ label: c.name, run: () => wear('Change the corners', { corners: id === 'auto' ? undefined : id }) }))} />
      <IconButton label="Duplicate" onClick={() => change('Duplicate', () => pick(picked.flatMap((i) => duplicate(i.id) ?? [])))}><CopyPlus size={16} /></IconButton>
      <Button small tone="danger" onClick={() => { change(`Remove ${n} widget${n === 1 ? '' : 's'}`, () => removeItems(picked.map((i) => i.id))); pick([]) }}><Trash2 size={14} /> Remove</Button>
      {n < all && <Button small onClick={() => pick(page.items.map((i) => i.id))}>All</Button>}
      <IconButton label="Select nothing" onClick={() => pick([])}><X size={16} /></IconButton>
    </div>
  )
}
