import type { Source } from './types'

/** Every file in src/connect/sources is a source by itself. There is no list to keep. */
export const SOURCES: Record<string, Source> = Object.fromEntries(
  Object.values(import.meta.glob<{ default: Source }>('./sources/*.ts', { eager: true })).map((m) => [m.default.id, m.default] as const).sort((a, b) => a[1].name.localeCompare(b[1].name)),
)
