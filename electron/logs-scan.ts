import { closeSync, constants, fstatSync, lstatSync, openSync, readdirSync, readSync, type Stats } from 'node:fs'
import { join, posix } from 'node:path'
import { Decompress } from 'fzstd'
import { UsageCollector } from '../src/core/tokens/collector'
import { MOST_BYTES } from '../src/core/tokens/importer'
import { LogReader } from '../src/core/tokens/reader'
import type { Provider, ScanResult, UsageRecord } from '../src/core/tokens/types'
import type { LogRoot } from './logs'

// Windows can give two device numbers for one file, depending on how it is asked.
const device = (s: Stats) => process.platform === 'win32' ? 0 : s.dev
function stamp(s: Stats) {
  return [device(s), s.ino, s.size, s.mtimeMs, s.ctimeMs].join(':')
}

/** Read a bounded snapshot. Never retain the source text or commit a partial decompression. */
export function readLog(path: string, provider: Provider, before: Stats) {
  // Snapshots must identify themselves. A torn JSON object can otherwise
  // look like a series of bad lines in an already identified provider's log.
  const reader = new LogReader(path, path.endsWith('.json') ? null : provider)
  const records: UsageRecord[] = []
  const decoder = new TextDecoder()
  let bytes = 0
  function take(chunk: Uint8Array) {
    bytes += chunk.length
    if (bytes > MOST_BYTES) throw new Error('Log too large')
    for (const row of reader.push(decoder.decode(chunk, { stream: true }))) records.push(row)
  }
  const packed = path.endsWith('.zst') ? new Decompress(take) : null
  const fd = openSync(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK)
  try {
    const opened = fstatSync(fd)
    if (!opened.isFile() || opened.ino !== before.ino || device(opened) !== device(before)) throw new Error('Log replaced')
    let left = opened.size
    while (left) {
      const buffer = new Uint8Array(Math.min(left, 64 * 1024))
      const n = readSync(fd, buffer)
      if (!n) throw new Error('Log truncated')
      left -= n
      const chunk = buffer.subarray(0, n)
      if (packed) packed.push(chunk)
      else take(chunk)
    }
    packed?.push(new Uint8Array(), true)
    for (const row of reader.push(decoder.decode())) records.push(row)
    for (const row of reader.end()) records.push(row)
    if (reader.provider !== provider) throw new Error('Damaged log')
    // An active JSONL writer may have appended more rows. Use the snapshot
    // this time, but only cache files that stayed unchanged through EOF.
    const after = fstatSync(fd)
    if (after.size < opened.size) throw new Error('Log truncated')
    return {
      stamp: stamp(opened) === stamp(after) ? stamp(after) : null,
      records, session: reader.session, removed: reader.removedGemini, broken: reader.broken,
    }
  } finally { closeSync(fd) }
}

type Parsed = ReturnType<typeof readLog>

// Only enter directories that can lead to a listed file (not the rest of Gemini's tmp tree).
function canDescend(patterns: string[], relative: string) {
  const depth = relative.split('/').length
  return patterns.some((pattern) => {
    if (pattern.startsWith('**/')) return true
    const parts = pattern.split('/')
    return depth < parts.length && posix.matchesGlob(relative, parts.slice(0, depth).join('/'))
  })
}

function collect(files: Iterable<Parsed>) {
  const all = new UsageCollector()
  for (const file of files) {
    if (file.session) all.addGrokSession(file.session)
    all.addAll(file.records, file.removed)
  }
  return { buckets: all.buckets(), duplicates: all.duplicates, unverified: all.unverifiedGrokSessions }
}

/** Worker only. Reconcile the current file list on every scan, including deletions. */
export function createScanner(roots: LogRoot[], read = readLog) {
  let cache = new Map<string, Parsed>()
  let totals: ReturnType<typeof collect> | undefined
  return function scan(): ScanResult {
    const next = new Map<string, Parsed>()
    const errors: string[] = []
    let changed = false
    let broken = 0
    const reports = roots.map(({ path, provider, files, metadata = [] }) => {
      const report = { path, provider, found: false, files: 0 }
      const patterns = [...files, ...metadata]
      let failed = 0
      function visit(folder: string, prefix: string) {
        for (const entry of readdirSync(folder, { withFileTypes: true })) {
          const relative = prefix + entry.name
          const file = join(folder, entry.name)
          try {
            if (entry.isDirectory()) {
              if (canDescend(patterns, relative)) visit(file, relative + '/')
              continue
            }
            if (!entry.isFile()) continue
            const meta = metadata.some((p) => posix.matchesGlob(relative, p))
            if (!meta && !files.some((p) => posix.matchesGlob(relative, p))) continue
            const info = lstatSync(file)
            if (!info.isFile()) continue
            const key = provider + ':' + file
            let parsed = cache.get(key)
            if (parsed?.stamp !== stamp(info)) {
              parsed = read(file, provider, info)
              if (meta) {
                if (!parsed.session) throw new Error('Missing Grok metadata')
                parsed.records = []
              }
              changed = true
            }
            next.set(key, parsed)
            broken += parsed.broken
            if (!meta) report.files++
          } catch { failed++ }
        }
      }
      try {
        if (lstatSync(path, { throwIfNoEntry: false })?.isDirectory()) {
          report.found = true
          visit(path, '')
        }
      } catch { failed++ }
      if (failed) errors.push(`Could not read ${failed} ${failed === 1 ? 'entry' : 'entries'} in ${path}.`)
      return report
    })
    if (!totals || changed || next.size !== cache.size) totals = collect(next.values())
    cache = next
    const { buckets, duplicates, unverified } = totals
    if (broken) errors.push(`Skipped ${broken} damaged log ${broken === 1 ? 'row' : 'rows'}.`)
    if (unverified) errors.push(`Missing metadata for ${unverified} Grok ${unverified === 1 ? 'session' : 'sessions'}. Child usage may be counted twice.`)
    return { buckets, duplicates, roots: reports, files: reports.reduce((n, r) => n + r.files, 0), scannedAt: Date.now(), errors }
  }
}
