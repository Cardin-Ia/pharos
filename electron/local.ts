import { execFile } from 'node:child_process'
import { existsSync } from 'node:fs'
import { readdir, readFile, stat, statfs } from 'node:fs/promises'
import { join } from 'node:path'
import type { BlueThing, Drive, Gpu, LocalServer, Result } from '../src/platform/types'

export type Run = (file: string, args: string[]) => Promise<string>
const run: Run = (file, args) => new Promise((ok, no) => { execFile(file, args, { timeout: 25_000, windowsHide: true, maxBuffer: 8e6, env: { ...process.env, LC_ALL: 'C' } }, (e, out) => (e ? no(e) : ok(out))) })
const system32 = (...rest: string[]) => join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', ...rest)
const HEAD = "$ErrorActionPreference='SilentlyContinue';[Console]::OutputEncoding=[Text.UTF8Encoding]::new($false);"
const num = (v: unknown) => { const n = typeof v === 'string' && v.trim() ? Number(v) : typeof v === 'number' ? v : NaN; return Number.isFinite(n) ? n : null }

/** Tab separated: name, label, size, free. */
export const readDrives = (out: string): Drive[] => out.split(/\r?\n/).flatMap((l) => {
  const [id, name, total, free] = l.split('\t')
  const [t, f] = [num(total), num(free)]
  return id && t && f !== null ? [{ id, name: name?.trim().slice(0, 60) || id, total: t, used: Math.max(0, t - f) }] : []
})
/** From nvidia-smi: name, percent, MB used, MB in all, degrees. What it does not know stays out. */
export const readNvidia = (out: string): Gpu[] => out.split(/\r?\n/).flatMap((l) => {
  const [name, busy, used, total, heat] = l.split(',').map((x) => x.trim())
  const [b, u, t, h] = [busy, used, total, heat].map(num)
  return name && (b !== null || u !== null) ? [{ name: name.slice(0, 60), busy: b === null ? null : b! / 100, ...(u && t && { memUsed: u * 1048576, memTotal: t * 1048576 }), ...(h && { heat: h }) }] : []
})
/** From ioreg on a Mac. */
export const readMacGpu = (out: string): Gpu[] => out.split(/^\+-o /m).slice(1).flatMap((part) => {
  const busy = num(/"Device Utilization %"\s*=\s*(\d+)/.exec(part)?.[1])
  return busy === null ? [] : [{ name: /"model"\s*=\s*"([^"]{1,60})"/.exec(part)?.[1] ?? 'Graphics', busy: Math.min(100, busy) / 100 }]
})
/** From lsof -F: p is the process, c its name, n where it listens. */
export function readLsof(out: string): LocalServer[] {
  let app = ''
  return out.split('\n').flatMap((l) => {
    if (l[0] === 'p') app = ''
    if (l[0] === 'c') app = l.slice(1, 61)
    const m = l[0] === 'n' ? /^n(.*):(\d+)$/.exec(l) : null
    return m ? [{ port: +m[2]!, app, open: /^(\*|0\.0\.0\.0|\[::\])$/.test(m[1]!) }] : []
  })
}
/** From /proc/net/tcp: state 0A listens. Which program it is would need more rights. */
export const readProc = (out: string): LocalServer[] => [...out.matchAll(/^\s*\d+:\s+([0-9A-F]+):([0-9A-F]{4})\s+\S+\s+0A\s/gm)].map((m) => ({ port: parseInt(m[2]!, 16), app: '', open: /^0+$/.test(m[1]!) }))
/** One line for each port, without those of the system and the short-lived ones. */
export const tidyServers = (all: LocalServer[]): LocalServer[] => {
  const by = new Map<number, LocalServer>()
  for (const s of all) if (s.port >= 1024 && s.port < 49152) by.set(s.port, { port: s.port, app: by.get(s.port)?.app || s.app, open: !!by.get(s.port)?.open || s.open })
  return [...by.values()].sort((a, b) => a.port - b.port).slice(0, 80)
}
const level = (v: unknown) => { const n = num(typeof v === 'string' ? v.replace('%', '') : v); return n !== null && n >= 0 && n <= 100 ? n / 100 : null }
/** From system_profiler on a Mac. Earphones have one battery each side. */
export function readMacBlue(out: string): BlueThing[] {
  const rows = (JSON.parse(out)?.SPBluetoothDataType ?? []).flatMap((x: any) => x?.device_connected ?? []) as Record<string, any>[]
  return rows.flatMap((r) => Object.entries(r)).flatMap(([name, d]) => {
    const each = [['', d?.device_batteryLevelMain ?? d?.device_batteryLevel], ['left', d?.device_batteryLevelLeft], ['right', d?.device_batteryLevelRight], ['case', d?.device_batteryLevelCase]] as const
    const parts = each.flatMap(([part, v]) => { const l = level(v); return l === null ? [] : [{ part, level: l }] })
    return parts.length ? [{ name: name.slice(0, 60), parts }] : []
  })
}

