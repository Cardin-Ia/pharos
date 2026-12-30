import { useSyncExternalStore } from 'react'
import type { Item } from '../store/layout'
import { useSettings } from '../store/settings'
import { useUi } from '../store/ui'

const query = typeof matchMedia === 'undefined' ? null : matchMedia('(max-width: 760px)')
const watch = (f: () => void) => { query?.addEventListener('change', f); return () => query?.removeEventListener('change', f) }
export const isSmall = () => !!query?.matches
/** True at the width where the bottom bar shows. */
export const useSmall = () => useSyncExternalStore(watch, isSmall, () => false)
/** Whether a widget is meant for a screen of this size. */
export const shownOn = (i: Pick<Item, 'on'>, small: boolean) => !i.on || (i.on === 'phone') === small
/** Whether the simple home is what shows right now. */
export const useSimple = () => { const on = useSettings((x) => !!x.phoneHome && x.mode === 'dashboard'), here = useUi((x) => x.home && !x.editing), small = useSmall(); return on && here && small }
/** The side a phone is held on, or null when it is not meant for one hand, or this is no phone. */
export const useHand = () => { const hand = useSettings((x) => x.hand), small = useSmall(); return small && hand && hand !== 'off' ? hand : null }
