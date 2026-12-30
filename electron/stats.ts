import { execFile, spawn, type ChildProcessWithoutNullStreams } from 'node:child_process'
import { statfs } from 'node:fs/promises'
import * as os from 'node:os'
import { parse } from 'node:path'
import { createTraffic, memoryUsed } from './system'
import type { NowPlaying, PlayerCommand, Result, Stats } from '../src/platform/types'

/** Processor and memory of Pharos itself, from Electron. */
export interface Self { cpu: number; mem: number }

export function createStats({ self, folder }: { self(): Self; folder: string }) {
  const traffic = createTraffic()
  const each = () => os.cpus().map(({ times: t }) => ({ all: t.user + t.nice + t.sys + t.idle + t.irq, idle: t.idle }))
  const whole = (a: { all: number; idle: number }[]) => a.reduce((x, c) => ({ all: x.all + c.all, idle: x.idle + c.idle }), { all: 0, idle: 0 })
  const busy = (a: { all: number; idle: number }, b: { all: number; idle: number }) => (b.all > a.all ? Math.min(1, Math.max(0, 1 - (b.idle - a.idle) / (b.all - a.all))) : 0)
  let before = each()
  let cpu = 0
  let cores: number[] = []
  return async (): Promise<Result<Stats>> => {
    try {
      const now = each()
      // Two looks in the same instant say nothing, so the last answer stays.
      if (whole(now).all - whole(before).all > 200) { cpu = busy(whole(before), whole(now)); cores = now.map((c, i) => (before[i] ? busy(before[i], c) : 0)); before = now }
      const [disk, net] = await Promise.all([statfs(parse(folder).root), traffic()])
      const memTotal = os.totalmem()
      const memUsed = Math.min(memTotal, await memoryUsed(memTotal - os.freemem()))
      return { ok: true, data: { cpu, cores, net, memUsed, memTotal, diskUsed: (disk.blocks - disk.bfree) * disk.bsize, diskTotal: disk.blocks * disk.bsize, uptime: os.uptime(), self: self() } }
    } catch { return { ok: false, error: 'This computer did not give its figures.' } }
  }
}

type Command = 'read' | PlayerCommand
/** Where to in the track, in milliseconds, or how loud, from 0 to 1. The other commands take nothing. */
const amount = (c: string, v: unknown): number | null | undefined => {
  if (c !== 'seek' && c !== 'volume') return v === undefined || v === null ? undefined : null
  if (typeof v !== 'number' || !Number.isFinite(v) || v < 0 || v > (c === 'seek' ? 864e5 : 1)) return null
  return c === 'seek' ? Math.round(v) : Math.round(v * 100) / 100
}
const COMMANDS: Command[] = ['read', 'toggle', 'next', 'previous', 'seek', 'volume']
const NO_VOLUME = 'This player is not in the volume mixer of Windows right now. It gets there once it makes a sound.'

/** The volume of one app, as in the volume mixer of Windows. The media controls have none. */
export const MIXER = `using System; using System.Diagnostics; using System.Runtime.InteropServices;
[Guid("87CE5498-68D6-44E5-9215-6DA47EF883D8"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface ILoud { int Set(float v, IntPtr x); int Get(out float v); int SetMute([MarshalAs(UnmanagedType.Bool)] bool m, IntPtr x); int GetMute([MarshalAs(UnmanagedType.Bool)] out bool m); }
[Guid("BFB7FF88-7239-4FC9-8FA2-07C950BE9C6D"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IOne { int a(); int b(); int c(); int d(); int e(); int f(); int g(); int h(); int i(); int j(); int k(); int GetProcessId(out uint id); }
[Guid("E2F5BB11-0570-40CA-ACDD-3AA01277DEE8"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IList { int GetCount(out int n); int GetSession(int i, [MarshalAs(UnmanagedType.IUnknown)] out object s); }
[Guid("77AA99A0-1BD6-484F-8BC7-2C654C9A9B6F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IMixer { int a(); int b(); int GetSessionEnumerator(out IList l); }
[Guid("D666063F-1587-4E43-81F1-B948E807363F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IDev { int Activate(ref Guid id, int ctx, IntPtr p, [MarshalAs(UnmanagedType.IUnknown)] out object o); }
[Guid("0BD7A1BE-7A1A-44DB-8397-CC5392387B5E"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IDevs { int GetCount(out uint n); int Item(uint i, out IDev d); }
[Guid("A95664D2-9614-4F35-A746-DE8DB63617E6"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IEnum { int EnumAudioEndpoints(int flow, int mask, out IDevs d); }
[ComImport, Guid("BCDE0395-E52F-467C-8E3D-C4579291692E")] class Enumerator { }
public static class Mixer {
  static bool Same(uint id, string app) { try { string p = Process.GetProcessById((int)id).ProcessName.ToLowerInvariant(); return p == app || app.StartsWith(p + "."); } catch { return false; } }
  /* How loud the app is, after setting it when v is not below 0. -1 when it is not in the mixer. */
  public static double Use(string app, double v) {
    double said = -1; IDevs all; uint n; if (app.Length < 3) return said;
    if (((IEnum)new Enumerator()).EnumAudioEndpoints(0, 1, out all) != 0 || all.GetCount(out n) != 0) return said;
    for (uint i = 0; i < n; i++) try {
      IDev d; object o; IList l; int m; Guid id = typeof(IMixer).GUID;
      if (all.Item(i, out d) != 0 || d.Activate(ref id, 23, IntPtr.Zero, out o) != 0 || ((IMixer)o).GetSessionEnumerator(out l) != 0 || l.GetCount(out m) != 0) continue;
      for (int j = 0; j < m; j++) try {
        object s; uint pid; float now; bool quiet;
        if (l.GetSession(j, out s) != 0 || ((IOne)s).GetProcessId(out pid) < 0 || !Same(pid, app)) continue;
        ILoud loud = (ILoud)s;
        if (v >= 0) { loud.Set((float)Math.Min(1, v), IntPtr.Zero); if (v > 0) loud.SetMute(false, IntPtr.Zero); }
        if (loud.Get(out now) == 0 && loud.GetMute(out quiet) == 0) said = Math.Max(said, quiet ? 0 : Math.Round(now, 2));
      } catch { }
    } catch { }
    return said;
  }
}`

