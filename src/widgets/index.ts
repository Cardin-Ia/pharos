import { createElement, type ComponentType } from 'react'
import type { WidgetType } from '../store/layout'
import { DeckGrid } from '../ui/Deck'
import { SignalList } from '../ui/Signals'
import { caps } from '../platform'
import { Clock, Deadlines, Focus, Notes, Streak, Tasks, Weather } from './basic'
import { Calendar, GitHub, Inbox, Media, Stats } from './feeds'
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
  view: ComponentType
}

/**
 * To add a widget: write a component, add its id to WIDGET_TYPES in store/layout.ts,
 * and describe it here. The grid, picker, stacks and layouts pick it up from this list.
 */
export const WIDGETS: Record<WidgetType, WidgetDef> = {
  clock: { name: 'Clock', icon: 'clock', about: 'Big time and a hello', size: { w: 6, h: 4 }, bare: true, view: Clock },
  weather: { name: 'Weather', icon: 'cloud-sun', about: 'Now, the next day and the week', size: { w: 3, h: 4 }, view: Weather },
  deadlines: { name: 'Deadlines', icon: 'flag', about: 'Countdowns that sail toward the date', size: { w: 4, h: 5 }, view: Deadlines },
  calendar: { name: 'Calendar', icon: 'calendar', about: 'Your day from an iCal link or file', size: { w: 4, h: 5 }, view: Calendar },
  tasks: { name: 'Tasks', icon: 'list-checks', about: 'A list that understands "friday 6pm"', size: { w: 4, h: 5 }, view: Tasks },
  notes: { name: 'Notes', icon: 'sticky-note', about: 'Quick colored notes', size: { w: 4, h: 4 }, view: Notes },
  focus: { name: 'Focus timer', icon: 'timer', about: 'Work and break blocks', size: { w: 3, h: 4 }, view: Focus },
  github: { name: 'GitHub', icon: 'git-branch', about: 'Your activity and unread count', size: { w: 4, h: 6 }, view: GitHub },
  inbox: { name: 'Replies', icon: 'mail', about: 'Internship and application replies from Gmail', size: { w: 5, h: 4 }, desktop: true, view: Inbox },
  tokens: { name: 'Token tracker', icon: 'chart-column', about: 'Claude, Codex, Gemini and Grok use, with estimated value', size: { w: 7, h: 4 }, view: Tokens },
  stats: { name: 'System', icon: 'cpu', about: 'Processor, memory and disk', size: { w: 4, h: 4 }, desktop: true, view: Stats },
  media: { name: 'Now playing', icon: 'music', about: 'See and control your music', size: { w: 4, h: 3 }, desktop: true, view: Media },
  deck: { name: 'Shortcuts deck', icon: 'layout-grid', about: 'Your buttons and macros', size: { w: 4, h: 4 }, view: Deck },
  signals: { name: 'Signals', icon: 'bell', about: 'The notification list, always open', size: { w: 4, h: 6 }, view: Signals },
  reminders: { name: 'Reminders', icon: 'alarm-clock', about: 'What is going to ring, once or again and again', size: { w: 4, h: 4 }, view: Reminders },
  streak: { name: 'Focus streak', icon: 'flame', about: 'Five weeks of focus at a glance', size: { w: 3, h: 3 }, view: Streak },
}
export const onlyDesktop = (t: WidgetType) => !!WIDGETS[t].desktop && !caps.desktop
