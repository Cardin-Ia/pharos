import { Decompress } from 'fzstd'
import { UsageCollector } from './collector'
import { LogReader } from './reader'
import type { UsageBucket, UsageRecord } from './types'

export interface ImportResult {
  buckets: UsageBucket[]
  /** Files that were read to the end, with or without usage in them. */
  files: number
  replies: number
  duplicates: number
  /** Rows inside good files that were cut off or garbled. */
  broken: number
  /** The files those rows are in. */
  torn: string[]
  /** Every file with usage in it, by where it is: how many tokens its own rows add up to, copies of other files included. */
  each: Record<string, { tokens: number; torn: boolean }>
  /** Bare usage files may include child sessions already counted by a parent. */
  unverifiedGrokSessions: number
  rejected: { name: string; path: string; why: string }[]
}

/** Enough for years of logs. A small packed file that unfolds past this is a mistake or a trap. */
export const MOST_BYTES = 4e9

/** Everything that went through, new or from a cache. */
export const tokensOf = (r: Pick<UsageBucket, 'input' | 'output' | 'cacheRead' | 'cacheWriteShort' | 'cacheWriteLong'>) => r.input + r.output + r.cacheRead + r.cacheWriteShort + r.cacheWriteLong
const words = (n: number) => (n >= 1e9 ? `${+(n / 1e9).toFixed(1)} GB` : `${Math.max(1, Math.round(n / 1e6))} MB`)

/** A file read out of a followed folder does not know its own path, so that comes along. */
export type LogFile = File | { file: File; path: string }

async function readOne(f: File, path: string, all: UsageCollector, limit: number): Promise<{ broken: number; tokens: number }> {
  const log = new LogReader(path)
  const text = new TextDecoder()
  const found: UsageRecord[] = []
  // One at a time: a big file holds more rows than a function call can take at once.
  const keep = (rs: UsageRecord[]) => { for (const r of rs) found.push(r) }
  let size = 0
  const take = (bytes: Uint8Array, last?: boolean) => {
    size += bytes.length
    if (size > limit) throw new Error(`Holds more than ${words(limit)}`)
    keep(log.push(text.decode(bytes, { stream: !last })))
  }
  const header = new DataView(await f.slice(0, 4).arrayBuffer())
  const packed = header.byteLength === 4 && header.getUint32(0, true) === 0xfd2fb528 ? new Decompress(take) : null
  const stream = f.stream().getReader()
  try {
    for (;;) {
      const { done, value } = await stream.read()
      if (packed) packed.push(value ?? new Uint8Array(), done)
      else if (value) take(value, false)
      if (done) break
    }
  } finally { void stream.cancel().catch(() => {}) }
  keep(log.end())
  if (!log.provider) throw new Error('Not a Claude Code, Codex, Gemini CLI or Grok Build log')
  // Only counted once the whole file has been read, so half a file never slips in.
  if (log.session) all.addGrokSession(log.session)
  all.addAll(found, log.removedGemini)
  return { broken: log.broken, tokens: found.reduce((n, r) => n + tokensOf(r), 0) }
}

/** Reads log files one piece at a time and keeps only the daily totals. */
export async function importLogs(files: LogFile[], progress: (done: number, name: string) => void = () => {}, limit = MOST_BYTES): Promise<ImportResult> {
  const all = new UsageCollector()
  const rejected: ImportResult['rejected'] = []
  const torn: string[] = []
  const each: ImportResult['each'] = {}
  let broken = 0
  for (const [i, x] of files.entries()) {
    const f = 'file' in x ? x.file : x
    const path = 'file' in x ? x.path : x.webkitRelativePath || x.name
    progress(i, f.name)
    try { const r = await readOne(f, path, all, limit); broken += r.broken; if (r.broken) torn.push(f.name); if (r.tokens) each[path] = { tokens: r.tokens, torn: r.broken > 0 } } catch (e) {
      const why = (e as Error)?.message ?? ''
      rejected.push({ name: f.name, path, why: /^(Holds|Not a)/.test(why) ? why : 'Damaged or not finished' })
    }
  }
  return { replies: all.size, buckets: all.buckets(), files: files.length - rejected.length, duplicates: all.duplicates, unverifiedGrokSessions: all.unverifiedGrokSessions, broken, torn, each, rejected }
}
