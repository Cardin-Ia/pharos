import type { About, Deadline, Notif } from '../core/types'
import { clockText } from '../core/when'
import type { BuddyId, Settings } from '../store/settings'
import { BUDDIES } from './list'
import type { Situation, Values } from './lines'
import { buildOf, span } from './mind'

type Sig = Pick<Notif, 'title' | 'body' | 'kind' | 'source'>
/** The key for everything without a buddy of its own. */
export const REST = 'rest'

/** Kinds of alerts, in the order they are looked at: the first that fits is the one. `sample` is what "Try" sends. */
export const ALERTS = [
  { id: 'reminders', name: 'Reminders', hint: 'What you asked to be reminded of', is: (n) => n.source === 'Reminders', sample: { title: 'Water the plants', source: 'Reminders', kind: 'info' } },
  { id: 'builds', name: 'Builds', hint: 'A build or a check that fails or passes', is: (n) => !!buildOf(n), sample: { title: 'Build failed on main', source: 'Test', kind: 'code' } },
  { id: 'code', name: 'Code', hint: 'Reviews, mentions and other news from GitHub', is: (n) => n.kind === 'code', sample: { title: 'Somebody asked for your review', source: 'Test', kind: 'code' } },
  { id: 'deadlines', name: 'Deadlines', hint: 'Yours, and those from connected courses', is: (n) => n.kind === 'deadline', sample: { title: 'Essay is due tomorrow', source: 'Deadlines', kind: 'deadline' } },
  { id: 'tasks', name: 'Tasks', hint: 'A task that is due', is: (n) => n.source === 'Tasks', sample: { title: 'Send the form', source: 'Tasks', kind: 'info' } },
  { id: 'calendar', name: 'Calendar', hint: 'An event that is about to start', is: (n) => n.kind === 'event', sample: { title: 'Lunch by the sea', body: 'Starts in 10 min', source: 'Calendar', kind: 'event' } },
  { id: 'mail', name: 'Mail', hint: 'New messages', is: (n) => n.kind === 'mail', sample: { title: 'A letter from the harbor', source: 'Inbox', kind: 'mail' } },
  { id: 'weather', name: 'Weather', hint: 'Rain or snow on its way, great heat and cold', is: (n) => n.kind === 'weather', sample: { title: 'Rain is on its way', source: 'Test', kind: 'weather' } },
  { id: 'focus', name: 'Focus and breaks', hint: 'Timers, breaks and water', is: (n) => n.kind === 'focus' || n.source === 'Water' || n.source === 'Breaks', sample: { title: 'Break is over', body: 'Ready when you are.', source: 'Focus', kind: 'focus' } },
  { id: 'money', name: 'Token spending', hint: 'How much of your budget is used', is: (n) => n.kind === 'money', sample: { title: '80% of your token budget', source: 'Tokens', kind: 'money' } },
] as const satisfies readonly { id: string; name: string; hint: string; is: (n: Sig) => boolean; sample: Sig }[]
export type AlertId = (typeof ALERTS)[number]['id'] | typeof REST

export const alertOf = (n: Sig): AlertId => ALERTS.find((a) => a.is(n))?.id ?? REST

/** What a buddy says by itself that is an alert too, with or without a signal. The rest is small talk, for the main buddy. */
const SAID: Partial<Record<Situation, AlertId>> = {
  deadlineNear: 'deadlines', overdue: 'deadlines', eventSoon: 'calendar', reminderRang: 'reminders', breakOver: 'focus', longFocus: 'focus',
  rainSoon: 'weather', snowSoon: 'weather', snow: 'weather', veryHot: 'weather', veryCold: 'weather', buildFailed: 'builds', buildFixed: 'builds', newMail: 'mail',
}
export const alertIn = (s: Situation, about?: About): AlertId | null => (about?.kind === 'task' && (s === 'deadlineNear' || s === 'overdue') ? 'tasks' : SAID[s] ?? null)

type Chosen = Pick<Settings, 'buddy' | 'sources' | 'carriers'>
/** Who brings it: the one for this very source, for this kind of alert, for everything else, or the main one. One that is not on the list any more is passed over. */
export function carrierOf(s: Chosen, alert: AlertId, source?: string): BuddyId {
  const own = source !== undefined && Object.hasOwn(s.sources, source) ? s.sources[source]!.buddy : undefined
  const ids = [own, s.carriers?.[alert], s.carriers?.[REST], s.buddy.id]
  return ids.find((id) => BUDDIES.some((b) => b.id === id)) ?? BUDDIES[0]!.id
}

/** How a buddy puts a signal in its own words. Null when it could only guess, then the title is enough. */
export function wordsFor(n: Notif, deadlines: Deadline[], now: number, h24?: boolean): { situation: Situation; values: Values } | null {
  const build = buildOf(n)
  if (build) return build.ok ? null : { situation: 'buildFailed', values: { title: build.place } }
  if (n.source === 'Reminders' || n.source === 'Tasks') return { situation: 'reminderRang', values: { title: n.title } }
  if (n.kind === 'mail') return { situation: 'newMail', values: { title: n.title } }
  if (n.kind === 'event') { const min = Number(/^Starts in (\d+) min/.exec(n.body ?? '')?.[1]); return min ? { situation: 'eventSoon', values: { title: n.title, left: span(min * 60e3) } } : null }
  if (n.source === 'Focus') { const min = Number(/^(\d+) minutes/.exec(n.body ?? '')?.[1]); return n.title === 'Break is over' ? { situation: 'breakOver', values: {} } : n.title === 'Focus block done' && min ? { situation: 'focusEnded', values: { n: min } } : null }
  const d = n.about?.kind === 'deadline' && deadlines.find((x) => x.id === n.about!.id)
  if (d) { const left = d.at - now; return left > 0 ? { situation: 'deadlineNear', values: { title: d.title, left: span(left), time: left < 864e5 ? clockText(d.at, h24) : undefined } } : { situation: 'overdue', values: { title: d.title, left: span(-left) } } }
  return null
}