// The scripts are fixed. All that ever reaches them is one of the words above, one number, and on a Mac the name of a player we know.
// The cover is sent the first few times only, because some players hand over the last one for a moment after a track has changed.
export const WINDOWS = `$ErrorActionPreference='Stop'
[Console]::OutputEncoding=[Text.UTF8Encoding]::new($false)
Add-Type -AssemblyName System.Runtime.WindowsRuntime
$as=[WindowsRuntimeSystemExtensions].GetMethods()|?{$_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation\`1'}|select -First 1
function Wait-For($op,$type){$t=$as.MakeGenericMethod($type).Invoke($null,@($op));if(-not $t.Wait(4000)){throw 'slow'};$t.Result}
$M=[Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager,Windows.Media.Control,ContentType=WindowsRuntime]
$P=[Windows.Media.Control.GlobalSystemMediaTransportControlsSessionMediaProperties,Windows.Media.Control,ContentType=WindowsRuntime]
$Kind=[Windows.Storage.Streams.IRandomAccessStreamWithContentType,Windows.Storage.Streams,ContentType=WindowsRuntime]
$Pic=[Windows.Storage.Streams.IRandomAccessStreamReference,Windows.Storage.Streams,ContentType=WindowsRuntime].GetMethod('OpenReadAsync')
try{Add-Type -TypeDefinition @'
${MIXER}
'@
$mix=$true}catch{$mix=$false}
$open=[System.IO.WindowsRuntimeStreamExtensions].GetMethods()|?{$_.Name -eq 'AsStreamForRead' -and $_.GetParameters().Count -eq 1}|select -First 1
function Cover($ref){if($null -eq $ref){return ''}
# The picture comes as an object without a type, so its method is called through the interface, and what it is shows in its first bytes.
# What a function gives back is wrapped, and .NET takes only what is inside.
$r=Wait-For ($Pic.Invoke($ref.PSObject.BaseObject,[object[]]@())) $Kind
$f=$open.Invoke($null,[object[]](,$r.PSObject.BaseObject));$b=New-Object IO.MemoryStream
try{$f.CopyTo($b);if($b.Length -eq 0 -or $b.Length -gt 3000000){return ''}
$a=$b.ToArray();$t=switch($a[0]){0x89{'png'}0xFF{'jpeg'}0x47{'gif'}0x42{'bmp'}0x52{'webp'}default{''}}
if(-not $t){return ''};return 'data:image/'+$t+';base64,'+[Convert]::ToBase64String($a)}finally{$f.Dispose();$b.Dispose()}}
$old='';$n=0;$got=$false
$m=Wait-For ($M::RequestAsync()) $M
while($null -ne ($c=[Console]::In.ReadLine())){try{
$s=$m.GetCurrentSession()
if($null -eq $s){[Console]::Out.WriteLine('null');continue}
$w=$c.Split(' ')
switch($w[0]){'toggle'{$null=Wait-For ($s.TryTogglePlayPauseAsync()) ([bool])}'next'{$null=Wait-For ($s.TrySkipNextAsync()) ([bool])}'previous'{$null=Wait-For ($s.TrySkipPreviousAsync()) ([bool])}'seek'{$null=Wait-For ($s.TryChangePlaybackPositionAsync([long]$w[1]*10000)) ([bool])}}
$i=Wait-For ($s.TryGetMediaPropertiesAsync()) $P
$b=$s.GetPlaybackInfo();$k=$b.Controls;$l=$s.GetTimelineProperties()
$o=@{title=[string]$i.Title;artist=[string]$i.Artist;album=[string]$i.AlbumTitle;app=[string]$s.SourceAppUserModelId;playing=([string]$b.PlaybackStatus -eq 'Playing')}
$can=@();if($k.IsPlayPauseToggleEnabled -or $k.IsPlayEnabled -or $k.IsPauseEnabled){$can+='toggle'};if($k.IsNextEnabled){$can+='next'};if($k.IsPreviousEnabled){$can+='previous'}
try{$end=($l.EndTime-$l.StartTime).TotalMilliseconds
if($end -gt 0){$o.length=[long]$end;$o.position=[long]($l.Position-$l.StartTime).TotalMilliseconds;$o.positionAt=$l.LastUpdatedTime.ToUnixTimeMilliseconds();if($k.IsPlaybackPositionEnabled){$can+='seek'}}}catch{}
$v=-1
if($mix){$x=($o.app.Split('!')[-1].Split('\\')[-1] -replace '\\.exe$','').ToLowerInvariant()
if($x -eq '308046b0af4a39cb'){$x='firefox'}elseif($x -eq 'microsoft.zunemusic'){$x='microsoft.media.player'}
try{$v=[Mixer]::Use($x,$(if($w[0] -eq 'volume'){[double]$w[1]}else{-1}))}catch{}}
if($v -ge 0){$o.volume=$v;$can+='volume'}else{$o.cannot='${NO_VOLUME}'}
$o.can=$can
$id=$o.title+'|'+$o.artist+'|'+$o.album+'|'+$o.app
if($id -ne $old){$old=$id;$n=0;$got=$false}
if($n -lt 3 -or ($n -lt 15 -and -not $got)){$n++;try{$o.cover=[string](Cover $i.Thumbnail)}catch{$o.cover=''};$got=$o.cover -ne ''}
[Console]::Out.WriteLine(($o|ConvertTo-Json -Compress))
}catch{[Console]::Out.WriteLine('"error"')}}`

