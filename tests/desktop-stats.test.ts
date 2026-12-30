import { spawn } from 'node:child_process'
import { tmpdir } from 'node:os'
import { describe, expect, it, vi } from 'vitest'
import { appName, createMedia, createStats, readMedia } from '../electron/stats'

describe('computer figures', () => {
  it('are real and within bounds', async () => {
    const r = await createStats({ self: () => ({ cpu: 0.01, mem: 5 }), folder: tmpdir() })()
    if (!r.ok) throw new Error(r.error)
    expect(r.data.cpu).toBeGreaterThanOrEqual(0); expect(r.data.cpu).toBeLessThanOrEqual(1)
    expect(r.data.memUsed).toBeLessThan(r.data.memTotal); expect(r.data.diskUsed).toBeLessThanOrEqual(r.data.diskTotal)
    expect(r.data.diskTotal).toBeGreaterThan(0)
  })
})
describe('now playing', () => {
  it('cleans what the player says', () => {
    expect(readMedia('null')).toEqual({ ok: true, data: null })
    expect(readMedia('{"title":"","artist":"","app":"x"}')).toEqual({ ok: true, data: null })
    expect(readMedia('"error"').ok).toBe(false); expect(readMedia('[]').ok).toBe(false); expect(readMedia('oops').ok).toBe(false)
    expect([appName('SpotifyAB.SpotifyMusic_zp!Spotify'), appName('chrome.exe'), appName('C:\\a\\VLC.exe')]).toEqual(['Spotify', 'chrome', 'VLC'])
  })
  it('keeps one helper, answers in order, starts a new one after a crash and lets it rest', async () => {
    const code = `require('readline').createInterface({input:process.stdin}).on('line',l=>{if(l==='previous')process.exit(1);console.log(JSON.stringify({title:l,artist:'é',app:'p.exe',playing:true}))})`
    const start = vi.fn(() => spawn(process.execPath, ['-e', code]))
    const m = createMedia({ platform: 'win32', start, rest: 300 })
    const [a] = await Promise.all([m.read(), m.send('next'), m.send('nonsense; calc')])
    expect(a).toEqual({ ok: true, data: { title: 'read', artist: 'é', app: 'p', playing: true } })
    expect(start).toHaveBeenCalledTimes(1)
    await m.send('previous')
    expect((await m.read()).ok).toBe(true)
    expect(start).toHaveBeenCalledTimes(2)
    const last = start.mock.results[1].value as ReturnType<typeof start>
    await new Promise((r) => last.once('exit', r))
  })
  it('does not rest while an answer is still on its way', async () => {
    const code = `require('readline').createInterface({input:process.stdin}).on('line',l=>setTimeout(()=>console.log(JSON.stringify({title:l,app:'p'})),300))`
    const start = vi.fn(() => spawn(process.execPath, ['-e', code]))
    expect((await createMedia({ platform: 'win32', start, rest: 50 }).read()).ok).toBe(true)
    await new Promise((r) => (start.mock.results[0]!.value as ReturnType<typeof start>).once('exit', r))
  })
  it('is honest when there is nothing to ask, and does not wait forever', async () => {
    expect((await createMedia({ platform: 'linux' }).read()).ok).toBe(false)
    expect((await createMedia({ platform: 'win32', start: () => spawn('no-such-helper') }).read()).ok).toBe(false)
    expect((await createMedia({ platform: 'win32', patience: 100, start: () => spawn(process.execPath, ['-e', 'setInterval(()=>{},1e3)']) }).read()).ok).toBe(false)
    expect((await createMedia({ platform: 'darwin', script: async () => { throw new Error('no') } }).read()).ok).toBe(false)
  })
})
