import { saved, uid } from './persist'

interface Entry { id: string; at: number; what: string; result: string }

export const useActivity = saved<{ entries: Entry[] }>('activity', () => ({ entries: [] }))

export function recordActivity(what: string, result: string) {
  const entry = { id: uid(), at: Date.now(), what, result }
  useActivity.setState((s) => ({ entries: [entry, ...s.entries].slice(0, 200) }))
}
