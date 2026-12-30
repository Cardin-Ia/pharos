import { create } from 'zustand'
import type { BuddyId } from '../store/settings'
import type { Tone } from './scenes'
/** What only matters while this window is open. */
export const useNowCrew = create<{ menu: BuddyId | null; scene: Tone | null; ask: { tone: Tone; who?: BuddyId; n: number } | null; here: BuddyId[]; words: { who: BuddyId; text: string; entry?: string; n: number } | null }>(() => ({ menu: null, scene: null, ask: null, here: [], words: null }))
let n = 0
export const playNow = (tone: Tone, who?: BuddyId) => useNowCrew.setState({ ask: { tone, who, n: ++n } })
export const tell = (who: BuddyId, text: string, entry?: string) => useNowCrew.setState({ words: { who, text, entry, n: ++n } })
