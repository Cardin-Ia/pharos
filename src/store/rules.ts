import type { Rule } from '../core/types'
import { saved, uid } from './persist'

interface RulesState {
  rules: Rule[]
  /** When each one last did something, for the list and for rules that go by the clock. */
  ran: Record<string, number>
  put: (r: Omit<Rule, 'id'> & { id?: string }) => string
  remove: (id: string) => void
  /** `away` when a paired device is behind it. */
  turn: (id: string, on: boolean, away?: boolean) => void
}
/** Whoever switches it on is remembered. One that the person here has on already stays theirs when a device says "on" again. */
function flip({ away: was, ...r }: Rule, on: boolean, away?: boolean): Rule {
  return { ...r, on, ...(on && away && (!r.on || was) && { away: true }) }
}
export const useRules = saved<RulesState>('rules', (set) => ({
  rules: [], ran: {},
  put: (r) => {
    const x = { ...r, id: r.id ?? uid() }
    set((s) => ({ rules: s.rules.some((o) => o.id === x.id) ? s.rules.map((o) => (o.id === x.id ? x : o)) : [...s.rules, x] }))
    return x.id
  },
  remove: (id) => set((s) => ({ rules: s.rules.filter((r) => r.id !== id) })),
  // Switched on just after its time, a rule waits for the next one.
  turn: (id, on, away) => { const now = Date.now(); set((s) => ({ rules: s.rules.map((r) => (r.id === id ? flip(r, on, away) : r)), ...(on && { ran: { ...s.ran, [`${id}:set`]: now } }) })) },
}))
