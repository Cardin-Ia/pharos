import { useSyncExternalStore } from 'react'
import type { Item } from '../store/layout'

const query = typeof matchMedia === 'undefined' ? null : matchMedia('(max-width: 760px)')
const watch = (f: () => void) => { query?.addEventListener('change', f); return () => query?.removeEventListener('change', f) }
export const isSmall = () => !!query?.matches
/** True at the width where the bottom bar shows. */
export const useSmall = () => useSyncExternalStore(watch, isSmall, () => false)
/** Whether a widget is meant for a screen of this size. */
export const shownOn = (i: Pick<Item, 'on'>, small: boolean) => !i.on || (i.on === 'phone') === small
