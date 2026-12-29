import { create } from 'zustand'
import type { GitHubData, MailItem, NowPlaying, Stats } from '../platform/types'
import type { ScanResult } from '../core/tokens/types'
import type { CalEvent } from '../core/types'
import type { Weather } from '../core/weather'
import type { OfficialUsage } from '../platform/types'

export interface Feed<T> {
  data: T | null
  error: string | null
  /** Something worth knowing about data that did arrive. */
  note: string | null
  busy: boolean
  /** Last try, and the last time it worked. */
  at: number
  okAt: number
}
const empty = <T,>(): Feed<T> => ({ data: null, error: null, note: null, busy: false, at: 0, okAt: 0 })
/** Events, and the stretch of time they were asked for. Outside it Pharos does not know. */
export interface CalendarData { events: CalEvent[]; from: number; to: number }

export interface LiveState {
  calendar: Feed<CalendarData>
  github: Feed<GitHubData>
  mail: Feed<MailItem[]>
  weather: Feed<Weather>
  tokens: Feed<ScanResult>
  stats: Feed<Stats>
  media: Feed<NowPlaying | null>
  officialClaude: Feed<OfficialUsage>
  officialCodex: Feed<OfficialUsage>
  officialGrok: Feed<OfficialUsage>
  /** The last two minutes. Network is in bytes a second. */
  history: { cpu: number[]; mem: number[]; down: number[]; up: number[] }
}
export type FeedName = Exclude<keyof LiveState, 'history'>

/** Fetched data. Never saved to disk, so an old copy can never pass for a fresh one. */
export const useLive = create<LiveState>(() => ({
  calendar: empty(), github: empty(), mail: empty(), weather: empty(), tokens: empty(), stats: empty(), media: empty(),
  officialClaude: empty(), officialCodex: empty(), officialGrok: empty(), history: { cpu: [], mem: [], down: [], up: [] },
}))
export const clearFeed = (k: FeedName) => useLive.setState({ [k]: empty() } as Partial<LiveState>)
export const setFeed = <K extends FeedName>(k: K, patch: Partial<LiveState[K]>) => useLive.setState((s) => ({ [k]: { ...s[k], ...patch } }) as Partial<LiveState>)
