import { execFile, spawn, type ChildProcessWithoutNullStreams } from 'node:child_process'
import { join } from 'node:path'
import type { Result, Volume } from '../src/platform/types'

/**
 * The volume helper also handles window checks when allowed.
 * Only the name of the app is used, never the title of a window.
 */
const PS = `$ErrorActionPreference='Stop'
[Console]::OutputEncoding=[Text.UTF8Encoding]::new($false)
Add-Type -TypeDefinition @'
using System; using System.Diagnostics; using System.Runtime.InteropServices;
[Guid("5CDF2C82-841E-4546-9722-0CF74078229A"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IVol { int a(); int b(); int c(); int d(); int SetScalar(float v, IntPtr x); int e(); int GetScalar(out float v); int f(); int g(); int h(); int i(); int SetMute([MarshalAs(UnmanagedType.Bool)] bool m, IntPtr x); int GetMute([MarshalAs(UnmanagedType.Bool)] out bool m); }
[Guid("D666063F-1587-4E43-81F1-B948E807363F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IDev { int Activate(ref Guid id, int ctx, IntPtr p, [MarshalAs(UnmanagedType.IUnknown)] out object o); }
[Guid("A95664D2-9614-4F35-A746-DE8DB63617E6"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IEnum { int a(); int GetDefault(int flow, int role, out IDev d); }
[ComImport, Guid("BCDE0395-E52F-467C-8E3D-C4579291692E")] class Enumerator { }
public static class Sys {
  static IVol Vol() { IDev d; object o; var id = typeof(IVol).GUID; Marshal.ThrowExceptionForHR(((IEnum)new Enumerator()).GetDefault(0, 1, out d)); Marshal.ThrowExceptionForHR(d.Activate(ref id, 23, IntPtr.Zero, out o)); return (IVol)o; }
  public static string Read() { float v; bool m; var s = Vol(); Marshal.ThrowExceptionForHR(s.GetScalar(out v)); Marshal.ThrowExceptionForHR(s.GetMute(out m)); return Math.Round(v * 100) + " " + (m ? 1 : 0); }
  public static void Set(int v) { Marshal.ThrowExceptionForHR(Vol().SetScalar(v / 100f, IntPtr.Zero)); }
  public static void Mute(bool m) { Marshal.ThrowExceptionForHR(Vol().SetMute(m, IntPtr.Zero)); }
  [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
  [StructLayout(LayoutKind.Sequential)] struct Rect { public int l, t, r, b; }
  [StructLayout(LayoutKind.Sequential)] struct Mon { public int size; public Rect all, work; public int flags; }
  [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr h, out Rect r);
  [DllImport("user32.dll")] static extern IntPtr MonitorFromWindow(IntPtr h, int how);
  [DllImport("user32.dll")] static extern bool GetMonitorInfo(IntPtr m, ref Mon i);
  [DllImport("user32.dll")] static extern int GetWindowLong(IntPtr h, int i);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetClassName(IntPtr h, System.Text.StringBuilder s, int n);
  public static string Full() {
    var h = GetForegroundWindow(); Rect r; var m = new Mon(); m.size = Marshal.SizeOf(typeof(Mon));
    if (h == IntPtr.Zero || !GetWindowRect(h, out r) || !GetMonitorInfo(MonitorFromWindow(h, 2), ref m)) return "0";
    var c = new System.Text.StringBuilder(64); GetClassName(h, c, 64); var n = c.ToString();
    if (n == "Progman" || n == "WorkerW" || (GetWindowLong(h, -16) & 0xC00000) == 0xC00000) return "0";
    return r.l <= m.all.l && r.t <= m.all.t && r.r >= m.all.r && r.b >= m.all.b ? "1" : "0";
  }
  [DllImport("dwmapi.dll")] static extern int DwmGetWindowAttribute(IntPtr h, int attribute, out Rect rect, int size);
  [DllImport("user32.dll")] static extern bool SetWindowPos(IntPtr h, IntPtr after, int x, int y, int w, int height, uint flags);
  public static string Ledge(uint owner, long overlay) {
    var h = GetForegroundWindow(); uint pid; Rect r;
    GetWindowThreadProcessId(h, out pid);
    if (pid == 0 || pid == owner || (GetWindowLong(h, -16) & 0xC00000) != 0xC00000) return "none";
    if (DwmGetWindowAttribute(h, 9, out r, Marshal.SizeOf(typeof(Rect))) != 0) return "none";
    if (overlay != 0) {
      var w = new IntPtr(overlay); uint who; GetWindowThreadProcessId(w, out who);
      // HWND_BOTTOM with no move, size or activation. Only our own window.
      if (who != owner || !SetWindowPos(w, new IntPtr(1), 0, 0, 0, 0, 19)) return "none";
    }
    return r.l + "," + r.t + "," + (r.r-r.l) + "," + (r.b-r.t);
  }
  public static string Front() { uint pid; GetWindowThreadProcessId(GetForegroundWindow(), out pid); return pid == 0 ? "" : Process.GetProcessById((int)pid).ProcessName; }
}
'@
while($null -ne ($c=[Console]::In.ReadLine())){try{$p=$c.Split(' ')
switch($p[0]){'ledge'{[Console]::Out.WriteLine([Sys]::Ledge([uint32]$p[1],[long]$p[2]));continue}'read'{}'set'{[Sys]::Set([int]$p[1])}'mute'{[Sys]::Mute($p[1] -eq '1')}'front'{[Console]::Out.WriteLine([Sys]::Front());continue}'full'{[Console]::Out.WriteLine([Sys]::Full());continue}'apps'{[Console]::Out.WriteLine(((Get-Process).ProcessName|Sort-Object -Unique) -join "\`t");continue}}
if($p[0] -notin 'front','full','apps','ledge'){[Console]::Out.WriteLine([Sys]::Read())}
}catch{[Console]::Out.WriteLine('error')}}`

