import { spawnSync } from 'node:child_process'
import { mkdtempSync, realpathSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, it }  from 'vitest'
import { MIXER, readMedia, WINDOWS } from '../electron/stats'

it('the Windows music helper fits on a command line, and quotes nothing that ends its own text', () => {
  // Windows takes 32767 characters in all.
  expect(Buffer.from(WINDOWS, 'utf16le').toString('base64').length).toBeLessThan(31_000)
  expect(WINDOWS).toContain(`@'\n${MIXER}\n'@\n`); expect(MIXER).not.toMatch(/^'@/m)
  expect(WINDOWS).toContain("Split('\\')[-1] -replace '\\.exe$'")
})
it('a volume from the mixer gives a slider, and without one it says why', () => {
  const line = (x: object) => { const r = readMedia(JSON.stringify({ title: 'A', artist: 'B', app: 'Spotify.exe', playing: true, ...x })); return r.ok && r.data }
  expect(line({ volume: 0.4, can: ['toggle', 'volume'] })).toMatchObject({ app: 'Spotify', volume: 0.4, can: ['toggle', 'volume'] })
  expect(line({ can: 'toggle', cannot: 'No.' })).toMatchObject({ can: ['toggle'], cannot: 'No.' })
})

/** The real thing, where there is a Windows: its picture is read through the same function as the cover of a song. */
it.runIf(process.platform === 'win32')('Windows can read a cover and look into its volume mixer', () => {
  const at = WINDOWS.indexOf("$old=''")
  const file = join(mkdtempSync(join(realpathSync.native(tmpdir()), 'pharos-cover-')), 'cover.png')
  writeFileSync(file, Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64'))
  const script = `${WINDOWS.slice(0, at)}
$F=[Windows.Storage.StorageFile,Windows.Storage,ContentType=WindowsRuntime]
$R=[Windows.Storage.Streams.RandomAccessStreamReference,Windows.Storage.Streams,ContentType=WindowsRuntime]
try{[Console]::Out.WriteLine((Cover ($R::CreateFromFile((Wait-For ($F::GetFileFromPathAsync('${file}')) $F)))))}catch{$e=$_.Exception;while($e.InnerException){$e=$e.InnerException};[Console]::Out.WriteLine('failed: '+$e.Message)}
[Console]::Out.WriteLine($mix)
try{[Console]::Out.WriteLine([Mixer]::Use('nothing-here',-1))}catch{[Console]::Out.WriteLine('no sound card: '+$_.Exception.InnerException.Message)}`
  const r = spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', Buffer.from(script, 'utf16le').toString('base64')], { encoding: 'utf8', timeout: 60_000 })
  const out = r.stdout.trim().split(/\r?\n/)
  expect(out[0], r.stderr.slice(0, 1500)).toMatch(/^data:image\/png;base64,iVBOR/)
  expect(out[1]).toBe('True'); expect(out[2]).toMatch(/^(-1|no sound card)/)
}, 70_000)
