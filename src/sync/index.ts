import { archived } from '../core/numbers'
import { blankText } from '../core/secrets'
import { importSaved } from '../store/backup'
import { useData } from '../store/data'
import { patchSaved } from '../store/persist'
import { useThings } from '../store/things'
import { usePlans } from '../today/plan'
import { buildExport, planImport } from '../ui/io'
import { decryptFile, encryptFile } from './crypto'

// Only portable personal lists. Never serialize persisted stores or device credentials.
export function snapshot() {
  const { app, version, content } = buildExport(true).file
  return JSON.stringify({ app, version, content }, (_, v) => typeof v === 'string' ? blankText(v).text : v)
}

export const exportSync = (password: string) => encryptFile(JSON.parse(snapshot()), password)

type Row = { id?: string; at?: number; updatedAt?: number; doneAt?: number; firedAt?: number }
function combine(local: Row[], incoming: Row[]) {
  const rows = new Map(local.map(r => [r.id ?? r.at, r]))
  for (const r of incoming) {
    const key = r.id ?? r.at
    const old = rows.get(key)
    if (!old || (r.updatedAt ?? 0) > (old.updatedAt ?? 0) || (r.doneAt && !old.doneAt) ||
      (r.firedAt && !old.firedAt)) rows.set(key, r)
  }
  return [...rows.values()]
}

function mergeLists<T extends object>(local: T, additions: Partial<T>): Partial<T> {
  return Object.fromEntries(Object.entries(additions).map(([key, rows]) =>
    [key, combine(local[key as keyof T] as Row[], rows as Row[])])) as Partial<T>
}

export async function importSync(file: Blob, password: string) {
  const data = await decryptFile(file, password)
  if (!data || typeof data !== 'object' || !('content' in data)) throw new Error('Missing content.')
  const plan = planImport({ app: 'app' in data && data.app, version: 'version' in data && data.version, content: data.content })
  await importSaved(now => ({
    ...patchSaved(now, useData, plan.content && (d => {
      const merged = { ...d, ...mergeLists(d, plan.content!) }
      merged.reminders = [...merged.reminders].sort((a, b) => a.at - b.at)
      return { ...merged, doneLog: archived(merged) }
    })),
    ...patchSaved(now, useThings, plan.things && (t => mergeLists(t, plan.things!))),
    ...patchSaved(now, usePlans, plan.plans && (p => ({ plans: combine(p.plans, plan.plans!) as typeof p.plans }))),
  }), true)
}

export type Picker = (options: { mode: 'readwrite' }) => Promise<FileSystemDirectoryHandle>
export const folderPicker = () => (window as Window & { showDirectoryPicker?: Picker }).showDirectoryPicker?.bind(window)

export function autoWrite(folder: FileSystemDirectoryHandle, password: string, report: (s: string) => void) {
  let stopped = false
  let previous = ''
  let timeout: ReturnType<typeof setTimeout>
  async function write() {
    try {
      const current = snapshot()
      if (current !== previous) {
        const file = await encryptFile(JSON.parse(current), password)
        if (stopped) return
        const handle = await folder.getFileHandle('pharos.sync', { create: true })
        const stream = await handle.createWritable()
        try {
          await stream.write(file)
          if (stopped) return await stream.abort()
          await stream.close()
        } catch (error) { await stream.abort().catch(() => {}); throw error }
        previous = current
        if (!stopped) report('Saved to ' + folder.name)
      }
    } catch { if (!stopped) report('Could not save. Retrying in one minute.') }
    if (!stopped) timeout = setTimeout(write, 60000)
  }
  void write()
  return () => { stopped = true; clearTimeout(timeout) }
}