/** What the desktop widgets look up. Everything here only reads, and says so when a computer gives no answer. */
export function createLocal({ platform = process.platform as string, start = run, now = Date.now }: { platform?: string; start?: Run; now?: () => number } = {}) {
  const ps = (script: string) => start(system32('WindowsPowerShell', 'v1.0', 'powershell.exe'), ['-NoProfile', '-NonInteractive', '-Command', HEAD + script])
  /** An answer is good for a while, and two widgets asking at once ask once. */
  function kept<T>(ms: number, look: () => Promise<T[]>, none: string) {
    let got: { at: number; r: Result<T[]> } | null = null
    let going: Promise<Result<T[]>> | null = null
    return () => {
      if (got && now() - got.at < ms) return Promise.resolve(got.r)
      return (going ??= look().then((data): Result<T[]> => ({ ok: true, data })).catch((): Result<T[]> => ({ ok: false, error: none })).then((r) => { got = { at: now(), r }; going = null; return r }))
    }
  }

  async function drives(): Promise<Drive[]> {
    if (platform === 'win32') return readDrives(await ps("[IO.DriveInfo]::GetDrives()|?{$_.IsReady -and ($_.DriveType -eq 'Fixed' -or $_.DriveType -eq 'Removable')}|%{\"$($_.Name.TrimEnd('\\'))`t$($_.VolumeLabel)`t$($_.TotalSize)`t$($_.AvailableFreeSpace)\"}"))
    const places = platform === 'darwin'
      ? [['/', 'Macintosh HD'], ...(await readdir('/Volumes').catch(() => [])).map((n) => [join('/Volumes', n), n])]
      : (await readFile('/proc/mounts', 'utf8')).split('\n').map((l) => l.split(' ')).filter((c) => c[0]?.startsWith('/dev/') && !/^\/dev\/loop/.test(c[0]) && !/^\/(boot|snap|etc|usr)/.test(c[1] ?? '')).map((c) => { const at = c[1]!.replace(/\\040/g, ' '); return [at, at === '/' ? 'System' : at.split('/').pop()!] })
    const seen = new Set<number>()
    const out: Drive[] = []
    for (const [at, name] of places) {
      try {
        const [d, f] = await Promise.all([stat(at!), statfs(at!)])
        if (seen.has(d.dev) || !f.blocks) continue
        seen.add(d.dev)
        out.push({ id: at!, name: name!, total: f.blocks * f.bsize, used: (f.blocks - f.bavail) * f.bsize })
      } catch { /* Taken out meanwhile. */ }
    }
    return out
  }

  async function gpu(): Promise<Gpu[]> {
    if (platform === 'darwin') return readMacGpu(await start('/usr/sbin/ioreg', ['-r', '-d', '1', '-w', '0', '-c', 'IOAccelerator']))
    const smi = platform === 'win32' ? system32('nvidia-smi.exe') : '/usr/bin/nvidia-smi'
    if (existsSync(smi)) { const got = readNvidia(await start(smi, ['--query-gpu=name,utilization.gpu,memory.used,memory.total,temperature.gpu', '--format=csv,noheader,nounits']).catch(() => '')); if (got.length) return got }
    // The names of these classes are the same in every language of Windows, unlike the counters themselves.
    if (platform === 'win32') {
      const [name, busy] = (await ps("$n=(Get-CimInstance Win32_VideoController|?{$_.Name -notmatch 'Basic|Remote|Virtual'}|select -First 1).Name;$e=Get-CimInstance Win32_PerfFormattedData_GPUPerformanceCounters_GPUEngine;if($e){\"$n`t$(($e|?{$_.Name -like '*engtype_3D*'}|Measure-Object UtilizationPercentage -Sum).Sum)\"}")).trim().split('\t')
      const b = num(busy)
      return b === null ? [] : [{ name: name || 'Graphics', busy: Math.min(1, b / 100) }]
    }
    for (const c of await readdir('/sys/class/drm').catch(() => [])) {
      if (!/^card\d+$/.test(c)) continue
      const b = num(await readFile(`/sys/class/drm/${c}/device/gpu_busy_percent`, 'utf8').catch(() => ''))
      if (b !== null) return [{ name: 'Graphics', busy: b / 100 }]
    }
    return []
  }

  async function servers(): Promise<LocalServer[]> {
    if (platform === 'win32') return tidyServers((await ps("$p=@{};Get-Process|%{$p[[int]$_.Id]=$_.ProcessName};Get-NetTCPConnection -State Listen|%{\"$($_.LocalPort)`t$($p[[int]$_.OwningProcess])`t$($_.LocalAddress)\"}")).split(/\r?\n/).flatMap((l) => { const [port, app, at] = l.split('\t'); const n = num(port); return n ? [{ port: n, app: (app ?? '').slice(0, 60), open: at === '0.0.0.0' || at === '::' }] : [] }))
    // It ends with an error when there is nothing to list.
    if (platform === 'darwin') return tidyServers(readLsof(await start('/usr/sbin/lsof', ['-nP', '-iTCP', '-sTCP:LISTEN', '-F', 'pcn']).catch(() => '')))
    return tidyServers((await Promise.all(['tcp', 'tcp6'].map((f) => readFile(`/proc/net/${f}`, 'utf8').catch(() => '')))).flatMap(readProc))
  }

  async function blue(): Promise<BlueThing[]> {
    if (platform === 'darwin') return readMacBlue(await start('/usr/sbin/system_profiler', ['SPBluetoothDataType', '-json']))
    // Windows keeps the last level of a thing that is gone, so only those that are connected count.
    if (platform === 'win32') {
      const out = await ps("Get-PnpDevice -PresentOnly|?{$_.InstanceId -like 'BTH*'}|%{$b=($_|Get-PnpDeviceProperty -KeyName '{104EA319-6EE2-4701-BD47-8DDBF425BBE5} 2').Data;$c=($_|Get-PnpDeviceProperty -KeyName '{83DA6326-97A6-4088-9453-A1923F573B29} 15').Data;if($b -ne $null -and $c -ne $false){\"$($_.FriendlyName)`t$b\"}}")
      const by = new Map(out.split(/\r?\n/).flatMap((l) => { const [name, v] = l.split('\t'); const b = level(v); return name && b !== null ? [[name.replace(/ (Hands-Free.*|Avrcp.*)$/i, '').slice(0, 60), b] as const] : [] }))
      return [...by].map(([name, l]) => ({ name, parts: [{ part: '', level: l }] }))
    }
    const all = await Promise.all((await readdir('/sys/class/power_supply').catch(() => [])).map(async (n): Promise<BlueThing[]> => {
      const read = (f: string) => readFile(`/sys/class/power_supply/${n}/${f}`, 'utf8').then((t) => t.trim()).catch(() => '')
      if ((await read('scope')) !== 'Device') return []
      const l = level(await read('capacity'))
      return l === null ? [] : [{ name: (await read('model_name')) || n, parts: [{ part: '', level: l }] }]
    }))
    return all.flat()
  }

  return {
    drives: kept(30e3, drives, 'This computer did not say what drives it has.'),
    gpu: kept(2500, gpu, 'This computer did not say what its graphics are doing.'),
    servers: kept(4000, servers, 'This computer did not say what is listening.'),
    blue: kept(120e3, blue, 'This computer did not say which batteries it knows.'),
  }
}
