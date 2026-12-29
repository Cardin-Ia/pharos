import { execFile, spawn, type ChildProcessWithoutNullStreams } from 'node:child_process'
import { statfs } from 'node:fs/promises'
import * as os from 'node:os'
import { parse } from 'node:path'
import type { NowPlaying, Result, Stats } from '../src/platform/types'

/** Processor and memory of Pharos itself, from Electron. */
export interface Self { cpu: number; mem: number }

export function createStats({ self, folder }: { self(): Self; folder: string }) {
  const sum = () => os.cpus().reduce((a, c) => { const t = c.times; const all = t.user + t.nice + t.sys + t.idle + t.irq; return { all: a.all + all, idle: a.idle + t.idle } }, { all: 0, idle: 0 })
  let before = sum()
  let cpu = 0
  return async (): Promise<Result<Stats>> => {
    try {
      const now = sum()
      // Two looks in the same instant say nothing, so the last answer stays.
      if (now.all - before.all > 200) { cpu = 1 - (now.idle - before.idle) / (now.all - before.all); before = now }
      const disk = await statfs(parse(folder).root)
      const memTotal = os.totalmem()
      return { ok: true, data: { cpu: Math.min(1, Math.max(0, cpu)), memUsed: memTotal - os.freemem(), memTotal, diskUsed: (disk.blocks - disk.bfree) * disk.bsize, diskTotal: disk.blocks * disk.bsize, uptime: os.uptime(), self: self() } }
    } catch { return { ok: false, error: 'This computer did not give its figures.' } }
  }
}

type Command = 'read' | 'toggle' | 'next' | 'previous'
const COMMANDS: Command[] = ['read', 'toggle', 'next', 'previous']

// The scripts are fixed. The only thing that ever reaches them is one of the four words above, and on a Mac the name of a player we know.
const WINDOWS = `$ErrorActionPreference='Stop'
[Console]::OutputEncoding=[Text.UTF8Encoding]::new($false)
Add-Type -AssemblyName System.Runtime.WindowsRuntime
$as=[WindowsRuntimeSystemExtensions].GetMethods()|?{$_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation\`1'}|select -First 1
function Wait-For($op,$type){$t=$as.MakeGenericMethod($type).Invoke($null,@($op));if(-not $t.Wait(4000)){throw 'slow'};$t.Result}
$M=[Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager,Windows.Media.Control,ContentType=WindowsRuntime]
$P=[Windows.Media.Control.GlobalSystemMediaTransportControlsSessionMediaProperties,Windows.Media.Control,ContentType=WindowsRuntime]
$m=Wait-For ($M::RequestAsync()) $M
while($null -ne ($c=[Console]::In.ReadLine())){try{
$s=$m.GetCurrentSession()
if($null -eq $s){[Console]::Out.WriteLine('null');continue}
switch($c){'toggle'{$null=Wait-For ($s.TryTogglePlayPauseAsync()) ([bool])}'next'{$null=Wait-For ($s.TrySkipNextAsync()) ([bool])}'previous'{$null=Wait-For ($s.TrySkipPreviousAsync()) ([bool])}}
$i=Wait-For ($s.TryGetMediaPropertiesAsync()) $P
[Console]::Out.WriteLine((@{title=[string]$i.Title;artist=[string]$i.Artist;app=[string]$s.SourceAppUserModelId;playing=([string]$s.GetPlaybackInfo().PlaybackStatus -eq 'Playing')}|ConvertTo-Json -Compress))
}catch{[Console]::Out.WriteLine('"error"')}}`

/** For Mac. `last` is the player that was shown before, so that a paused one does not make room for another. */
export const MAC = `function run([c,last]){
const on=['Spotify','Music'].filter(n=>Application(n).running());
const app=on.map(n=>({n,a:Application(n)})).sort((x,y)=>(y.a.playerState()==='playing')-(x.a.playerState()==='playing')||(y.n===last)-(x.n===last))[0];
if(!app)return 'null';
if(c==='toggle')app.a.playpause();if(c==='next')app.a.nextTrack();if(c==='previous')app.a.previousTrack();
if(app.a.playerState()==='stopped')return 'null';
const t=app.a.currentTrack;return JSON.stringify({title:t.name(),artist:t.artist(),app:app.n,playing:app.a.playerState()==='playing'})}`

/** "SpotifyAB.SpotifyMusic_zpdnekdrzrea0!Spotify" and "chrome.exe" read better as "Spotify" and "chrome". */
export const appName = (id: string) => (id.split('!').pop() ?? id).split(/[\\/]/).pop()!.replace(/\.exe$/i, '').slice(0, 60)

export function readMedia(line: string): Result<NowPlaying | null> {
  try {
    const j = JSON.parse(line) as NowPlaying | null | 'error'
    if (j === null) return { ok: true, data: null }
    if (typeof j !== 'object' || typeof j.title !== 'string') throw 0
    if (!j.title) return { ok: true, data: null }
    return { ok: true, data: { title: j.title.slice(0, 300), artist: String(j.artist ?? '').slice(0, 300), app: appName(String(j.app ?? '')), playing: j.playing === true } }
  } catch { return { ok: false, error: 'The player did not answer.' } }
}

interface Media { platform: NodeJS.Platform; start?: () => ChildProcessWithoutNullStreams; script?: (c: Command, last: string) => Promise<string>; patience?: number; rest?: number }

/** What is playing. Windows keeps one quiet helper alive while somebody is looking, since starting one each time is slow. */
export function createMedia({ platform, patience = 8000, rest = 30_000, ...o }: Media) {
  const start = o.start ?? (() => spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', Buffer.from(WINDOWS, 'utf16le').toString('base64')], { windowsHide: true }))
  const script = o.script ?? ((c: Command, last: string) => new Promise<string>((yes, no) => { execFile('/usr/bin/osascript', ['-l', 'JavaScript', '-e', MAC, c, last], { timeout: patience }, (e, out) => (e ? no(e) : yes(out.trim()))) }))
  let last = ''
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
  function ask(c: Command) {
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
    bed = setTimeout(stop, rest)
    return new Promise<string>((yes) => {
      const slow = setTimeout(stop, patience)
      waiting.push((l) => { clearTimeout(slow); yes(l) })
      helper!.stdin.write(`${c}\n`)
    })
  }
  async function run(c: Command): Promise<Result<NowPlaying | null>> {
    if (platform === 'win32') return readMedia(await ask(c))
    if (platform !== 'darwin') return { ok: false, error: 'Now playing works on Windows and Mac.' }
    try {
      const r = readMedia(await script(c, last))
      if (r.ok && (r.data?.app === 'Spotify' || r.data?.app === 'Music')) last = r.data.app
      return r
    } catch { return { ok: false, error: 'macOS did not let Pharos ask the player. Allow it in System Settings, Privacy, Automation.' } }
  }
  return {
    read: () => run('read'),
    /** What the player said right after the command. It may still be changing, so the next look decides what is shown. */
    send: async (c: string): Promise<Result<NowPlaying | null>> => (COMMANDS.includes(c as Command) && c !== 'read' ? run(c as Command) : { ok: false, error: 'Unknown command.' }),
    stop,
  }
}
