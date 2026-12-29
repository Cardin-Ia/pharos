import { execFile } from 'node:child_process'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import type { Result, Running } from '../src/platform/types'

export type Run = (file: string, args: string[]) => Promise<string>
const run: Run = (file, args) => new Promise((ok, no) => {
  // The first answer of a Windows machine that just started can take longer than ten seconds.
  execFile(file, args, { timeout: 25_000, windowsHide: true, maxBuffer: 4e6, env: { ...process.env, LC_ALL: 'C' } }, (e, out) => (e ? no(e) : ok(out)))
})
/** By its full path, so nothing of the same name elsewhere is started instead. */
const windows = (...rest: string[]) => join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', ...rest)

/** Bytes that came in and went out since the computer started, over its real network cards. */
export interface Traffic { down: number; up: number }
export const TRAFFIC: Record<string, (out: string) => Traffic | null> = {
  linux(out) {
    const rows = [...out.matchAll(/^\s*((?:en|eth|wl)\S*):\s*(.+)$/gm)].map((m) => m[2]!.split(/\s+/).map(Number))
    return rows.length ? { down: rows.reduce((a, r) => a + r[0]!, 0), up: rows.reduce((a, r) => a + r[8]!, 0) } : null
  },
  // One row per card and per address of it. Only the row of the card itself counts, and a tunnel would count twice.
  darwin(out) {
    const rows = out.split('\n').map((l) => l.trim().split(/\s+/)).filter((c) => /^en\d+$/.test(c[0]!) && c[2]?.startsWith('<Link')).map((c) => [Number(c.at(-5)), Number(c.at(-2))])
    return rows.length ? { down: rows.reduce((a, r) => a + r[0]!, 0), up: rows.reduce((a, r) => a + r[1]!, 0) } : null
  },
  // The words are in the language of Windows. The bytes are the first line that ends in two numbers.
  win32(out) { const m = /^\D*?(\d+)\s+(\d+)\s*$/m.exec(out); return m ? { down: +m[1]!, up: +m[2]! } : null },
}
export function createTraffic(platform: string = process.platform, start: Run = run, now = Date.now) {
  let before: (Traffic & { at: number }) | null = null
  let last: Traffic | null = null
  let misses = 0
  return async (): Promise<Traffic | null> => {
    const read = TRAFFIC[platform]
    if (!read || misses > 2) return null
    const at = now()
    if (before && at - before.at < 1500) return last
    try {
      const t = read(await (platform === 'linux' ? readFile('/proc/net/dev', 'utf8') : platform === 'win32' ? start(windows('netstat.exe'), ['-e']) : start('/usr/sbin/netstat', ['-ibn'])))
      if (!t) { misses++; return null }
      misses = 0
      // A counter that went backwards has started again, so this once there is nothing to say.
      last = before && t.down >= before.down && t.up >= before.up ? { down: ((t.down - before.down) * 1000) / (at - before.at), up: ((t.up - before.up) * 1000) / (at - before.at) } : null
      before = { ...t, at }
    } catch { misses++; last = null }
    return last
  }
}

/** `os.freemem` leaves out what a Mac keeps ready to give back, and would call nearly every Mac full. This is what Activity Monitor calls used. */
export function macMemory(out: string): number | null {
  const size = Number(/page size of (\d+)/.exec(out)?.[1])
  const of = (name: string) => Number(new RegExp(`^"?${name}"?:\\s+(\\d+)`, 'm').exec(out)?.[1])
  const used = (of('Anonymous pages') - of('Pages purgeable') + of('Pages wired down') + of('Pages occupied by compressor')) * size
  return Number.isFinite(used) && used > 0 ? used : null
}
export const memoryUsed = async (fallback: number, platform: string = process.platform, start: Run = run): Promise<number> => (platform === 'darwin' && macMemory(await start('/usr/bin/vm_stat', []).catch(() => ''))) || fallback

