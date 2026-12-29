import { saved, uid } from '../store/persist'
import { settings } from '../store/settings'

/** A focus block that is planned. Once it is started it is the timer, and once that is over it is in the focus log. */
export interface Plan { id: string; at: number; minutes: number; label?: string; /** The task it is for. */ task?: string }
export const usePlans = saved<{ plans: Plan[] }>('plans', () => ({ plans: [] }))

const WEEK = 7 * 86400e3
const put = (fn: (l: Plan[]) => Plan[]) => { const old = Date.now() - WEEK; usePlans.setState((s) => ({ plans: fn(s.plans).filter((p) => p.at > old).sort((a, b) => a.at - b.at) })) }
export function addPlan(at: number, o: { minutes?: number; label?: string; task?: string } = {}): Plan {
  const p: Plan = { id: uid(), at, minutes: o.minutes ?? settings().focus.work, ...(o.label && { label: o.label.slice(0, 120) }), ...(o.task && { task: o.task }) }
  put((l) => [...l, p])
  return p
}
export const movePlan = (id: string, at: number) => put((l) => l.map((p) => (p.id === id ? { ...p, at } : p)))
export const dropPlan = (id: string) => put((l) => l.filter((p) => p.id !== id))
export const returnPlan = (p: Plan) => put((l) => (l.some((x) => x.id === p.id) ? l : [...l, p]))
