import type { QuietHours } from '../core/notify'
import type { KeyMap } from '../core/keys'
import type { Price } from '../core/tokens/pricing'
import { ROAM, type Roam } from '../core/roam'
import type { Mode } from '../core/types'
import { HABITS, VOICE, type Habits, type VoiceSetting } from '../buddies/habits'
import { DEFAULT_THEME, type BackgroundId, type Theme } from '../theme/themes'
import { saved } from './persist'

export type BuddyId = 'wick' | 'gus' | 'pinch' | 'bob' | 'otto' | 'pip' | 'finn' | 'mochi' | 'pearl' | 'rusty' | 'skipper' | 'nova' | 'inky' | 'pebble' | 'echo' | 'barnaby' | 'wisp'
/** What the scenes react to. */
export interface WorldSetting { lamp: boolean; weather: boolean; focus: boolean; day: boolean }
/** Themes that change by themselves. An empty one leaves it at the theme that was picked. */
export interface AutoTheme { on: boolean; day: string; night: string; focus: string; /** By the id of a profile. */ profiles: Record<string, string>; /** The hours of the day theme. */ from: number; to: number }
export interface Place { name: string; lat: number; lon: number }

export interface Settings {
  allow?: Partial<Record<'speech' | 'location' | 'clipboardTools' | 'taskPictures', boolean>>
  phoneJobs?: boolean
  sceneBuddy?: boolean
  lighthouseKeeper?: boolean
  overview?: boolean
  looseGrid?: boolean
  freePlacement?: boolean
  /** A phone starts with the simple home. */
  phoneHome?: boolean
  /** The side a phone is held on, when everything should be in reach of that thumb. */
  hand?: 'off' | 'left' | 'right'
  batterySaver?: boolean
  sceneDetail?: 'default' | '2d' | '3d'
  buddyDetail?: 'default' | '2d' | '3d'
  meeting?: { dnd: boolean; dndUntil?: number; focus: boolean }
  textSize: 'normal' | 'large' | 'larger'
  welcomed: boolean
  name: string
  mode: Mode
  theme: string
  autoTheme: AutoTheme
  customThemes: Theme[]
  /** Overrides the theme's own background when set. */
  background: BackgroundId | null
  backgroundDim: number
  gradient: { from: string; to: string; angle: number }
  performance: 'auto' | 'high' | 'low'
  motion: 'system' | 'full' | 'reduced'
  /** Everything with depth, or everything flat with pixel art. */
  depth: '3d' | '2d'
  tilt: boolean
  world: WorldSetting
  clock24: boolean
  celsius: boolean
  place: Place | null
  githubUser: string
  /** xAI's team ID. Not a secret, unlike the key that goes with it. */
  xaiTeam: string
  mailQuery: string
  buddy: { on: boolean; id: BuddyId; size: number; x: number }
  /** Where they walk on the desktop, outside of this window. Read it with cleanRoam. */
  roam: Roam
  /** How the buddy behaves, and whether it speaks out loud. */
  talk: Habits
  voice: VoiceSetting
  /** Titles of songs may go to lrclib.net to find their words. Settled on each device. */
  lyrics: boolean
  /** The small player at the bottom of the page. */
  mini: boolean
  /** The buddy says nothing by itself until this moment. */
  hushUntil?: number
  sound: { on: boolean; volume: number }
  /** Which kinds of sounds there are when sounds are on, and the sea during focus. */
  sounds: { signals: boolean; done: boolean; focus: boolean; deck: boolean; panels: boolean; sea: boolean }
  /** Reminders and timers make a sound even when other sounds are off. */
  ring: boolean
  dnd: boolean
  dndUntil?: number
  quiet: QuietHours
  repeatUrgent?: boolean
  urgentBreaksThrough: boolean
  /** Quiet hours ended early by hand, until this moment. */
  quietSkip?: number
  /** Muted sources, and sounds of their own. */
  sources: Record<string, { mute?: boolean; sound?: string; buddy?: BuddyId }>
  /** Which buddy brings which kind of alert, by the ids in buddies/who. Without one it is the main buddy. */
  carriers?: Record<string, BuddyId>
  eventLead: number
  brief: boolean
  budget: { on: boolean; amount: number; period: 'week' | 'month' }
  prices: Price[]
  /** The person says their Codex runs in the fast tier. The logs do not show it. */
  codexFast: boolean
  focus: { work: number; short: number; long: number }
  /** Keys inside the app that were changed. An empty one is switched off. */
  keys: KeyMap
  paletteKey: string
  showKey: string
  /** Takes a picture of the screen for a task. */
  shotKey: string
  deckColumns: number
  dockSide: 'left' | 'right'
}

export const defaults: Settings = {
  textSize: 'normal', welcomed: false, name: '', mode: 'dashboard', theme: DEFAULT_THEME, autoTheme: { on: false, day: '', night: '', focus: '', profiles: {}, from: 7, to: 19 }, customThemes: [], background: null, backgroundDim: 0.15,
  gradient: { from: '#0b3a40', to: '#ffcb70', angle: 160 },
  performance: 'auto', motion: 'system', depth: '3d', tilt: true, world: { lamp: true, weather: true, focus: true, day: true }, clock24: false, celsius: false, place: null, githubUser: '', xaiTeam: '',
  mailQuery: 'newer_than:30d (internship OR intern OR application OR interview OR recruiter) -category:promotions',
  buddy: { on: true, id: 'wick', size: 1, x: 0.86 }, roam: ROAM, talk: HABITS, voice: VOICE, lyrics: false, mini: false,
  sound: { on: false, volume: 0.5 }, sounds: { signals: true, done: true, focus: true, deck: true, panels: true, sea: false }, ring: true,
  dnd: false, quiet: { enabled: true, from: 60, to: 420 }, urgentBreaksThrough: true, sources: {}, eventLead: 10, brief: true,
  budget: { on: false, amount: 100, period: 'month' }, prices: [], codexFast: false, focus: { work: 25, short: 5, long: 15 },
  keys: {}, paletteKey: 'CommandOrControl+Shift+Space', showKey: 'CommandOrControl+Shift+P', shotKey: '', deckColumns: 4, dockSide: 'right',
}

interface Actions {
  set: (patch: Partial<Settings>) => void
  saveTheme: (t: Theme) => void
  removeTheme: (id: string) => void
}

export const useSettings = saved<Settings & Actions>('settings', (set) => ({
  ...defaults,
  // New quiet hours count from now on, also when the last ones were ended early.
  // Picking a theme by hand or with a button means that one, so the automatic ones step back.
  set: (patch) => set((s) => ({ ...('quiet' in patch && { quietSkip: undefined }), ...('theme' in patch && !('autoTheme' in patch) && s.autoTheme?.on && { autoTheme: { ...s.autoTheme, on: false } }), ...patch })),
  saveTheme: (t) => set((s) => ({ customThemes: [...s.customThemes.filter((x) => x.id !== t.id), { ...t, custom: true }], theme: t.id, ...(s.autoTheme?.on && s.theme !== t.id && { autoTheme: { ...s.autoTheme, on: false } }) })),
  removeTheme: (id) => set((s) => ({ customThemes: s.customThemes.filter((x) => x.id !== id), theme: s.theme === id ? DEFAULT_THEME : s.theme })),
}))
export const settings = () => useSettings.getState()
