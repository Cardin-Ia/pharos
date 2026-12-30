import { useState, type ComponentProps, type ElementType } from 'react'
import { cx, type MenuItem } from './kit'
import { MenuAt, useMenuAt } from './MenuAt'

type Items = (MenuItem | 'line')[]
type Props = Omit<ComponentProps<'li'>, 'ref'> & { /** Said at the top of the menu. */ name: string; /** Asked for when it opens, so it is about how things are then. */ menu: () => Items; as?: ElementType; [more: string]: unknown }

/** A row of a list. A long press, the other mouse button or the menu key gives what can be done with it. */
export function HeldRow({ name, menu, as: Tag = 'li', className, children, onPointerDown, ...rest }: Props) {
  const [open, setOpen] = useState<{ at: { x: number; y: number }; items: Items } | null>(null)
  const ask = useMenuAt((at) => setOpen({ at, items: menu() }), 'row')
  // Next to the row and not in it: a press in the menu would count as one on the row.
  return (<>
    <Tag {...rest} {...ask} className={cx('holds', className)} onPointerDown={(e: React.PointerEvent<HTMLLIElement>) => {
      // The menu lies somewhere else on the page, and is no part of the row.
      if (!e.currentTarget.contains(e.target as Node)) return
      ask.onPointerDown(e); onPointerDown?.(e)
    }}>
      {children}
    </Tag>
    {open && <MenuAt at={open.at} close={() => setOpen(null)} label={`Options for ${name}`} items={open.items} />}
  </>)
}
