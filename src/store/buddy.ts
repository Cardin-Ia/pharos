import { create } from 'zustand'
import { hushed, newMemory, type Memory } from '../buddies/habits'
import type { Said } from '../buddies/lines'
import { dayKey } from '../core/numbers'
import { clockText } from '../core/when'
import { caps } from '../platform'
import { saved } from './persist'
import { settings } from './settings'
import { toast } from './ui'

interface BuddyState {
  /** The last lines each buddy said, so that none comes round again too soon. */
  said: Said
  /** What was said when, so that nothing is said twice. */
  memory: Memory
  /** When somebody was last here. 0 means never. */
  seen: number
}
export const useBuddy = saved<BuddyState>('buddy', () => ({ said: {}, memory: newMemory(), seen: 0 }))

/** Something the person asked the buddy for. The number tells two of the same apart. */
export const useAsked = create<{ want: 'talk' | 'brief' | null; n: number }>(() => ({ want: null, n: 0 }))
/** Whether there is a buddy on this page to ask. The island and the dock have none in a browser. */
export const buddyHere = (s = settings()) => s.buddy.on && (caps.desktop || (s.mode !== 'island' && s.mode !== 'dock'))
export function askBuddy(want: 'talk' | 'brief') {
  if (!buddyHere()) { toast(settings().buddy.on ? 'The buddy is not around in this mode.' : 'The buddy is switched off.', 'info', settings().buddy.on ? undefined : { label: 'Switch it on', run: () => { settings().set({ buddy: { ...settings().buddy, on: true } }); useAsked.setState((s) => ({ want, n: s.n + 1 })) } }); return }
  useAsked.setState((s) => ({ want, n: s.n + 1 }))
}

/** Not a word for this long. The way back is right there in the message, on the buddy itself and in Settings. */
export function hush(minutes = 60) {
  const until = Date.now() + minutes * 60e3
  settings().set({ hushUntil: until })
  toast(`Your buddy is quiet until ${clockText(until, settings().clock24)}. Signals still come in.`, 'info', { label: 'Let it talk', run: unhush })
}
export const unhush = () => settings().set({ hushUntil: undefined })

/**
 * Whether the buddy tells about the morning itself, or already has. Then there is no signal for it as well. When the
 * morning is over and it never got to it, the signal still comes.
 */
export function buddyHasMorning(now: number): boolean {
  const s = settings()
  if (Object.hasOwn(useBuddy.getState().memory.at, `briefing:${dayKey(now)}`)) return true
  return buddyHere(s) && s.talk.brief && !hushed(s, now) && new Date(now).getHours() < 12
}