/** For Mac. `last` is the player that was shown before, so that a paused one does not make room for another. */
export const MAC = `function run([c,last,v]){
const on=['Spotify','Music'].filter(n=>{try{return Application(n).running()}catch(e){return false}});
const app=on.map(n=>({n,a:Application(n)})).sort((x,y)=>(y.a.playerState()==='playing')-(x.a.playerState()==='playing')||(y.n===last)-(x.n===last))[0];
if(!app)return 'null';
const a=app.a,spot=app.n==='Spotify',of=f=>{try{return f()}catch(e){}};
if(c==='toggle')a.playpause();if(c==='next')a.nextTrack();if(c==='previous')a.previousTrack();
if(c==='seek')a.playerPosition=Number(v)/1000;if(c==='volume')a.soundVolume=Math.round(Number(v)*100);
if(a.playerState()==='stopped')return 'null';
const t=a.currentTrack;return JSON.stringify({title:t.name(),artist:t.artist(),album:of(()=>t.album()),app:app.n,playing:a.playerState()==='playing',
position:of(()=>a.playerPosition()*1000),length:of(()=>t.duration()*(spot?1:1000)),volume:of(()=>a.soundVolume()/100),
cover:spot?of(()=>t.artworkUrl()):undefined,url:spot?of(()=>t.spotifyUrl()):undefined,can:['toggle','next','previous','seek','volume']})}`

/** "SpotifyAB.SpotifyMusic_zpdnekdrzrea0!Spotify" and "chrome.exe" read better as "Spotify" and "chrome". */
export const appName = (id: string) => (id.split('!').pop() ?? id).split(/[\\/]/).pop()!.replace(/\.exe$/i, '').slice(0, 60)

