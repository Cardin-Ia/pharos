import { amount, pick, type Options } from '../core/options'
import { isBlock, type Block, type Place, type Size } from '../store/contents'
import { useDeck } from '../store/deck'
import { WIDGETS } from '../widgets'
import { optionsFor } from '../widgets/options'

/** What the parts that are not widgets are called, and what can be set on them. The widgets describe themselves. */
export const BLOCK_INFO: Record<Block, { name: string; icon: string; about: string; options?: Options }> = {
  '@clock': { name: 'Time', icon: 'clock', about: 'The time and the day' },
  '@timer': { name: 'Focus timer', icon: 'timer', about: 'Starts, pauses and stops it', options: { minutes: amount('Minutes', 0, 0, 120, 5, (v) => (v ? `${v}` : 'As in Settings')) } },
  '@sound': { name: 'Quiet button', icon: 'bell', about: 'Turns do not disturb on and off' },
  '@commands': { name: 'Commands', icon: 'terminal', about: 'Opens the command bar' },
  '@dashboard': { name: 'Dashboard', icon: 'layout-grid', about: 'Goes to all your widgets' },
  '@next': { name: 'What is next', icon: 'calendar', about: 'The nearest events, tasks and deadlines', options: { count: amount('How many', 0, 0, 8, 1, (v) => (v ? `${v}` : 'As it comes')) } },
  '@keys': {
    name: 'Deck buttons', icon: 'smartphone', about: 'The first buttons of a deck page',
    options: { page: pick('Page', '', () => [{ id: '', name: 'The first' }, ...Object.values(useDeck.getState().boards).map((b) => ({ id: b.id, name: b.name }))]), count: amount('How many', 0, 0, 15, 1, (v) => (v ? `${v}` : 'As it comes')) },
  },
  '@signals': { name: 'Signals', icon: 'bell', about: 'The newest ones', options: { count: amount('How many', 0, 0, 10, 1, (v) => (v ? `${v}` : 'As it comes')) } },
  '@chips': { name: 'Tasks and signals', icon: 'list-checks', about: 'How many are open, as small buttons' },
  '@deck': { name: 'Your deck', icon: 'smartphone', about: 'Every page and folder, as big keys' },
  '@line': { name: 'Line', icon: 'waves', about: 'Keeps two groups apart' },
}
export const infoOf = (type: string) => (isBlock(type) ? BLOCK_INFO[type] : WIDGETS[type])
export const settingsOf = (type: string): Options => (isBlock(type) ? (BLOCK_INFO[type].options ?? {}) : optionsFor(type))

export const PLACE_INFO: Record<Place, { name: string; icon: string; it: string }> = {
  island: { name: 'Island', icon: 'waves', it: 'the island' },
  dock: { name: 'Side dock', icon: 'app-window', it: 'the side dock' },
  deck: { name: 'Deck', icon: 'smartphone', it: 'the deck' },
  tray: { name: 'Taskbar', icon: 'power', it: 'the taskbar panel' },
  minimal: { name: 'Minimal', icon: 'moon', it: 'the minimal view' },
}

/** How big a widget starts out in a mode, going by the room it has on the dashboard. */
export const firstSize = (d: { w: number; h: number }): Size => (d.w <= 3 ? 's' : d.h >= 6 ? 'l' : 'm')
