import type { ComponentType } from 'react'
import { pick, type Options } from '../core/options'
import { nameOf, useLinks } from '../store/links'

export type Shelf = 'Day' | 'Get things done' | 'School and work' | 'Code' | 'Music and video' | 'News and money' | 'Going out' | 'Handy' | 'Pharos'
/**
 * A widget that brings its own file. Put `<id>.ts` in src/widgets/more with this as its default export, and the part that
 * draws it in a file next to it. It is only fetched once somebody uses the widget. The picker, the grid, its settings,
 * the command bar and imports all pick it up by themselves.
 */
export interface Extra {
  id: string
  name: string
  icon: string
  about: string
  shelf: Shelf
  size: { w: number; h: number }
  bare?: boolean
  /** Only when a browser truly cannot do it. */
  desktop?: boolean
  /** The connection it shows, by the id of the source. */
  source?: string
  options?: Options
  /** Other words people may look for it with. */
  words?: string
  view: () => Promise<{ default: ComponentType }>
}
export const extra = (x: Extra) => x

/** An option to show one connection instead of all of its kind. Every widget of a source that allows several has it. */
export const fromOne = (source: string) => pick('From', '', () => [{ id: '', name: 'All of them' }, ...useLinks.getState().links.filter((l) => l.source === source).map((l) => ({ id: l.id, name: nameOf(l) }))])
