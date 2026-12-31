import { execFile } from 'node:child_process'
import { join } from 'node:path'
import { promisify } from 'node:util'
import type { Result } from '../src/platform/types'

interface Position { id: string; x: number; y: number; width: number; height: number }
interface Capture { positions: Position[]; screens: string }

// Keep coordinates in native units. Never restore across a display change.
// Only normal, visible main windows of the same process lifetime qualify.
const windows = `
$ErrorActionPreference = 'Stop'
Add-Type @'
using System;
using System.Runtime.InteropServices;
public class Placement {
  [StructLayout(LayoutKind.Sequential)] public struct Rect { public int left, top, right, bottom; }
  [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll")] public static extern bool IsIconic(IntPtr h);
  [DllImport("user32.dll")] public static extern bool IsZoomed(IntPtr h);
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out Rect r);
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
  [DllImport("user32.dll")] public static extern bool SetWindowPos(IntPtr h, IntPtr after, int x, int y, int width, int height, uint flags);
}
'@
$target = ConvertFrom-Json -InputObject ([Console]::In.ReadToEnd())
$rows = @(foreach ($p in Get-Process) {
  try {
    if ($p.Id -eq $PID -or $p.Id -eq OWNER) { continue }
    $h = $p.MainWindowHandle
    if ($h -eq [IntPtr]::Zero -or ![Placement]::IsWindowVisible($h) -or [Placement]::IsIconic($h) -or [Placement]::IsZoomed($h)) { continue }
    $key = "$($p.Id)-$($p.StartTime.Ticks)-$($h.ToInt64())"
    $r = New-Object 'Placement+Rect'
    if (![Placement]::GetWindowRect($h,[ref]$r)) { continue }
    $dest = $target | Where-Object { $_.id -eq $key } | Select-Object -First 1
    if ($target.Count -gt 0) {
      if (!$dest) { continue }
      [uint32]$ownerId = 0
      [void][Placement]::GetWindowThreadProcessId($h,[ref]$ownerId)
      if ($ownerId -ne $p.Id -or $p.HasExited) { continue }
      if (![Placement]::SetWindowPos($h,[IntPtr]::Zero,$dest.x,$dest.y,$dest.width,$dest.height,20)) { continue }
      if (![Placement]::GetWindowRect($h,[ref]$r)) { continue }
    }
    @{id=$key; x=$r.left; y=$r.top; width=($r.right-$r.left); height=($r.bottom-$r.top)}
  } catch { continue }
})
ConvertTo-Json -Compress -InputObject $rows
`

// No titles, file names or commands. Target only a running app with one
// standard window. Skip ambiguous, minimized and full screen windows.
const mac = `ObjC.import('AppKit')
function run([json, owner]) {
  const targets = JSON.parse(json), rows = []
  const events = Application('System Events')
  const apps = $.NSWorkspace.sharedWorkspace.runningApplications
  for (let i = 0; i < apps.count; i++) {
    try {
      const app = apps.objectAtIndex(i), pid = app.processIdentifier
      if (pid === Number(owner) || app.activationPolicy !== 0 || app.isHidden) continue
      const id = pid + '-' + Math.floor(app.launchDate.timeIntervalSince1970 * 1000)
      const dest = targets.find(t => t.id === id)
      if (targets.length && !dest) continue
      const proc = events.applicationProcesses.whose({unixId: pid})()[0]
      const wins = proc.windows()
      if (wins.length !== 1 || app.isTerminated) continue
      const w = wins[0]
      if (w.subrole() !== 'AXStandardWindow' || w.attributes.byName('AXMinimized').value() || w.attributes.byName('AXFullScreen').value()) continue
      if (dest) {
        w.position = [dest.x, dest.y]
        w.size = [dest.width, dest.height]
      }
      const point = w.position(), size = w.size()
      rows.push({id, x:point[0], y:point[1], width:size[0], height:size[1]})
    } catch (e) {}
  }
  return JSON.stringify(rows)
}`

async function native(positions: Position[], signal: AbortSignal): Promise<unknown> {
  const options = { timeout: 15000, windowsHide: true, signal }
  const json = JSON.stringify(positions)
  if (process.platform === 'darwin') {
    const args = ['-l', 'JavaScript', '-e', mac, json, String(process.pid)]
    return JSON.parse((await promisify(execFile)('/usr/bin/osascript', args, options)).stdout)
  }
  if (process.platform !== 'win32') throw new Error()
  const exe = join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe')
  const args = ['-NoProfile', '-NonInteractive', '-Command', windows.replace('OWNER', String(process.pid))]
  const task = promisify(execFile)(exe, args, options)
  task.child.stdin?.on('error', () => {}).end(json)
  return JSON.parse((await task).stdout)
}

export function positionsOf(input: unknown): Position[] {
  if (!Array.isArray(input)) return []
  const result: Position[] = []
  for (const item of input) {
    if (!item || typeof item.id !== 'string' || !/^\d{1,10}-\d{1,20}(-\d{1,20})?$/.test(item.id)) continue
    const { id, x, y, width, height } = item
    if (![x, y, width, height].every(Number.isSafeInteger) || Math.abs(x) > 100000 || Math.abs(y) > 100000 ||
      width < 120 || height < 80 || width > 20000 || height > 20000 || result.some(t => t.id === id)) continue
    result.push({ id, x, y, width, height })
    if (result.length === 32) break
  }
  return result
}

export function appWindows(allowed: () => boolean, screens: () => string, confirm: (count: number) => Promise<boolean>, run = native) {
  let saved: Capture | undefined
  let active: AbortController | undefined
  function clear() { saved = undefined; active?.abort() }
  async function use(action: unknown): Promise<Result<number>> {
    const unavailable = { ok: false, error: 'Turn on Window info under Desktop settings first.' } as const
    if (!allowed()) return unavailable
    if (active || (action !== 'save' && action !== 'restore' && action !== 'count')) return { ok: false, error: 'Window positions are unavailable.' }
    if (action === 'count') return { ok: true, data: saved?.positions.length ?? 0 }
    const { signal } = active = new AbortController()
    try {
      const current = screens()
      const group = saved
      if (action === 'restore') {
        if (!group || group.screens !== current) return { ok: false, error: 'Save the positions on these screens first.' }
        if (!await confirm(group.positions.length)) return { ok: true, data: -1 }
        if (signal.aborted || !allowed()) return unavailable
        if (screens() !== current) return { ok: false, error: 'Your screens changed. Save the positions again.' }
      }
      const positions = positionsOf(await run(action === 'restore' ? group!.positions : [], signal))
      if (signal.aborted || !allowed()) return unavailable
      if (action === 'restore') {
        const matched = positions.filter(p => group!.positions.some(t => t.id === p.id && t.x === p.x && t.y === p.y && t.width === p.width && t.height === p.height))
        return { ok: true, data: matched.length }
      }
      if (!positions.length) return { ok: false, error: 'No suitable windows found. On Mac, check Accessibility and Automation in Privacy & Security.' }
      saved = { positions, screens: current }
      return { ok: true, data: positions.length }
    } catch { return { ok: false, error: 'Could not reach the other windows.' } }
    finally { active = undefined }
  }
  return { clear, use }
}
