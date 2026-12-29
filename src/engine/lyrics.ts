import { useEffect, useState } from 'react'
import { lyricsFrom, plainSong, type Lyrics } from '../core/lyrics'
import { platform } from '../platform'
import { isDemo } from '../platform/storage'
import type { NowPlaying } from '../platform/types'

/**
 * Words of songs come from lrclib.net, a free library that is open to every app and needs no account. It is told the title,
 * the artist and the length, so it is only asked when somebody switched lyrics on. Nothing is kept past closing Pharos.
 */
export type Sung = Lyrics | { kind: 'busy' } | { kind: 'error'; why: string }
const known = new Map<string, Lyrics>()
let pauseUntil = 0
let line: Promise<unknown> = Promise.resolve()

export const songKey = (t: Pick<NowPlaying, 'title' | 'artist'> & { length?: number }) => `${t.title}\n${t.artist}\n${Math.round((t.length ?? 0) / 1000)}`
async function look(title: string, artist: string, length?: number): Promise<Lyrics | null> {
  const q = new URLSearchParams({ track_name: title, artist_name: artist, ...(length ? { duration: String(Math.round(length / 1000)) } : {}) })
  const r = await platform.ask('lyrics', { url: `https://lrclib.net/api/get?${q}`, headers: { 'Lrclib-Client': 'Pharos' } })
  if (!r.ok) throw new Error(r.error)
  const { status, text, headers } = r.data
  if (status === 404) return null
  if (status === 429 || status === 503) { const s = Math.max(10, Number(headers['retry-after']) || 60); pauseUntil = Date.now() + s * 1000 * (1 + Math.random() * 0.3); throw new Error('lrclib.net asks to wait a moment.') }
  if (status !== 200) throw new Error('lrclib.net has a problem right now.')
  try { return lyricsFrom(JSON.parse(text)) } catch { throw new Error('lrclib.net answered in a way Pharos does not understand.') }
}
export function lyricsOf(t: NowPlaying): Promise<Lyrics> {
  const key = songKey(t)
  const old = known.get(key)
  if (old) return Promise.resolve(old)
  // One question after the other, as the library asks.
  const job = line.then(async () => {
    const again = known.get(key)
    if (again) return again
    if (Date.now() < pauseUntil) throw new Error('lrclib.net asks to wait a moment.')
    let found = t.artist ? await look(t.title, t.artist, t.length) : null
    const other = plainSong(t.title, t.artist)
    if (!found && other) found = await look(other.title, other.artist, t.length)
    const out = found ?? { kind: 'none' as const }
    known.set(key, out)
    if (known.size > 40) known.delete(known.keys().next().value!)
    return out
  })
  line = job.catch(() => {})
  return job
}
export function useLyrics(t: NowPlaying | null, on: boolean): [Sung, () => void] {
  const key = on && t ? songKey(t) : ''
  const [at, set] = useState<{ key: string; is: Sung }>({ key: '', is: { kind: 'busy' } })
  const [tries, again] = useState(0)
  useEffect(() => {
    if (!key || !t || isDemo) return
    let live = true
    set({ key, is: known.get(key) ?? { kind: 'busy' } })
    // Skipping through songs asks for the one it ends on.
    const wait = setTimeout(() => void lyricsOf(t).then((is) => live && set({ key, is }), (e: Error) => live && set({ key, is: { kind: 'error', why: e.message } })), known.has(key) ? 0 : 500)
    return () => { live = false; clearTimeout(wait) }
  }, [key, tries])
  return [at.key === key ? at.is : { kind: 'busy' }, () => again((n) => n + 1)]
}
