import { create } from 'zustand'
import type { Volume } from '../platform/types'
import { saved } from './persist'

interface KeysState {
  /** For switches nobody can look into: which way each one was pressed last. */
  last: Record<string, boolean>
  press: (id: string, on: boolean) => void
}
export const useKeys = saved<KeysState>('keys', (set) => ({
  last: {},
  press: (id, on) => set((s) => ({ last: Object.fromEntries([...Object.entries(s.last).filter(([k]) => k !== id).slice(-300), [id, on]]) })),
}))

interface SystemState {
  volume: Volume | null
  /** The app in front. Only its name, only in memory, and only looked at while a page asks for it. */
  front: string | null
  current: string | null
  /** The ones that were in front lately, to choose from. */
  apps: string[]
  /** While somebody chooses apps for a page. */
  choosing: boolean
  /** How many paired devices are looking. */
  phones: number
  /** Where a timer slider is while it is being moved. */
  sliding: number | null
}
/** How the computer is right now. Never saved. */
export const useSystem = create<SystemState>(() => ({ volume: null, front: null, current: null, apps: [], choosing: false, phones: 0, sliding: null }))