const PICTURE = /^data:image\/(png|jpe?g|webp|gif|bmp);base64,[A-Za-z0-9+/=]+$/
const words = (x: unknown, most = 300) => (typeof x === 'string' && x.trim() ? x.slice(0, most) : undefined)
const some = (x: unknown, most: number) => (typeof x === 'number' && Number.isFinite(x) && x >= 0 && x <= most ? x : undefined)
/** What a player says about itself is not to be trusted with more than text, numbers in a range and a picture. */
export function readMedia(line: string, now = Date.now()): Result<NowPlaying | null> {
  try {
    const j = JSON.parse(line) as (Record<string, unknown> & { title: string }) | null | 'error'
    if (j === null) return { ok: true, data: null }
    if (typeof j !== 'object' || typeof j.title !== 'string') throw 0
    if (!j.title) return { ok: true, data: null }
    const length = some(j.length, 864e5) || undefined
    const position = length ? some(j.position, 864e5) : undefined
    const said = some(j.positionAt, now + 60e3)
    const track = /^spotify:(track|episode):(\w+)$/.exec(String(j.url ?? ''))
    // PowerShell makes one word of a list with one word in it.
    const can = j.can === undefined ? undefined : [j.can].flat().filter((c): c is PlayerCommand => c !== 'read' && COMMANDS.includes(c as Command))
    const cover = typeof j.cover === 'string' && (PICTURE.test(j.cover) || /^https:\/\/\S{1,500}$/.test(j.cover)) ? j.cover : j.cover === undefined ? undefined : ''
    return { ok: true, data: {
      title: j.title.slice(0, 300), artist: words(j.artist) ?? '', app: appName(String(j.app ?? '')), playing: j.playing === true,
      album: words(j.album), cover, length, volume: some(j.volume, 1), can, cannot: words(j.cannot), url: track ? `https://open.spotify.com/${track[1]}/${track[2]}` : undefined,
      // One that was never told the time has no use for where it was then.
      ...(position !== undefined && (said === undefined || now - said < 864e5) && { position, positionAt: said ?? now }),
    } }
  } catch { return { ok: false, error: 'The player did not answer.' } }
}

interface Media { platform: NodeJS.Platform; start?: () => ChildProcessWithoutNullStreams; script?: (c: Command, last: string, value?: number) => Promise<string>; patience?: number; rest?: number }

/** What is playing. Windows keeps one quiet helper alive while somebody is looking, since starting one each time is slow. */
export function createMedia({ platform, patience = 8000, rest = 30_000, ...o }: Media) {
  const start = o.start ?? (() => spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', Buffer.from(WINDOWS, 'utf16le').toString('base64')], { windowsHide: true }))
  const script = o.script ?? ((c: Command, last: string, value?: number) => new Promise<string>((yes, no) => { execFile('/usr/bin/osascript', ['-l', 'JavaScript', '-e', MAC, c, last, String(value ?? '')], { timeout: patience }, (e, out) => (e ? no(e) : yes(out.trim()))) }))
  let last = ''
  /** The picture of the track that is on, since it only comes along the first few times. */
  let cover = { of: '', is: '' }
  let helper: ChildProcessWithoutNullStreams | null = null
  let waiting: ((line: string) => void)[] = []
  let text = ''
  let bed: ReturnType<typeof setTimeout> | undefined

  function stop() {
    clearTimeout(bed)
    const h = helper
    helper = null; text = ''
    for (const w of waiting.splice(0)) w('"error"')
    h?.kill()
  }
  function ask(line: string) {
    if (!helper) {
      const h = start()
      helper = h
      const gone = () => { if (helper === h) stop() }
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
    return new Promise<string>((yes) => {
      const slow = setTimeout(stop, patience)
      // It rests some time after its last answer, never in the middle of one.
      waiting.push((l) => { clearTimeout(slow); if (helper && !waiting.length) bed = setTimeout(stop, rest); yes(l) })
      helper!.stdin.write(`${line}\n`)
    })
  }
  function framed(r: Result<NowPlaying | null>): Result<NowPlaying | null> {
    if (!r.ok || !r.data) return r
    const of = [r.data.title, r.data.artist, r.data.album, r.data.app].join('\n')
    if (cover.of !== of) cover = { of, is: '' }
    if (r.data.cover !== undefined) cover.is = r.data.cover
    return { ok: true, data: { ...r.data, cover: cover.is || undefined } }
  }
  async function run(c: Command, value?: number): Promise<Result<NowPlaying | null>> {
    if (platform === 'win32') return framed(readMedia(await ask(value === undefined ? c : `${c} ${value}`)))
    if (platform !== 'darwin') return { ok: false, error: 'Now playing works on Windows and Mac.' }
    try {
      const r = readMedia(await script(c, last, value))
      if (r.ok && (r.data?.app === 'Spotify' || r.data?.app === 'Music')) last = r.data.app
      return framed(r)
    } catch { return { ok: false, error: 'macOS did not let Pharos ask the player. Allow it in System Settings, Privacy, Automation.' } }
  }
  return {
    read: () => run('read'),
    /** What the player said right after the command. It may still be changing, so the next look decides what is shown. */
    send: async (c: string, value?: unknown): Promise<Result<NowPlaying | null>> => {
      const v = amount(c, value)
      return COMMANDS.includes(c as Command) && c !== 'read' && v !== null ? run(c as Command, v) : { ok: false, error: 'Unknown command.' }
    },
    stop,
  }
}
