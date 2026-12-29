import type { Extra } from './extra'

/** Every widget that has its own file in ./more. Those files take what they need from ./extra, never from here. */
export const MORE: Record<string, Extra> = Object.fromEntries(Object.values(import.meta.glob<{ default: Extra }>('./more/*.ts', { eager: true })).map((m) => [m.default.id, m.default]))
