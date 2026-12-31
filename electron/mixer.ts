import { execFile } from 'node:child_process'
import { join } from 'node:path'
import { promisify } from 'node:util'
import type { AppSound, Result } from '../src/platform/types'

// A single, short-lived query per press. Session identifiers and paths stay inside Windows.
// The process start time guards against a recycled PID between reading and setting.
const program = `$ErrorActionPreference='Stop'
[Console]::OutputEncoding=[Text.UTF8Encoding]::new($false)
Add-Type -TypeDefinition @'
using System;
using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Collections.Generic;
[ComImport, Guid("BCDE0395-E52F-467C-8E3D-C4579291692E")] class Devices {}
[Guid("A95664D2-9614-4F35-A746-DE8DB63617E6"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface DevicesApi { void Skip(); void GetDefault(int flow, int role, out Device device); }
[Guid("D666063F-1587-4E43-81F1-B948E807363F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface Device { void Activate(ref Guid id, int ctx, IntPtr p, [MarshalAs(UnmanagedType.IUnknown)] out object o); }
[Guid("77AA99A0-1BD6-484F-8BC7-2C654C9A9B6F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface Manager { void A(); void B(); void Sessions(out SessionsApi sessions); }
[Guid("E2F5BB11-0570-40CA-ACDD-3AA01277DEE8"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface SessionsApi { void Count(out int n); void Get(int i, [MarshalAs(UnmanagedType.IUnknown)] out object session); }
[Guid("BFB7FF88-7239-4FC9-8FA2-07C950BE9C6D"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface Session {
  void State(out int state); void B(); void C(); void D(); void E(); void F(); void G(); void H(); void I();
  void J(); void K(); void ProcessId(out uint pid);
}
[Guid("87CE5498-68D6-44E5-9215-6DA47EF883D8"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface Level { void Set(float level, IntPtr context); void Read(out float level); }
public class AppLevel {
  public string id; public string name; public int level;
  public static AppLevel[] Query(string target, int percent) {
    Device dev; object raw; int count; SessionsApi sessions;
    ((DevicesApi)new Devices()).GetDefault(0, 1, out dev);
    Guid iid = typeof(Manager).GUID;
    dev.Activate(ref iid, 23, IntPtr.Zero, out raw);
    ((Manager)raw).Sessions(out sessions);
    sessions.Count(out count);
    var rows = new Dictionary<string, AppLevel>();
    for (int i=0; i<count; i++) {
      try {
        object control; sessions.Get(i, out control);
        int state; ((Session)control).State(out state);
        if (state!=1) continue;
        uint pid; ((Session)control).ProcessId(out pid);
        if (pid==0) continue;
        using (var app = Process.GetProcessById((int)pid)) {
          string key = pid.ToString()+"-"+app.StartTime.ToUniversalTime().Ticks.ToString();
          Level sound = (Level)control;
          if (key==target) sound.Set(percent/100f, IntPtr.Zero);
          float level; sound.Read(out level);
          rows[key] = new AppLevel { id=key, name=app.ProcessName, level=(int)Math.Round(level*100) };
        }
      } catch (Exception) { continue; }
    }
    return new List<AppLevel>(rows.Values).ToArray();
  }
}
'@
`
const key = (v: unknown): v is string => typeof v === 'string' && /^[1-9]\d{0,9}-\d{1,19}$/.test(v)
const level = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= 100
const players = ['Music', 'Spotify']
/** The same two scriptable players as Now playing, addressed separately.
 * The only arguments are an allowed player name and a whole percentage. */
export const MAC_MIXER = `function run([target, level]) {
  const rows = []
  let refused = false
  for (const name of ['Music', 'Spotify']) {
    let player
    try {
      player = Application(name)
      if (!player.running()) continue
    } catch (e) { continue }
    try {
      if (player.playerState() !== 'playing') continue
      if (target === name) player.soundVolume = Number(level)
      rows.push({ id: name, name, level: player.soundVolume() })
    } catch (e) { refused = true }
  }
  return JSON.stringify({ rows, refused })
}`

export function mixerInput(v: unknown, mac = false) {
  if (v === undefined) return { id: '', level: 0 }
  if (!v || typeof v !== 'object' || !('id' in v) || !('level' in v) || typeof v.id !== 'string' || !(mac ? players.includes(v.id) : key(v.id)) || !level(v.level)) return null
  return { id: v.id, level: v.level }
}

let pending = false
export async function appSounds(change: unknown): Promise<Result<AppSound[]>> {
  const mac = process.platform === 'darwin'
  const cmd = mixerInput(change, mac)
  if (!cmd || pending || (!mac && process.platform !== 'win32')) return { ok: false, error: 'The mixer is unavailable.' }
  pending = true
  try {
    if (mac) {
      const { stdout } = await promisify(execFile)('/usr/bin/osascript', ['-l', 'JavaScript', '-e', MAC_MIXER, cmd.id, String(cmd.level)], { timeout: 12000 })
      const { rows, refused } = JSON.parse(stdout)
      const data: AppSound[] = rows.filter((s: AppSound) => players.includes(s?.id) && s.id === s.name && level(s.level))
      if (refused && (!data.length || (cmd.id && !data.some(s => s.id === cmd.id)))) return { ok: false, error: 'Check Automation access for Pharos in Mac Privacy & Security settings.' }
      if (cmd.id && !data.some(s => s.id === cmd.id && s.level === cmd.level)) return { ok: false, error: 'The player stopped or its level changed. Refresh and try again.' }
      return { ok: true, data }
    }
    const exe = join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe')
    const script = program + `ConvertTo-Json -Compress -InputObject @([AppLevel]::Query('${cmd.id}',${cmd.level}))`
    const { stdout } = await promisify(execFile)(exe, ['-NoProfile', '-NonInteractive', '-Command', script], { windowsHide: true, timeout: 12000, maxBuffer: 128 * 1024 })
    const all = JSON.parse(stdout)
    if (!Array.isArray(all)) throw new Error()
    const data: AppSound[] = all.filter((s) => key(s?.id) && level(s.level) && typeof s.name === 'string').slice(0, 100)
    if (cmd.id && !data.some((s) => s.id === cmd.id && s.level === cmd.level)) return { ok: false, error: 'That app changed or stopped playing. Refresh to check its level.' }
    return { ok: true, data }
  } catch { return { ok: false, error: mac ? 'The Mac players did not answer.' : 'Windows could not read the playing apps.' } }
  finally { pending = false }
}
