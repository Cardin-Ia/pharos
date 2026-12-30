import { createElement, lazy, type ComponentType } from 'react'
import type { BuiltIn, WidgetType } from '../store/layout'
import { DeckGrid } from '../ui/Deck'
import { SignalList } from '../ui/Signals'
import { caps } from '../platform'
import { Clock, Deadlines, Focus, Notes, Streak, Tasks, Weather } from './basic'
import { Calendar, GitHub, Inbox } from './feeds'
import type { Shelf } from './extra'
import { MORE } from './more'
import { useOptions } from './options'
import { Reminders } from './reminders'
import { Tokens } from './tokens'

const Deck = () => { const { page, columns } = useOptions('deck'); return createElement(DeckGrid, { key: page, page: page || undefined, columns: columns || undefined }) }
const Signals = () => { const { from } = useOptions('signals'); return createElement(SignalList, { filter: from ? (n) => n.source === from : undefined }) }

export interface WidgetDef {
  name: string
  icon: string
  about: string
  size: { w: number; h: number }
  /** Drawn straight on the background, with no card behind it. */
  bare?: boolean
  /** Can only work in the desktop app. */
  desktop?: boolean
  shelf: Shelf
  /** The connection it shows. */
  source?: string
  words?: string
  view: ComponentType
}

/** The first ones. New ones go in src/widgets/more, see more.ts. */
const FIRST: Record<BuiltIn, WidgetDef> = {
  clock: { shelf: 'Day', name: 'Clock', icon: 'clock', about: 'Big time and a hello', size: { w: 6, h: 4 }, bare: true, view: Clock },
  weather: { shelf: 'Day', name: 'Weather', icon: 'cloud-sun', about: 'Now, the next day and the week', size: { w: 3, h: 4 }, view: Weather },
  deadlines: { shelf: 'Get things done', name: 'Deadlines', icon: 'flag', about: 'Countdowns that sail toward the date', size: { w: 4, h: 5 }, view: Deadlines },
  calendar: { shelf: 'Day', name: 'Calendar', icon: 'calendar', about: 'Your day from an iCal link or file', size: { w: 4, h: 5 }, view: Calendar },
  tasks: { shelf: 'Get things done', name: 'Tasks', icon: 'list-checks', about: 'A list that understands "friday 6pm"', size: { w: 4, h: 5 }, view: Tasks },
  notes: { shelf: 'Get things done', name: 'Notes', icon: 'sticky-note', about: 'Quick colored notes', size: { w: 4, h: 4 }, view: Notes },
  focus: { shelf: 'Get things done', name: 'Focus timer', icon: 'timer', about: 'Work and break blocks', size: { w: 3, h: 4 }, view: Focus },
  github: { shelf: 'Code', name: 'GitHub', icon: 'git-branch', about: 'Your activity and unread count', size: { w: 4, h: 6 }, view: GitHub },
  inbox: { shelf: 'School and work', name: 'Inbox', icon: 'mail', about: 'Your Gmail: inbox, sent, drafts, and what you are waiting for', words: 'sent drafts replies gmail mail', size: { w: 5, h: 4 }, view: Inbox },
  tokens: { shelf: 'Code', name: 'Token tracker', icon: 'chart-column', about: 'Claude, Codex, Gemini and Grok use, with estimated value', size: { w: 7, h: 4 }, view: Tokens },
  stats: { shelf: 'Handy', name: 'System', icon: 'cpu', about: 'Processor, memory, network, disk and battery, and what is using them', size: { w: 4, h: 4 }, desktop: true, view: lazy(() => import('./system')) },
  media: { shelf: 'Music and video', name: 'Now playing', icon: 'music', about: 'What is on, with its cover, controls and lyrics', size: { w: 4, h: 3 }, view: lazy(() => import('./player')) },
  deck: { shelf: 'Handy', name: 'Shortcuts deck', icon: 'layout-grid', about: 'Your buttons and macros', size: { w: 4, h: 4 }, view: Deck },
  signals: { shelf: 'Pharos', name: 'Signals', icon: 'bell', about: 'The notification list, always open', size: { w: 4, h: 6 }, view: Signals },
  reminders: { shelf: 'Get things done', name: 'Reminders', icon: 'alarm-clock', about: 'What is going to ring, once or again and again', size: { w: 4, h: 4 }, view: Reminders },
  streak: { shelf: 'Get things done', name: 'Focus streak', icon: 'flame', about: 'Five weeks of focus at a glance', size: { w: 3, h: 3 }, view: Streak },
}
export const WIDGETS: Record<string, WidgetDef> = { ...FIRST, ...Object.fromEntries(Object.values(MORE).map((x) => [x.id, { ...x, view: lazy(x.view) }])) }
export const onlyDesktop = (t: WidgetType) => !!WIDGETS[t]?.desktop && !caps.desktop
