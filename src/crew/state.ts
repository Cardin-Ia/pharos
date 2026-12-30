import type { Tone } from './scenes'
import type { Hours } from './rhythm'
import type { BuddyId } from '../store/settings'
import { saved, uid } from '../store/persist'

/** Everybody besides the main buddy: who is here, what each is like, and how they get on. */
export type Movement = 'still' | 'relaxed' | 'active' | 'energetic'
export interface Ways {
  on: boolean
  movement: Movement
  chatter: 'silent' | 'occasional' | 'normal' | 'talkative'
  social: 'off' | 'rare' | 'normal' | 'frequent'
  mischief: 'off' | 'mild' | 'chaotic'
  help: 'manual' | 'reactive' | 'proactive'
  focus: 'sleep' | 'work' | 'hide'
  /** Hats for the time of year, for whoever has none picked. */
  season: boolean
}
export type Hat = 'none' | 'captain' | 'beanie' | 'crown' | 'wizard' | 'party' | 'santa' | 'flower' | 'helmet' | 'hood'
export type Glasses = 'none' | 'round' | 'sun' | 'star'
export type Neck = 'none' | 'bow' | 'scarf' | 'medal' | 'tag'
export type Tool = 'none' | 'laptop' | 'mug' | 'rod' | 'headphones' | 'telescope' | 'clipboard' | 'pillow' | 'belt' | 'camera' | 'skateboard'
export type Outfit = 'none' | 'hoodie' | 'raincoat' | 'pajamas' | 'regatta'
export interface Wear { outfit?: Outfit; backpack?: boolean; hat: Hat; glasses: Glasses; neck: Neck; tool: Tool }
export type JobKind = 'day' | 'tasks' | 'builds' | 'breaks' | 'signals' | 'money' | 'habits' | 'deadlines' | 'notes' | 'music'
export interface One { hours?: Hours; favorite?: Tone; memory?: { at: number; tone: Tone; energy: number }; nick?: string; job?: JobKind | null; wear?: Partial<Wear>; movement?: Movement; chatter?: Ways['chatter'] }
export type Bond = 'new' | 'friends' | 'best' | 'rivals' | 'pranks' | 'guardian'
/** One thing somebody in the crew did or suggests. `offer` waits for a yes. */
export interface Entry { id: string; at: number; who: BuddyId; job: JobKind | 'chat'; text: string; detail?: string; state: 'offer' | 'done' | 'undone' | 'no' | 'failed'; plan?: Offer; undo?: Undo; why?: string }
export type Offer =
  | { do: 'plan'; blocks: { at: number; minutes: number; label: string; task?: string }[] }
  | { do: 'split'; task: string; parts: string[] }
  | { do: 'focus'; minutes: number; label?: string }
  | { do: 'break'; minutes: number }
  | { do: 'dates'; tasks: { id: string; due: number }[] }
  | { do: 'task'; title: string }
  | { do: 'open'; widget: string }
export type Undo = { do: 'plan'; ids: string[]; at: number[] } | { do: 'tasks'; ids: string[]; names: string[] } | { do: 'dates'; to: number; was: { id: string; due?: number; dueDay?: boolean }[] }
export interface CrewState {
  mates: BuddyId[]
  ways: Ways
  one: Partial<Record<BuddyId, One>>
  /** How much each pair went through together, by kind of scene. */
  past: Record<string, Record<string, number>>
  log: Entry[]
  /** Scenes that were seen, for the collection. */
  seen: string[]
}
export const WAYS: Ways = { on: true, movement: 'active', chatter: 'normal', social: 'normal', mischief: 'mild', help: 'reactive', focus: 'work', season: true }
export const useCrew = saved<CrewState>('crew', () => ({ mates: ['pinch', 'rusty', 'mochi'], ways: WAYS, one: {}, past: {}, log: [], seen: [] }))
export const crew = () => useCrew.getState()

/** The main buddy and seven more. More than that and nobody can follow what goes on. */
export const MOST = 8
/** How many walk about at once on a screen this wide. The others keep working out of sight. */
export const roomFor = (width: number) => (width < 700 ? 2 : width < 1000 ? 4 : MOST - 1)
export const matesOf = (s: Pick<CrewState, 'mates'>, main: BuddyId) => [...new Set(s.mates)].filter((m) => m !== main && Object.hasOwn(JOB_OF, m)).slice(0, MOST - 1)

