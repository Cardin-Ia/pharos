import { PREFIX } from './storage'

/** What windows and tabs tell each other. Never anything secret, and never anything that makes a button run. */
export type Word = { saved: string[] } | { erased: true } | { reload: string } | { cheer: true } | { speak: string } | { brought: string; rev?: number; data: unknown; note: string | null; at: number } | { unlinked: string } | { missing: string } | { sheet: string; tab?: string }

const line = typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel(`${PREFIX}windows`)
const ears = new Set<(w: Word) => void>()
if (line) line.onmessage = (e: MessageEvent<Word>) => { if (e.data && typeof e.data === 'object') for (const f of ears) f(e.data) }

export const say = (w: Word) => { line?.postMessage(w) }
export const hear = (f: (w: Word) => void) => { ears.add(f); return () => { ears.delete(f) } }
