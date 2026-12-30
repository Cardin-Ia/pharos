import { EMPTY_LIFE, type LifeData } from '../core/life'
import { saved, uid } from './persist'
import { toast } from './ui'

/** What the workspace, money and leisure widgets keep. The shapes are in src/core/life.ts. */
export const useLife = saved<LifeData>('life', () => EMPTY_LIFE)
type Rows = { [K in keyof LifeData]: LifeData[K] extends { id: string }[] ? K : never }[keyof LifeData]
type Row<K extends Rows> = LifeData[K][number]
type Books = { [K in keyof LifeData]: LifeData[K] extends Record<string, any> ? (string extends keyof LifeData[K] ? K : never) : never }[keyof LifeData]
const set = useLife.setState
const of = <K extends Rows>(s: LifeData, k: K) => s[k] as unknown as Row<K>[]

export const fresh = <T extends object>(x: T): T & { id: string } => ({ id: uid(), ...x })
/** Puts one in front, or in the place of the one with the same id. */
export const put = <K extends Rows>(k: K, x: Row<K>, last = false) => set((s) => { const l = of(s, k); return { [k]: l.some((o) => o.id === x.id) ? l.map((o) => (o.id === x.id ? x : o)) : last ? [...l, x] : [x, ...l] } })
export const alter = <K extends Rows>(k: K, id: string, p: Partial<Row<K>>) => set((s) => ({ [k]: of(s, k).map((o) => (o.id === id ? { ...o, ...p } : o)) }))
/** Takes one away, with a way back. */
export function take<K extends Rows>(k: K, id: string) {
  const l = of(useLife.getState(), k)
  const i = l.findIndex((o) => o.id === id)
  const x = l[i]
  if (!x) return
  set((s) => ({ [k]: of(s, k).filter((o) => o.id !== id) }))
  toast(`${(x as { title?: string }).title || 'It'} is gone.`, 'info', { label: 'Undo', run: () => set((s) => { const now = of(s, k); return now.some((o) => o.id === id) ? {} : { [k]: [...now.slice(0, i), x, ...now.slice(i)] } }) })
}
/** Writes one page of a book, or tears it out when there is nothing on it. */
export const write = <K extends Books>(k: K, id: string, v: LifeData[K][string] | undefined) => set((s) => { const { [id]: _, ...rest } = s[k] as Record<string, unknown>; return { [k]: v === undefined || v === '' ? rest : { ...rest, [id]: v } } })
/** Ids in the order they were dropped in. */
export const shift = <K extends Rows>(k: K, id: string, onto: string) => set((s) => { const l = [...of(s, k)]; const [a, b] = [l.findIndex((x) => x.id === id), l.findIndex((x) => x.id === onto)]; if (a < 0 || b < 0) return {}; l.splice(b, 0, ...l.splice(a, 1)); return { [k]: l } })
