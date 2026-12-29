/** What a widget lets the person set. The dialog, saving, and importing all work from this description. */
export type Value = string | number | boolean
export type Settings = Record<string, Value>
interface Base<T extends Value> { name: string; hint?: string; first: T }
export type Option =
  | (Base<boolean> & { kind: 'switch' })
  | (Base<string> & { kind: 'pick'; options: { id: string; name: string }[] | (() => { id: string; name: string }[]); keep?: true })
  | (Base<number> & { kind: 'number'; min: number; max: number; step: number; show?: (v: number) => string })
  | (Base<string> & { kind: 'text'; max: number; placeholder?: string })
  | (Base<string> & { kind: 'color' })
export type Options = Record<string, Option>
export type ValuesOf<O extends Options> = { [K in keyof O]: O[K]['first'] }

export const onOff = (name: string, first: boolean, hint?: string) => ({ kind: 'switch' as const, name, first, hint })
export const pick = (name: string, first: string, options: { id: string; name: string }[] | (() => { id: string; name: string }[]), hint?: string, /** What was picked stays picked while it is not on the list, for lists that come and go. */ keep?: true) => ({ kind: 'pick' as const, name, first, options, hint, keep })
export const amount = (name: string, first: number, min: number, max: number, step = 1, show?: (v: number) => string) => ({ kind: 'number' as const, name, first, min, max, step, show })
export const text = (name: string, max = 60, placeholder?: string, hint?: string) => ({ kind: 'text' as const, name, first: '', max, placeholder, hint })
export const tint = (name: string, hint?: string) => ({ kind: 'color' as const, name, first: '', hint })

export const choices = (o: Extract<Option, { kind: 'pick' }>) => (typeof o.options === 'function' ? o.options() : o.options)

/** The value as this option allows it, or what it is at first. A choice that is gone, like a deleted page, counts as none. */
export function fit(o: Option, v: unknown): Value {
  if (o.kind === 'switch') return typeof v === 'boolean' ? v : o.first
  if (o.kind === 'number') return typeof v === 'number' && Number.isFinite(v) ? Math.min(o.max, Math.max(o.min, v)) : o.first
  if (typeof v !== 'string') return o.first
  if (o.kind === 'color') return /^#[0-9a-f]{6}$/i.test(v) ? v : o.first
  if (o.kind === 'text') return v.slice(0, o.max)
  return (o.keep && v.length <= 80) || choices(o).some((c) => c.id === v) ? v : o.first
}
export const valuesOf = <O extends Options>(options: O, set?: Settings) =>
  Object.fromEntries(Object.entries(options).map(([k, o]) => [k, fit(o, set && Object.hasOwn(set, k) ? set[k] : undefined)])) as ValuesOf<O>

/** For what comes out of a file: only plain values, and not too many of them. Which ones mean something is decided on use. */
export function cleanSettings(x: unknown): Settings | undefined {
  if (!x || typeof x !== 'object' || Array.isArray(x)) return undefined
  const out = Object.entries(x).filter(([k, v]) => /^[a-zA-Z][a-zA-Z0-9]{0,30}$/.test(k) && (typeof v === 'boolean' || (typeof v === 'number' && Number.isFinite(v)) || typeof v === 'string')).slice(0, 30).map(([k, v]) => [k, typeof v === 'string' ? v.slice(0, 2000) : v] as const)
  return out.length ? Object.fromEntries(out) : undefined
}