interface Seen { name: string; cpu: number; mem: number }
/** `1-02:03:04`, `02:03:04` or `3:04.56` as seconds. */
export const seconds = (t: string) => { const [d, rest] = t.includes('-') ? t.split('-') : ['0', t]; return Number(d) * 86400 + rest!.split(':').reduce((a, x) => a * 60 + Number(x), 0) }
/** Lines of: id, seconds of processor time so far, memory, name. */
export function readRunning(out: string, windowsBytes: boolean): Map<string, Seen> {
  const all = new Map<string, Seen>()
  for (const line of out.split(/\r?\n/)) {
    const m = /^\s*(\d+)\s+(\S+)\s+(\d+)\s+(.+?)\s*$/.exec(line)
    const cpu = m ? seconds(m[2]!) : NaN
    if (m && Number.isFinite(cpu)) all.set(m[1]!, { name: m[4]!.slice(0, 80), cpu, mem: +m[3]! * (windowsBytes ? 1 : 1024) })
  }
  return all
}
/** One line for each program: a browser is a dozen processes, and that is no use to anyone. */
export function busiest(before: Map<string, Seen>, after: Map<string, Seen>, took: number, cores: number): Running[] {
  const by = new Map<string, Running>()
  for (const [id, p] of after) {
    const old = before.get(id)
    const cpu = old && old.name === p.name ? Math.max(0, p.cpu - old.cpu) / took / cores : 0
    const name = p.name.replace(/ (Helper|Web Content|Networking)\b.*$/, '').replace(/\.exe$/i, '')
    const r = by.get(name) ?? { name, cpu: 0, mem: 0, count: 0 }
    by.set(name, { name, cpu: Math.min(1, r.cpu + cpu), mem: r.mem + p.mem, count: r.count + 1 })
  }
  const all = [...by.values()]
  // The first of each, so that switching between the two orders needs no second look.
  return [...new Set([...all.toSorted((a, b) => b.cpu - a.cpu).slice(0, 12), ...all.toSorted((a, b) => b.mem - a.mem).slice(0, 12)])]
}
const LIST = "$ErrorActionPreference='SilentlyContinue';[Console]::OutputEncoding=[Text.UTF8Encoding]::new($false);Get-Process|?{$_.Id -ne 0}|%{\"$($_.Id) $([Math]::Round($_.CPU,2)) $($_.WorkingSet64) $($_.ProcessName)\"}"
export function createRunning(cores: number, platform: string = process.platform, start: Run = run, wait = (ms: number) => new Promise((ok) => setTimeout(ok, ms)), now = Date.now) {
  const look = async () => {
    const at = now()
    const out = await (platform === 'win32'
      ? start(windows('WindowsPowerShell', 'v1.0', 'powershell.exe'), ['-NoProfile', '-NonInteractive', '-Command', LIST])
      // `comm` is a whole path on a Mac without -c.
      : start('/bin/ps', platform === 'darwin' ? ['-Aceo', 'pid=,time=,rss=,comm='] : ['-eo', 'pid=,time=,rss=,comm=']))
    return { at, all: readRunning(out, platform === 'win32') }
  }
  let before: { at: number; all: Map<string, Seen> } | null = null
  let going: Promise<Result<Running[]>> | null = null
  /** What it uses now is the difference of two looks, so the first time takes a moment. */
  const read = async (): Promise<Result<Running[]>> => {
    try {
      if (!before || now() - before.at > 30e3) { before = await look(); await wait(1200) }
      const after = await look()
      const list = busiest(before.all, after.all, Math.max(0.5, (after.at - before.at) / 1000), cores)
      before = after
      return list.length ? { ok: true, data: list } : { ok: false, error: 'This computer did not say what is running.' }
    } catch { return { ok: false, error: 'This computer did not say what is running.' } }
  }
  return () => (going ??= read().finally(() => { going = null }))
}
