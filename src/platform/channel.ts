import { PREFIX } from './storage'

/** What windows and tabs tell each other. Never anything secret, and never anything that makes a button run. */
export type Word = { saved: string[] } | { erased: true } | { reload: string } | { cheer: true } | { speak: string } | { demoPlayer: true } | { brought: string; rev?: number; data: unknown; note: string | null; at: number } | { unlinked: string } | { missing: string } | { sheet: string; tab?: string }
  /** Pop-outs, see src/popout/pops.ts: what is out, what closed, who is there, and a wish to close one. */
  | { popped: unknown } | { popGone: string } | { pops: true } | { bring: string } | { tick: true }
  /** Another window of the desktop app asks the main one for data, and gets the copy the main one has. */
  | { want: string; link?: true; force?: boolean; day?: number } | { have: string; link?: true; feed: unknown; history?: unknown }
  /** A press on a player that only the main window may speak to. */
  | { play: { from: string; command: string; value?: number } }
  /** Something only the main window has room for. */
  | { open: unknown }

const line = typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel(`${PREFIX}windows`)
const ears = new Set<(w: Word) => void>()
if (line) line.onmessage = (e: MessageEvent<Word>) => { if (e.data && typeof e.data === 'object') for (const f of ears) f(e.data) }

export const say = (w: Word) => { line?.postMessage(w) }
export const hear = (f: (w: Word) => void) => { ears.add(f); return () => { ears.delete(f) } }