export const JOBS: Record<JobKind, { name: string; about: string; busy: string; icon: string; widget: string }> = {
  day: { name: 'Plan my day', about: 'Finds room for what matters and warns when two things clash', busy: 'Keeping an eye on your day', icon: 'calendar-clock', widget: 'today' },
  tasks: { name: 'Keep tasks tidy', about: 'Notices what is late or too big, and offers to sort it', busy: 'Sorting your tasks', icon: 'list-checks', widget: 'tasks' },
  deadlines: { name: 'Watch deadlines', about: 'Speaks up early and offers time to work on them', busy: 'Watching your deadlines', icon: 'flag', widget: 'deadlines' },
  builds: { name: 'Watch my projects', about: 'Tells you when a build fails or is fixed', busy: 'Watching your builds', icon: 'hammer', widget: 'builds' },
  breaks: { name: 'Look after breaks', about: 'Suggests a pause after a long stretch of work', busy: 'Counting the minutes to a break', icon: 'coffee', widget: 'nudges' },
  signals: { name: 'Sum up signals', about: 'Turns a pile of signals into one line', busy: 'Reading your signals', icon: 'bell', widget: 'inbox' },
  money: { name: 'Watch spending', about: 'Keeps your token use next to your budget', busy: 'Counting coins', icon: 'coins', widget: 'tokens' },
  habits: { name: 'Cheer for habits', about: 'Remembers your habits without ever nagging', busy: 'Looking after your habits', icon: 'sprout', widget: 'habits' },
  notes: { name: 'Keep ideas', about: 'Writes down what you tell it', busy: 'Sharpening pencils', icon: 'sticky-note', widget: 'notes' },
  music: { name: 'Listen along', about: 'Dances to what is playing', busy: 'Listening', icon: 'music', widget: 'media' },
}
/** What each one does when nobody gave it another job. */
export const JOB_OF: Record<BuddyId, JobKind> = { wick: 'day', gus: 'signals', pinch: 'tasks', bob: 'signals', otto: 'tasks', pip: 'breaks', finn: 'deadlines', mochi: 'breaks', pearl: 'music', rusty: 'builds', skipper: 'day', nova: 'notes', inky: 'notes', pebble: 'habits', echo: 'signals', barnaby: 'money', wisp: 'signals' }
export const jobOf = (s: CrewState, id: BuddyId): JobKind | null => { const j = s.one[id]?.job; return j === null ? null : j && Object.hasOwn(JOBS, j) ? j : JOB_OF[id] }
export const TOOL_OF: Partial<Record<JobKind, Tool>> = { builds: 'laptop', tasks: 'clipboard', deadlines: 'clipboard', day: 'clipboard', breaks: 'pillow', signals: 'telescope', music: 'headphones', notes: 'mug' }
export const hatOfDay = (d: Date): Hat => { const n = (d.getMonth() + 1) * 100 + d.getDate(); return n >= 1231 || n === 101 ? 'party' : n >= 1210 && n <= 1226 ? 'santa' : n >= 1025 && n <= 1031 ? 'wizard' : 'none' }
export const wearOf = (s: CrewState, id: BuddyId): Wear => ({ hat: s.ways.season === false ? 'none' : hatOfDay(new Date()), glasses: 'none', neck: 'none', tool: TOOL_OF[jobOf(s, id) ?? 'notes'] ?? 'none', ...s.one[id]?.wear })
export const waysOf = (s: CrewState, id: BuddyId): Ways => { const o = s.one[id]; return { ...WAYS, ...s.ways, ...(o?.movement && { movement: o.movement }), ...(o?.chatter && { chatter: o.chatter }) } }

export const putOne = (id: BuddyId, p: Partial<One>) => useCrew.setState((s) => ({ one: { ...s.one, [id]: { ...s.one[id], ...p } } }))
export const putWear = (id: BuddyId, p: Partial<Wear>) => putOne(id, { wear: { ...crew().one[id]?.wear, ...p } })
export const putWays = (p: Partial<Ways>) => useCrew.setState((s) => ({ ways: { ...WAYS, ...s.ways, ...p } }))
export const toggleMate = (id: BuddyId) => useCrew.setState((s) => ({ mates: s.mates.includes(id) ? s.mates.filter((m) => m !== id) : [...s.mates, id].slice(0, MOST) }))
export const note = (e: Omit<Entry, 'id' | 'at'>): string => { const id = uid(); useCrew.setState((s) => ({ log: [{ ...e, id, at: Date.now() }, ...s.log].slice(0, 200) })); return id }
export const mark = (id: string, p: Partial<Entry>) => useCrew.setState((s) => ({ log: s.log.map((e) => (e.id === id ? { ...e, ...p } : e)) }))

/* ---------- How they get on ---------- */
export const pair = (a: BuddyId, b: BuddyId) => [a, b].sort().join('+')
/** Some of them started out with a history. */
const BORN: Record<string, Bond> = { 'gus+pinch': 'pranks', 'finn+pip': 'rivals', 'bob+wick': 'best', 'mochi+pearl': 'best', 'barnaby+pebble': 'guardian', 'mochi+skipper': 'guardian', 'inky+rusty': 'rivals', 'echo+gus': 'pranks', 'otto+rusty': 'best', 'nova+pearl': 'friends', 'wick+wisp': 'best', 'bob+wisp': 'friends', 'gus+wisp': 'pranks' }
const COLD = new Set(['argue', 'fight', 'race', 'tag'])
const TRICKS = new Set(['tease', 'prank', 'photobomb'])
export function bond(s: Pick<CrewState, 'past'>, a: BuddyId, b: BuddyId): { kind: Bond; times: number } {
  const p = pair(a, b), done = s.past[p] ?? {}
  let warm = 0, cold = 0, tricks = 0
  for (const [k, n] of Object.entries(done)) { if (TRICKS.has(k)) tricks += n; else if (COLD.has(k)) cold += n; else warm += n }
  const times = warm + cold + tricks
  if (times < 6) return { kind: BORN[p] ?? (times > 2 ? 'friends' : 'new'), times }
  if (tricks > warm && tricks >= cold) return { kind: 'pranks', times }
  if (cold > warm) return { kind: 'rivals', times }
  return { kind: BORN[p] === 'guardian' ? 'guardian' : warm > 14 ? 'best' : 'friends', times }
}
export const BOND: Record<Bond, string> = { new: 'Just met', friends: 'Friends', best: 'Best friends', rivals: 'Rivals', pranks: 'Partners in mischief', guardian: 'Looks out for the other' }
export const lived = (a: BuddyId, b: BuddyId, kind: string) => useCrew.setState((s) => { const p = pair(a, b); return { past: { ...s.past, [p]: { ...s.past[p], [kind]: (s.past[p]?.[kind] ?? 0) + 1 } }, seen: s.seen.includes(kind) ? s.seen : [...s.seen, kind] } })
