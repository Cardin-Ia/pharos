import { filesOff } from './permissions'
import { link, lstat, mkdir, readdir, unlink } from 'node:fs/promises'
import { dirname, extname, join } from 'node:path'
import type { Download, Result } from '../src/platform/types'

const KINDS: Record<string, string> = {
  Pictures: 'png jpg jpeg gif webp avif heic svg bmp tif tiff ico raw', Videos: 'mp4 mov mkv webm avi m4v', Music: 'mp3 wav flac m4a aac ogg opus aiff mid',
  Documents: 'pdf doc docx odt rtf txt md pages epub tex', Sheets: 'xls xlsx ods csv tsv numbers', Slides: 'ppt pptx odp key', Archives: 'zip rar 7z tar gz bz2 xz tgz',
  Installers: 'exe msi dmg pkg deb rpm appimage apk iso', Code: 'js ts tsx jsx py rs go java c cpp h cs rb php html css json yaml yml toml xml sql sh ipynb', Fonts: 'ttf otf woff woff2',
}
const BY = new Map(Object.entries(KINDS).flatMap(([k, all]) => all.split(' ').map((x) => [x, k] as const)))
export const kindOf = (name: string) => BY.get(extname(name).slice(1).toLowerCase()) ?? null
/** Not finished yet, or not meant to be seen. */
const skip = (n: string) => n.startsWith('.') || n.startsWith('~$') || /\.(crdownload|part|partial|download|tmp|opdownload)$/i.test(n) || n === 'desktop.ini' || n === 'Thumbs.db'

interface Dependencies { folder: string; ask(detail: string, count: number): Promise<boolean>; now?: () => number }
/** Sorts loose files into folders by what they are. It never deletes or writes over anything, and it asks outside of the page each time. */
export function createDownloads({ folder, ask, now = Date.now }: Dependencies) {
  let generation = 0
  const identity = async (path: string) => {
    const file = await lstat(path, { bigint: true })
    if (!file.isFile()) throw new Error('File changed')
    return [file.dev, file.ino, file.size, file.mtimeNs].join(':')
  }
  let last: { from: string; to: string; id: string }[] = []
  const move = async (from: string, at: string, id: string) => {
    const end = extname(at)
    for (let i = 1; i < 500; i++) {
      const to = i === 1 ? at : `${at.slice(0, at.length - end.length)} (${i})${end}`
      // A new name for the same file. A name already taken can never be overwritten.
      try { await link(from, to) } catch (e) {
        if ((e as NodeJS.ErrnoException).code === 'EEXIST') continue
        throw e
      }
      if (await identity(to) !== id || await identity(from) !== id) throw new Error('File changed')
      await unlink(from)
      return to
    }
    throw new Error('No free name')
  }
  async function list(): Promise<Result<{ files: Download[]; undo: number }>> {
    const turn = generation
    try {
      const names = (await readdir(folder)).filter((n) => !skip(n))
      if (turn !== generation) return filesOff
      const all = await Promise.all(names.slice(0, 3000).map(async (name): Promise<Download[]> => {
        // A link or a folder stays where it is.
        const s = await lstat(join(folder, name)).catch(() => null)
        return s?.isFile() ? [{ name, size: s.size, at: s.mtimeMs, to: kindOf(name) }] : []
      }))
      if (turn !== generation) return filesOff
      return { ok: true, data: { files: all.flat().sort((a, b) => b.at - a.at), undo: last.length } }
    } catch { return { ok: false, error: 'The Downloads folder could not be read.' } }
  }
  return {
    list,
    stop() { generation++ },
    /** The page only names files. Where each one goes is worked out here, from what is in the folder right now. */
    async tidy(names: unknown): Promise<Result<number>> {
      const turn = generation
      const now_ = await list()
      if (turn !== generation) return filesOff
      if (!now_.ok) return now_
      const want = new Set(Array.isArray(names) ? names : [])
      // One that was changed a moment ago may still be on its way in.
      const moves = now_.data.files.filter((f) => want.has(f.name) && f.to && now() - f.at > 10_000)
      if (!moves.length) return { ok: false, error: 'There is nothing to move right now.' }
      const by = new Map<string, Download[]>()
      for (const f of moves) by.set(f.to!, [...(by.get(f.to!) ?? []), f])
      const detail = [...by].map(([to, all]) => `${to}: ${all.slice(0, 6).map((f) => f.name.slice(0, 60)).join(', ')}${all.length > 6 ? ` and ${all.length - 6} more` : ''}`).join('\n\n')
      const approved = new Map(await Promise.all(moves.map(async (f) =>
        [f.name, await identity(join(folder, f.name)).catch(() => null)] as const)))
      if (turn !== generation) return filesOff
      if (!(await ask(detail, moves.length))) return { ok: false, error: '' }
      const done: typeof last = []
      for (const f of moves) {
        if (turn !== generation) break
        try {
          const from = join(folder, f.name), id = approved.get(f.name)
          if (!id || await identity(from) !== id) continue
          if (turn !== generation) break
          const dir = join(folder, f.to!)
          await mkdir(dir, { recursive: true })
          if (turn !== generation) break
          // A link in place of the folder would lead out of Downloads.
          if (!(await lstat(dir)).isDirectory()) continue
          if (turn !== generation) break
          const to = await move(from, join(dir, f.name), id)
          done.push({ from, to, id })
        } catch { /* In use or gone. It stays. */ }
      }
      if (done.length) last = done
      if (turn !== generation) return filesOff
      return done.length ? { ok: true, data: done.length, ...(done.length < moves.length && { note: `${moves.length - done.length} stayed where they were, because they changed or could not be moved.` }) } : { ok: false, error: 'Nothing could be moved. The files may be in use.' }
    },
    /** Puts the last batch back, unless something else has taken the place meanwhile. */
    async undo(): Promise<Result<number>> {
      const turn = generation
      let back = 0
      const left: typeof last = []
      for (const m of last) {
        if (turn !== generation) { left.push(m); continue }
        try {
          if (!(await lstat(dirname(m.to))).isDirectory()) continue
          if (turn !== generation) { left.push(m); continue }
          if (await identity(m.to) !== m.id) continue
          if (turn !== generation) { left.push(m); continue }
          await move(m.to, m.from, m.id)
          back++
        } catch { left.push(m) }
      }
      last = left.length && (back || turn !== generation) ? left : []
      if (turn !== generation) return filesOff
      return back ? { ok: true, data: back, ...(left.length && { note: `${left.length} could not be put back.` }) } : { ok: false, error: 'There was nothing to put back.' }
    },
  }
}
