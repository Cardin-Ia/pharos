export type Provider = 'claude' | 'codex'

/** Prompt size bands. Some models charge more once a prompt passes a threshold. */
export type CtxBand = 0 | 1 | 2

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

export const band = (promptTokens: number): CtxBand => (promptTokens > 272_000 ? 2 : promptTokens > 100_000 ? 1 : 0)
