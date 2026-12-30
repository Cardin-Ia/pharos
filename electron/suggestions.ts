import { randomUUID } from 'node:crypto'
import { lstat } from 'node:fs/promises'
import { basename, dirname, isAbsolute, join, normalize, relative, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { Clip, Download, FileSuggestion, Result } from '../src/platform/types'

/** Accept a copied path or a local file URL, never a network share or a command. */
export function localPath(text: string) {
  let path = text.trim().replace(/^"(.+)"$/, '$1')
  if (/^file:/i.test(path)) {
    try {
      const url = new URL(path)
      if (url.host || url.search || url.hash) return
      path = fileURLToPath(url)
    } catch { return }
  }
  if (!isAbsolute(path) || /^[\\/]{2}/.test(path) || /[\x00-\x1f\u202a-\u202e\u2066-\u2069]/.test(path) || path.length > 2048) return
  if (process.platform === 'win32' && !/^[a-z]:[\\/][^:]*$/i.test(path)) return
  return normalize(path)
}

interface Sources {
  home: string
  folder: string
  clips(): Clip[]
  downloads(): Promise<Result<{ files: Download[] }>>
  confirm(path: string): Promise<boolean>
  open(path: string): Promise<string>
  reveal(path: string): void
}

type Target = { path: string; directory: boolean; identity: string }
const missing = { ok: false, error: 'This suggestion has changed. Refresh and try again.' } as const

/** Keep the paths in main. A click can only use an item we just offered. */
export function createSuggestions(source: Sources) {
  const history = new Map<string, number>()
  const offered = new Map<string, Target & { action: FileSuggestion['action']; clip?: string }>()
  let version = 0
  function invalidate() { version++; offered.clear() }
  function clear() { invalidate(); history.clear() }
  function opened(value: string) {
    const path = localPath(value)
    if (!path) return
    const count = history.get(path) ?? 0
    history.delete(path)
    history.set(path, count + 1)
    if (history.size > 40) history.delete(history.keys().next().value!)
  }
  async function check(path: string, turn: number): Promise<Target | undefined> {
    const root = [source.folder, source.home].find((base) => {
      const rest = relative(base, path)
      return localPath(base) && !isAbsolute(rest) && !rest.split(sep).some(part => part.startsWith('.'))
    })
    if (!root || turn !== version) return
    try {
      let at = root
      let stat = await lstat(at)
      for (const part of relative(root, path).split(sep).filter(Boolean)) {
        if (turn !== version || !stat.isDirectory()) return
        at = join(at, part)
        stat = await lstat(at)
      }
      if (turn !== version || (!stat.isFile() && !stat.isDirectory())) return
      return { path, directory: stat.isDirectory(), identity: [stat.dev, stat.ino, stat.birthtimeMs].join(':') }
    } catch { return }
  }
  async function workingFolder(path: string, turn: number) {
    const parent = await check(dirname(path), turn)
    if (!parent) return
    let at = parent.path
    for (let i = 0; i < 6 && at !== source.home && at !== source.folder; i++) {
      for (const name of ['.git', 'package.json', 'pyproject.toml', 'Cargo.toml', 'go.mod']) {
        if (turn !== version) return
        const marker = await lstat(join(at, name)).catch(() => null)
        if (marker?.isFile() || (name === '.git' && marker?.isDirectory())) return check(at, turn)
      }
      if (dirname(at) === at) break
      at = dirname(at)
    }
    return parent
  }
  async function list(): Promise<Result<FileSuggestion[]>> {
    const turn = version
    const rows: FileSuggestion[] = []
    const seen = new Set<string>()
    const next: typeof offered = new Map()
    function add(target: Target, reason: string, clip?: string) {
      if (seen.has(target.path)) return
      seen.add(target.path)
      const action = target.directory ? 'Open folder' : /\.(pdf|txt|md|png|jpg|jpeg|webp|gif|mp3|mp4|wav)$/i.test(target.path) ? 'Open file' : 'Show in folder'
      const id = [...offered].find(([, t]) => t.path === target.path && t.identity === target.identity && t.clip === clip && t.action === action)?.[0] ?? randomUUID()
      next.set(id, { ...target, clip, action })
      rows.push({ id, name: basename(target.path), reason, action })
    }
    const recent = [...history].reverse()
    const clip = source.clips().find(c => localPath(c.text))
    const copied = clip && await check(localPath(clip.text)!, turn)
    if (copied) add(copied, 'Copied path', clip.id)
    let project = copied
    for (const [path, count] of recent) {
      if (count < 2 && project) continue
      const file = await check(path, turn)
      if (!file) continue
      if (dirname(file.path) !== source.folder) project ??= file
      if (!file.directory && count >= 2) { add(file, `Opened ${count} times in Pharos`); break }
    }
    if (project && !project.directory && dirname(project.path) !== source.folder) {
      const folder = await workingFolder(project.path, turn)
      if (folder) add(folder, folder.path === dirname(project.path) ? 'Working folder' : 'Project folder', project === copied ? clip?.id : undefined)
    } else if (project?.directory) add(project, 'Current working folder')
    if (turn !== version) return missing
    if (localPath(source.folder)) {
      const result = await source.downloads()
      if (result.ok) for (const file of result.data.files.slice(0, 5)) {
        const target = await check(join(source.folder, file.name), turn)
        if (target && !target.directory) add(target, 'Recent download')
        if (rows.filter(r => r.reason === 'Recent download').length === 2) break
      }
    }
    if (turn !== version) return missing
    offered.clear()
    next.forEach((v, k) => offered.set(k, v))
    return { ok: true, data: rows }
  }
  async function use(id: string): Promise<Result<boolean>> {
    const item = offered.get(id), turn = version
    if (!item) return missing
    const valid = async () => {
      const fresh = await check(item.path, turn)
      return fresh?.identity === item.identity && fresh.directory === item.directory && offered.has(id) &&
        (!item.clip || source.clips().some(c => c.id === item.clip))
    }
    try {
      if (!await valid()) return missing
      if (item.action === 'Show in folder') source.reveal(item.path)
      else {
        if (!item.directory) {
          if (!await source.confirm(item.path)) return { ok: true, data: false }
          if (!await valid()) return missing
        }
        if (await source.open(item.path)) return { ok: false, error: 'This item could not be opened.' }
        if (turn === version) opened(item.path)
      }
      return { ok: true, data: true }
    } catch { return missing }
  }
  return { list, use, opened, clear, invalidate }
}
