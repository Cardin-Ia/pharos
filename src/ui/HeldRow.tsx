import { useContext, useState, type ComponentProps, type ElementType } from 'react'
import type { Thing } from '../widgets/across'
import { pickRow } from '../widgets/carry'
import { ThisWidget } from '../widgets/options'
import { withPut } from '../widgets/put'
import { cx, type MenuItem } from './kit'
import { MenuAt, useMenuAt } from './MenuAt'

type Items = (MenuItem | 'line')[]
type Props = Omit<ComponentProps<'li'>, 'ref'> & { /** Said at the top of the menu. */ name: string; /** Asked for when it opens, so it is about how things are then. */ menu: () => Items; /** What another widget can make something of. The row can then be dragged there, and its menu does the same. */ give?: () => Thing | null; as?: ElementType; [more: string]: unknown }

/** A row of a list. A long press, the other mouse button or the menu key gives what can be done with it. */
export function HeldRow({ name, menu, give, as: Tag = 'li', className, children, onPointerDown, ...rest }: Props) {
  const [open, setOpen] = useState<{ at: { x: number; y: number }; items: Items } | null>(null)
  const own = useContext(ThisWidget)?.id
  const ask = useMenuAt((at) => setOpen({ at, items: give ? withPut(menu(), give(), own) : menu() }), 'row')
  // Next to the row and not in it: a press in the menu would count as one on the row.
  return (<>
    <Tag {...rest} {...ask} className={cx('holds', className)} onPointerDown={(e: React.PointerEvent<HTMLLIElement>) => {
      // The menu lies somewhere else on the page, and is no part of the row.
      if (!e.currentTarget.contains(e.target as Node)) return
      ask.onPointerDown(e)
      // A row that is carried around inside its widget already goes to the others that way.
      if (onPointerDown) onPointerDown(e); else if (give) pickRow(e, name, give)
    }}>
      {children}
    </Tag>
    {open && <MenuAt at={open.at} close={() => setOpen(null)} label={`Options for ${name}`} items={open.items} />}
  </>)
}
