import { createContext, useContext, useMemo } from 'react'
import { amount, onOff, pick, text, tint, valuesOf, type Options, type Settings, type ValuesOf } from '../core/options'
import { heard } from '../engine/player'
import { useDeck } from '../store/deck'
import { useNotifs } from '../store/notifs'
import type { BuiltIn, WidgetRef } from '../store/layout'
import { CORNERS, WEARS } from '../theme/skin'
import { MORE } from './more'

const HOURS = (v: number) => `${v} hours`
const DAYS = (v: number) => (v ? `${v} days` : 'None')

/** What every widget has. */
export const COMMON = {
  title: text('Title', 40, 'None', 'Shows above it. Handy when you have two of the same.'),
  look: pick('Background', 'auto', [{ id: 'auto', name: 'As it comes' }, { id: 'card', name: 'Card' }, { id: 'bare', name: 'None' }]),
  accent: tint('Main color', 'For buttons, rings and marks on it.'),
  paint: tint('Card color'),
  fade: tint('Fades into'),
  photo: text('Photo', 40),
  font: pick('Letters', 'auto', Object.entries(WEARS).map(([id, x]) => ({ id, name: x.name }))),
  corners: pick('Corners', 'auto', Object.entries(CORNERS).map(([id, x]) => ({ id, name: x.name }))),
} satisfies Options

/**
 * What each kind has of its own. To give a widget a setting, describe it here and read it with `useOptions` in the widget.
 * The dialog, the saving and the undo come with it.
 */
export const OPTIONS = {
  clock: { size: pick('Size', 'standard', [{ id: 'compact', name: 'Compact' }, { id: 'standard', name: 'Standard' }, { id: 'cinematic', name: 'Cinematic' }], 'Compact goes on one line. Cinematic fills all the room it has.'), hello: onOff('Say hello', true), date: onOff('Date', true), seconds: onOff('Seconds', false) },
  weather: { hours: amount('Hours ahead', 24, 6, 24, 6, HOURS), days: amount('Days ahead', 5, 0, 5, 1, DAYS) },
  deadlines: { boat: onOff('Boat', true, 'Sails toward the date as it comes closer.'), rest: amount('Others below it', 20, 0, 20) },
  calendar: { week: onOff('Week above the day', true), past: onOff('What is over', true), allDay: onOff('All day events', true), tasks: onOff('Your tasks', false, 'Tasks with a date show on their day. Dropping a task on the calendar turns this on.') },
  tasks: { order: pick('Order', 'mine', [{ id: 'mine', name: 'As added' }, { id: 'due', name: 'By date' }]), done: onOff('Finished tasks', true), add: onOff('Box to add one', true) },
  notes: { size: pick('Text', 'normal', [{ id: 'small', name: 'Small' }, { id: 'normal', name: 'Normal' }, { id: 'large', name: 'Large' }]) },
  focus: { ask: onOff('Ask on what', true) },
  github: { chart: onOff('Days at the top', true) },
  tokens: { range: pick('Opens on', 'day', [{ id: 'day', name: 'Today' }, { id: 'week', name: '7 days' }, { id: 'month', name: 'Month' }]) },
  deck: {
    page: pick('Page', '', () => [{ id: '', name: 'The first' }, ...Object.values(useDeck.getState().boards).map((b) => ({ id: b.id, name: b.name }))]),
    columns: amount('Buttons across', 0, 0, 8, 1, (v) => (v ? String(v) : 'As in Settings')),
  },
  stats: {
    first: pick('Shows first', 'cpu', [{ id: 'cpu', name: 'Processor' }, { id: 'mem', name: 'Memory' }, { id: 'net', name: 'Network' }, { id: 'disk', name: 'Disk' }, { id: 'battery', name: 'Battery' }]),
    programs: onOff('Open with the programs', false, 'What uses the most, under processor and memory.'),
  },
  media: {
    from: pick('Player', '', () => [{ id: '', name: 'Whichever is playing' }, ...heard().map((h) => ({ id: h.from, name: h.name }))]),
    art: onOff('Picture', true), lyrics: onOff('Open with lyrics', false, 'They come from lrclib.net, once you allow it in the widget.'),
  },
  signals: { from: pick('Only from', '', () => [{ id: '', name: 'Everything' }, ...[...new Set(useNotifs.getState().list.map((n) => n.source))].sort().map((s) => ({ id: s, name: s }))], undefined, true) },
} satisfies Partial<Record<BuiltIn, Options>>
type Own = typeof OPTIONS

export const optionsFor = (type: string): Options => (Object.hasOwn(OPTIONS, type) ? (OPTIONS as Record<string, Options>)[type]! : (MORE[type]?.options ?? {}))

/** The widget that is being drawn, so that the ones inside it need not pass anything on. */
export const ThisWidget = createContext<WidgetRef | null>(null)
/** The settings of the widget this is drawn in, or how they are at first when it stands on its own. */
export function useOptions<K extends keyof Own>(type: K): ValuesOf<Own[K]> {
  const w = useContext(ThisWidget)
  const set: Settings | undefined = w?.type === type ? w.set : undefined
  return useMemo(() => valuesOf(OPTIONS[type] as Options, set) as ValuesOf<Own[K]>, [type, set])
}
/** The same for a widget from src/widgets/more, which passes in the options from its own description. */
export function useMine<O extends Options>(options: O): ValuesOf<O> {
  const w = useContext(ThisWidget)
  return useMemo(() => valuesOf(options, w?.set), [options, w?.set])
}
