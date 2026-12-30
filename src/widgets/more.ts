import { DESKTOP } from './desktop-list'
import type { Extra } from './extra'

/** Every widget that has its own file in ./more. Those files take what they need from ./extra, never from here. */
export const MORE: Record<string, Extra> = Object.fromEntries([...DESKTOP.map((x) => [x.id, x] as const), ...Object.values(import.meta.glob<{ default: Extra }>('./more/*.ts', { eager: true })).map((m) => [m.default.id, m.default] as const)])