const NONE = 'This sound output does not let its volume be read.'
/** "40 0" from Windows. */
export function readWindows(line: string): Result<Volume> {
  const m = /^(\d{1,3}) ([01])$/.exec(line)
  return m ? { ok: true, data: { value: Math.min(100, +m[1]!) / 100, muted: m[2] === '1' } } : { ok: false, error: NONE }
}
/** "output volume:40, input volume:75, alert volume:100, output muted:false" from a Mac. Some outputs, like a TV, say "missing value". */
export function readMac(text: string): Result<Volume> {
  const v = /output volume:(\d+)/.exec(text)
  return v ? { ok: true, data: { value: Math.min(100, +v[1]!) / 100, muted: /output muted:true/.test(text) } } : { ok: false, error: NONE }
}
export const macName = (text: string) => /="([^"\n]{1,80})"\s*$/.exec(text)?.[1] ?? null

interface Options {
  platform: NodeJS.Platform
  start?: () => ChildProcessWithoutNullStreams
  run?: (file: string, args: string[]) => Promise<string>
  /** Hears the name of the app in front each time it changes. */
  front?(app: string): void
  current?(app: string): void
  /** Hears the name of an app that was running and no longer is. */
  closed?(app: string): void
  /** Hears when something starts or stops filling the screen. Only Windows is asked: a Mac keeps such a window on a space of its own. */
  full?(on: boolean): void
  patience?: number; rest?: number; every?: number
}
/** Windows keeps one quiet helper alive while it is needed, since starting one each time is slow. */
/** Lines like `12) "Safari" ASN:0x0-0x1f01f:` from a Mac. */
export const macApps = (text: string) => [...text.matchAll(/^\s*\d+\) "([^"\n]{1,80})" ASN/gm)].map((m) => m[1]!)

