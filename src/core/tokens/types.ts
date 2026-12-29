export type Provider = 'claude' | 'codex' | 'gemini' | 'grok'

/** Saved bands 1 and 2 still mean over 100K and over 272K. Grok includes exactly 200K, Gemini does not. */
export type CtxBand = 0 | 1 | 2 | 3 | 4

export interface UsageRecord {
  key: string
  ts: number
  provider: Provider
  model: string
  project: string
  input: number
  output: number
  cacheRead: number
  cacheWriteShort: number
  cacheWriteLong: number
  reasoning: number
  ctx: CtxBand
  fast: boolean
  /** Complete reported charge in dollars. */
  billed?: number
  /** Grok groups several calls to one model into a single row. */
  calls?: number
  grokSession?: string
  /** A migrated Gemini log supersedes its original snapshot. */
  legacy?: boolean
  /** Request id, when the log has one. Two copies of a reply only differ if both have one and they disagree. */
  req?: string
  /** Other keys this same reply is known under. A file that was copied half way may only have one of those. */
  also?: string[]
  /** From a running total and not from a response. */
  count?: boolean
  /** Set on a response in a forked session whose count may also stand in its parent's file. */
  from?: { session: string; lineage: string[]; sig: string; started: number }
  /**
   * Set on count rows in a forked Codex session, which may be its own work or history written out again.
   * `lineage` lists the ancestors, nearest first, and `sig` is what identifies the row inside a session.
   * `burst` says the row came in the unbroken run of writing that starts a fork.
   */
  fork?: { session: string; lineage: string[]; sig: string; started: number; burst: boolean }
}

export interface UsageBucket {
  day: string
  provider: Provider
  model: string
  project: string
  ctx: CtxBand
  fast: boolean
  /** Complete reported charge in dollars. */
  billed?: number
  input: number
  output: number
  cacheRead: number
  cacheWriteShort: number
  cacheWriteLong: number
  reasoning: number
  requests: number
}

export interface ScanResult {
  buckets: UsageBucket[]
  files: number
  duplicates: number
  roots: { path: string; provider: Provider; found: boolean; files: number }[]
  scannedAt: number
  errors: string[]
}

export function band(prompt: number): CtxBand {
  if (prompt > 272_000) return 2
  if (prompt > 200_000) return 4
  if (prompt === 200_000) return 3
  return prompt > 100_000 ? 1 : 0
}
