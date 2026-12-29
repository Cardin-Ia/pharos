import { create } from 'zustand'
import type { GitHubData, MailItem, NowPlaying, Stats } from '../platform/types'
import type { ScanResult } from '../core/tokens/types'
import type { CalEvent } from '../core/types'
import type { Weather } from '../core/weather'
import type { OfficialUsage } from '../platform/types'

export interface Feed<T> { data: T | null; error: string | null; busy: boolean; at: number }
const empty = <T,>(): Feed<T> => ({ data: null, error: null, busy: false, at: 0 })

export interface LiveState {
  calendar: Feed<CalEvent[]>
  github: Feed<GitHubData>
  mail: Feed<MailItem[]>
  weather: Feed<Weather>
  tokens: Feed<ScanResult>
  stats: Feed<Stats>
  media: Feed<NowPlaying | null>
  officialClaude: Feed<OfficialUsage>
  officialCodex: Feed<OfficialUsage>
  history: { cpu: number[]; mem: number[] }
}
export type FeedName = Exclude<keyof LiveState, 'history'>

/** Fetched data. Never saved to disk, so an old copy can never pass for a fresh one. */
export const useLive = create<LiveState>(() => ({
  calendar: empty(), github: empty(), mail: empty(), weather: empty(), tokens: empty(), stats: empty(), media: empty(),
  officialClaude: empty(), officialCodex: empty(), history: { cpu: [], mem: [] },
}))
export const setFeed = <K extends FeedName>(k: K, patch: Partial<LiveState[K]>) => useLive.setState((s) => ({ [k]: { ...s[k], ...patch } }) as Partial<LiveState>)