export function createSystem({ platform, front, current, closed, full, patience = 10_000, rest = 30_000, every = 2000, ...o }: Options) {
  const start = o.start ?? (() => spawn(join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe'), ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', Buffer.from(PS, 'utf16le').toString('base64')], { windowsHide: true }))
  let windowReads = new AbortController()
  const run = o.run ?? ((file: string, args: string[]) => new Promise<string>((yes, no) => { execFile(file, args, { timeout: patience, signal: file.endsWith('/lsappinfo') ? windowReads.signal : undefined }, (e, out) => (e ? no(e) : yes(out.trim()))) }))
  let helper: ChildProcessWithoutNullStreams | null = null
  let waiting: ((line: string) => void)[] = []
  let text = ''
  let bed: ReturnType<typeof setTimeout> | undefined
  let watch: ReturnType<typeof setInterval> | undefined
  let last = ''
  let generation = 0

  function sleep() {
    clearTimeout(bed)
    const h = helper
    helper = null; text = ''
    for (const w of waiting.splice(0)) w('error')
    h?.kill()
  }
  function ask(line: string) {
    if (!helper) {
      const h = start()
      helper = h
      const gone = () => { if (helper === h) sleep() }
      h.on('error', gone); h.on('exit', gone); h.stdin.on('error', gone)
      h.stderr.resume()
      h.stdout.setEncoding('utf8')
      h.stdout.on('data', (d: string) => {
        if (helper !== h) return
        text += d
        for (let i; (i = text.indexOf('\n')) >= 0;) { waiting.shift()?.(text.slice(0, i).trim()); text = text.slice(i + 1) }
      })
    }
    clearTimeout(bed)
    bed = setTimeout(sleep, rest)
    return new Promise<string>((yes) => {
      const slow = setTimeout(sleep, patience)
      waiting.push((l) => { clearTimeout(slow); yes(l) })
      helper!.stdin.write(`${line}\n`)
    })
  }
  const mac = (script: string) => run('/usr/bin/osascript', ['-e', script])
  async function volume(cmd?: { value: number } | { muted: boolean }): Promise<Result<Volume>> {
    // Only a whole number or a yes or no ever reaches a script.
    const set = cmd && 'value' in cmd ? Math.round(Math.min(1, Math.max(0, Number(cmd.value) || 0)) * 100) : null
    const mute = cmd && 'muted' in cmd ? cmd.muted === true : null
    try {
      if (platform === 'win32') return readWindows(await ask(set !== null ? `set ${set}` : mute !== null ? `mute ${+mute}` : 'read'))
      if (platform !== 'darwin') return { ok: false, error: 'The volume can be changed on Windows and Mac.' }
      if (set !== null) await mac(`set volume output volume ${set}`)
      if (mute !== null) await mac(`set volume output muted ${mute}`)
      return readMac(await mac('get volume settings'))
    } catch { return { ok: false, error: NONE } }
  }
  async function app(): Promise<string | null> {
    try {
      if (platform === 'win32') { const n = await ask('front'); return n && n !== 'error' ? n.slice(0, 80) : null }
      if (platform === 'darwin') {
        const turn = generation
        const id = await run('/usr/bin/lsappinfo', ['front'])
        if (turn === generation) return macName(await run('/usr/bin/lsappinfo', ['info', '-only', 'name', id]))
      }
    } catch { /* Not known right now. */ }
    return null
  }
  async function apps(): Promise<string[] | null> {
    try {
      const all = platform === 'win32' ? (await ask('apps')).split('\t') : macApps(await run('/usr/bin/lsappinfo', ['list']))
      return all.length > 1 ? all : null
    } catch { return null }
  }
  /** Only apps that were in front count. The rest are parts of the system nobody opened. */
  let met = new Set<string>()
  let ends: ReturnType<typeof setInterval> | undefined
  async function leaving() {
    if (!met.size) return
    const timer = ends
    const all = await apps()
    if (!all || !ends || timer !== ends) return
    const here = new Set(all.map((n) => n.toLowerCase()))
    for (const n of [...met]) if (!here.has(n.toLowerCase())) { met.delete(n); if (last === n) last = ''; closed?.(n) }
  }
  let filled = false
  let screens: ReturnType<typeof setInterval> | undefined
  const fills = async () => { const timer = screens; const now = (await ask('full').catch(() => '0')) === '1'; if (screens && screens === timer && now !== filled) { filled = now; full?.(now) } }
  let focused = ''
  let looking = false
  async function look() {
    if (looking) return
    looking = true
    const turn = generation
    const now = await app()
    if (turn !== generation) return
    looking = false
    // A game rule ends even on a return to Pharos. Keep the deck's last app separately.
    const name = now && !/^(pharos|electron)$/i.test(now) ? now : ''
    if (watch && focused !== name) { focused = name; current?.(name) }
    // Pharos itself does not count, or opening it to look at the deck would change the page.
    if (!watch || !now || now === last || /^(pharos|electron)$/i.test(now)) return
    last = now
    met.add(now)
    front?.(now)
  }
  return {
    volume,
    /** Looks at the app in front every two seconds, for as long as somebody needs it. */
    watch(on: boolean, ending = false) {
      if (platform !== 'win32' && platform !== 'darwin') return
      if (!on || !ending) { clearInterval(ends); ends = undefined }
      else ends ??= setInterval(() => void leaving(), every * 2)
      if (!on) { generation++; looking = false; clearInterval(watch); watch = undefined; focused = ''; last = ''; met = new Set(); return }
      watch ??= setInterval(() => void look(), every)
      void look()
    },
    /** The app in front, for as long as it is watched. */
    front: () => last || null,
    current: () => focused,
    async ledge(handle: number) {
      if (platform !== 'win32' || !Number.isSafeInteger(handle)) return null
      const turn = generation
      const line = await ask('ledge ' + process.pid + ' ' + handle)
      if (turn !== generation || !/^-?\d+,-?\d+,\d+,\d+$/.test(line)) return null
      const [x, y, width, height] = line.split(',').map(Number)
      return { x, y, width, height }
    },
    watchFull(on: boolean) {
      if (platform !== 'win32') return
      if (!on) { clearInterval(screens); screens = undefined; if (filled) { filled = false; full?.(false) } return }
      screens ??= setInterval(() => void fills(), every)
    },
    stop() {
      generation++
      windowReads.abort()
      windowReads = new AbortController()
      looking = false; focused = ''; last = ''; met.clear(); filled = false
      clearInterval(watch); clearInterval(ends); clearInterval(screens)
      watch = undefined; ends = undefined; screens = undefined
      sleep()
    },
  }
}
