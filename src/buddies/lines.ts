import type { BuddyId } from '../store/settings'
import { bob } from './lines/bob'
import { gus } from './lines/gus'
import { pinch } from './lines/pinch'
import { wick } from './lines/wick'
import { otto } from './lines/otto'
import { pip } from './lines/pip'
import { finn } from './lines/finn'
import { mochi } from './lines/mochi'
import { pearl } from './lines/pearl'
import { rusty } from './lines/rusty'
import { skipper } from './lines/skipper'
import { nova } from './lines/nova'
import { inky } from './lines/inky'
import { pebble } from './lines/pebble'
import { echo } from './lines/echo'
import { wisp } from './lines/wisp'
import { barnaby } from './lines/barnaby'

/** What a buddy can talk about. Each one has at least five ways to say it, in its own voice. */
export const SITUATIONS = [
  'helloMorning', 'helloAfternoon', 'helloEvening', 'helloNight', 'back', 'poked', 'pokedLots', 'ignored', 'dragged', 'dropped',
  'taskDone', 'allDone', 'deadlineNear', 'deadlineDone', 'overdue', 'eventSoon', 'reminderRang', 'focusStarted', 'focusEnded', 'longFocus', 'breakOver',
  'rainSoon', 'snowSoon', 'snow', 'veryHot', 'veryCold', 'buildFailed', 'buildFixed', 'newMail', 'newSong',
  'lateNight', 'weekend', 'streakKept', 'streakAtRisk', 'nothingDue', 'briefing', 'wrapUp',
] as const
export type Situation = (typeof SITUATIONS)[number]
export type Lines = Record<Situation, readonly string[]>
export const LINES: Record<BuddyId, Lines> = { wick, gus, pinch, bob, otto, pip, finn, mochi, pearl, rusty, skipper, nova, inky, pebble, echo, barnaby, wisp }

export interface Values {
  /** The thing it is about. For a build this is where it runs. */
  title?: string
  /** A stretch of time in words: "3 hours". */
  left?: string
  /** A moment on the clock: "5 PM". */
  time?: string
  /** What the person calls themselves. */
  name?: string
  n?: number
}
/** The last lines each buddy said, newest first. Small enough to keep in the settings. */
export type Said = Partial<Record<BuddyId, string[]>>
export const REMEMBER = 14

const SLOT = /\{(title|left|time|name|n)\}/g
const clip = (s: string, max: number) => { const t = s.replace(/\s+/g, ' ').trim(); const all = [...t]; return all.length > max ? all.slice(0, max - 1).join('').trimEnd() + '…' : t }
const known = (v: Values, k: string) => { const x = v[k as keyof Values]; return typeof x === 'number' ? Number.isFinite(x) : !!x?.trim() }
const slots = (line: string) => [...line.matchAll(SLOT)].map((m) => m[1]!)

/** Puts the values in. One of something loses its plural: "1 day". */
export function fill(line: string, v: Values): string {
  const one = v.n === 1 ? line.replace(/\{n\} (day|minute|degree|pebble)s\b/g, '{n} $1') : line
  const out = one.replace(SLOT, (_, k: keyof Values) => (k === 'title' ? clip(v.title!, 60) : k === 'name' ? clip(v.name!, 24) : String(v[k])))
  // A title that brings its own full stop or question mark does not get a second one.
  return out.replace(/([.!?…])\.(?=\s|$)/g, '$1')
}

/** The lines that can be said with what is known. */
export const usable = (buddy: BuddyId, s: Situation, v: Values = {}) => LINES[buddy][s].filter((l) => slots(l).every((k) => known(v, k)))

/**
 * Picks something to say. Never what this buddy said last, and none of the last few either as long as there is another way
 * to put it. Gives back what to remember next time. Null when no line fits what is known.
 */
export function pick(buddy: BuddyId, s: Situation, v: Values = {}, said: Said = {}, rand: () => number = Math.random): { text: string; said: Said } | null {
  const all = usable(buddy, s, v)
  if (!all.length) return null
  const before = said[buddy] ?? []
  const fresh = all.filter((l) => !before.includes(l))
  // With all of them used lately, the one that was said longest ago comes round again.
  const line = fresh.length ? fresh[Math.min(fresh.length - 1, Math.floor(rand() * fresh.length))]! : all.reduce((a, b) => (before.indexOf(b) > before.indexOf(a) ? b : a))
  if (line === before[0]) return null
  return { text: fill(line, v), said: { ...said, [buddy]: [line, ...before.filter((l) => l !== line)].slice(0, REMEMBER) } }
}
