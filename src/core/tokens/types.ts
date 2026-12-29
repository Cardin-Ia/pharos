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
  /**
   * Set on rows a forked Codex session copied from its parent. `lineage` lists the ancestors, nearest first,
   * and `sig` is what identifies the row inside a session.
   */
  copied?: { session: string; lineage: string[]; sig: string }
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
