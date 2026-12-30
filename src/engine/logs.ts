import { recordActivity } from '../store/activity'
import { create } from 'zustand'
import type { FromWorker } from '../core/tokens/import.worker'
import { tokensOf, type ImportResult, type LogFile } from '../core/tokens/importer'
import type { UsageBucket } from '../core/tokens/types'
import { caps } from '../platform'
import { isDemo, PREFIX } from '../platform/storage'
import { useBulk } from '../store/data'
import { keepInDrawer, takeFromDrawer } from '../store/pictures'
import { confirmBox, toast } from '../store/ui'

/** Reads the files away from the page, so a big log never freezes it. */
export const readLogs = (files: LogFile[], say: (done: number, name: string) => void, stop?: AbortSignal) => new Promise<ImportResult | null>((ok, no) => {
  const w = new Worker(new URL('../core/tokens/import.worker.ts', import.meta.url), { type: 'module' })
  w.onmessage = (e: MessageEvent<FromWorker>) => { if ('result' in e.data) { w.terminate(); ok(e.data.result) } else say(e.data.done, e.data.name) }
  w.onerror = () => { w.terminate(); no(new Error('Those files could not be read.')) }
  stop?.addEventListener('abort', () => { w.terminate(); ok(null) })
  w.postMessage(files)
})

/** What the types do not know yet. Only browsers built on Chromium have it. */
export interface Folder {
  kind: 'directory'; name: string
  values(): AsyncIterable<Folder | { kind: 'file'; name: string; getFile(): Promise<File> }>
  queryPermission(o: { mode: 'read' }): Promise<PermissionState>
  requestPermission(o: { mode: 'read' }): Promise<PermissionState>
  isSameEntry?(x: unknown): Promise<boolean>
}
const pick = (globalThis as { showDirectoryPicker?: (o: { id: string; mode: 'read' }) => Promise<Folder> }).showDirectoryPicker
export const canFollow = !!pick && !caps.logs && !isDemo

const KEY = 'folders:logs'
const LOG = /\.jsonl(\.zst)?$|^(usage|summary|meta|session-.*)\.json$/i
const SKIP = new Set(['node_modules', '.git'])
const DEEP = 10, MANY = 50_000
const AGAIN = 30 * 60e3

/** The logs in a folder, with where they were in it. Names do for telling them apart from the rest. `lost` gets the ones that are there and cannot be opened. */
export async function listLogs(root: Folder, lost: string[] = []): Promise<{ file: File; path: string }[]> {
  const out: { file: File; path: string }[] = []
  const walk = async (at: Folder, path: string, deep: number) => {
    for await (const x of at.values()) {
      if (out.length >= MANY) throw new Error('There are more files in that folder than Pharos can follow. Pick the one with only the logs.')
      if (x.kind === 'directory') { if (deep < DEEP && !SKIP.has(x.name)) await walk(x, `${path}/${x.name}`, deep + 1) }
      // One that goes away while the folder is being read is simply not there.
      else if (LOG.test(x.name)) { const file = await x.getFile().catch((e: Error) => { if (e?.name !== 'NotFoundError') lost.push(`${path}/${x.name}`); return null }); if (file) out.push({ file, path: `${path}/${x.name}` }) }
    }
  }
  await walk(root, root.name, 0)
  return out
}

/** `asks`: the browser forgot the yes and only gives it back after a click. `trouble`: what the totals miss, or why they are still the ones from before. */
export const useFolders = create<{ names: string[]; asks: boolean; busy: string | null; trouble: string | null }>(() => ({ names: [], asks: false, busy: null, trouble: null }))
const kept = async () => (canFollow ? ((await takeFromDrawer(KEY).catch(() => null)) as Folder[] | null) ?? [] : [])

/** What the logs looked like when they were last counted, so a visit without news reads nothing. */
const SEEN = `${PREFIX}logs-seen`
/** Files that cannot be read and that somebody chose to do without. One that has changed since counts as new. */
const LEFT = `${PREFIX}logs-left`
const leftOut = (): string[] => { try { const x = JSON.parse(localStorage.getItem(LEFT) ?? '[]'); return Array.isArray(x) ? x : [] } catch { return [] } }
const some = (names: string[]) => (names.length > 2 ? `${names[0]} and ${names.length - 1} more files` : names.join(' and '))
const sum = (all: UsageBucket[] = []) => all.reduce((n, b) => n + tokensOf(b), 0)
/** Kept next to the totals: what each file held when they were made, so a file that lost something is noticed whatever the others gained. */
type Counted = NonNullable<ReturnType<typeof useBulk.getState>['imported']> & { each?: Record<string, number> }
let last = 0
/** Reads every followed folder and puts the totals in place of the old ones. `ask` is for a click, which may ask for a yes. */
export async function readFolders(ask: boolean) {
  const all = await kept()
  if (!all.length || useFolders.getState().busy) { useFolders.setState({ names: all.map((f) => f.name) }); return }
  let asks = false
  for (const f of all) if ((await (ask ? f.requestPermission({ mode: 'read' }) : f.queryPermission({ mode: 'read' })).catch(() => 'denied')) !== 'granted') asks = true
  useFolders.setState({ names: all.map((f) => f.name), asks })
  // Without one of them the totals would come out too small, so what is there stays.
  if (asks) return
  try {
    useFolders.setState({ busy: 'Looking for logs' })
    const lost: string[] = []
    const files = (await Promise.all(all.map((f) => listLogs(f, lost)))).flat()
    last = Date.now()
    const now = `${files.length} ${files.reduce((n, f) => n + f.file.size, 0)} ${files.reduce((n, f) => Math.max(n, f.file.lastModified), 0)}`
    if (!ask && !lost.length && now === localStorage.getItem(SEEN)) { useFolders.setState({ trouble: null }); return }
    const r = await readLogs(files, (n) => { if (n % 20 === 0) useFolders.setState({ busy: `Reading file ${n + 1} of ${files.length}` }) })
    if (!r) return
    const mark = (x: { path: string }) => `${x.path} ${files.find((f) => f.path === x.path)?.file.size ?? ''}`
    const had = useBulk.getState().imported as Counted | null
    const known = new Set(leftOut())
    // Other files in the folder are no logs at all, so nothing is missing without them. One that was counted before is a log, whatever it looks like now.
    const bad = [...lost.map((path) => ({ name: path.split('/').at(-1)!, path, why: 'Could not be opened' })), ...r.rejected.flatMap((x) => (!x.why.startsWith('Not a ') ? x : had?.each?.[x.path] || known.has(mark(x)) ? { ...x, why: 'Damaged' } : []))]
    const fresh = bad.filter((x) => !known.has(mark(x)))
    // A row that was cut off years ago is no reason to stop counting. A file that holds less than it did because of one is.
    const less = sum(r.buckets) < sum(had?.buckets)
    const torn = had?.each ? files.filter((f) => { const was = had.each![f.path], is = r.each[f.path]; return !!was && !!is && is.torn && is.tokens < was }).map((f) => f.file.name) : less ? r.torn : []
    if (had && (fresh.length || torn.length)) {
      const names = [...new Set([...fresh.map((x) => x.name), ...torn])]
      const rest = ask && r.replies > 0 && (await confirmBox({ title: `${names.length === 1 ? 'One file' : `${names.length} files`} could not be read in full`, body: `What could be read holds ${r.replies.toLocaleString()} ${r.replies === 1 ? 'reply' : 'replies'}. Using it replaces the totals you have now.`, code: [...fresh.map((x) => `${x.name}: ${x.why}`), ...torn.map((n) => `${n}: Some rows are damaged`)].join('\n'), yes: 'Use that' }))
      if (!rest) { recordActivity('Log import', 'Incomplete, kept previous totals'); useFolders.setState({ trouble: `${some(names)} could not be read, so these are still the totals from before.` }); return }
      localStorage.setItem(LEFT, JSON.stringify(bad.map(mark)))
    }
    useFolders.setState({ trouble: bad.length ? `${some(bad.map((x) => x.name))} could not be read and ${bad.length === 1 ? 'is' : 'are'} not in these totals.` : null })
    // With something missing it looks again next time.
    if (!bad.length) localStorage.setItem(SEEN, now)
    // A folder that has just been emptied does not wipe what was counted.
    if (!r.replies) { if (ask) toast(files.length ? 'There is no usage in those logs yet.' : 'There are no logs from Claude Code, Codex, Gemini CLI or Grok Build in there.'); return }
    const counted: Counted = { buckets: r.buckets, files: r.files, at: Date.now(), looseGrok: r.unverifiedGrokSessions, each: Object.fromEntries(Object.entries(r.each).map(([path, x]) => [path, x.tokens])) }
    useBulk.setState({ imported: counted })
    recordActivity('Log import', `${r.files} files read${bad.length ? ', some files skipped' : ''}`)
    if (ask) toast(`Read ${r.replies.toLocaleString()} ${r.replies === 1 ? 'reply' : 'replies'} from ${r.files} file${r.files === 1 ? '' : 's'}.`, 'good')
  } catch (e) { recordActivity('Log import', 'Could not read files'); useFolders.setState({ trouble: 'The logs could not be read this time, so nothing new was counted.' }); if (ask) toast((e as Error).message, 'bad') } finally { useFolders.setState({ busy: null }) }
}

export async function addFolder() {
  let f: Folder
  try { f = await pick!.call(globalThis, { id: 'logs', mode: 'read' }) } catch (e) { if ((e as Error).name !== 'AbortError') toast('Your browser did not open that folder.', 'bad'); return }
  const all = await kept()
  for (const x of all) if (await x.isSameEntry?.(f)) { void readFolders(true); return }
  try { await keepInDrawer(KEY, [...all, f]) } catch { toast('This browser cannot remember a folder.', 'bad'); return }
  await readFolders(true)
}

export async function forgetFolders() {
  localStorage.removeItem(SEEN); localStorage.removeItem(LEFT)
  if (canFollow) await keepInDrawer(KEY, null).catch(() => {})
  useFolders.setState({ names: [], asks: false, trouble: null })
}

/** Looks again at the start, and every half hour while somebody can see the page. Only the page that leads does this. */
export function followFolders() {
  if (!canFollow) return
  void readFolders(false)
  const look = () => { if (!document.hidden && useFolders.getState().names.length && Date.now() - last > AGAIN) void readFolders(false) }
  setInterval(look, 5 * 60e3)
  document.addEventListener('visibilitychange', look)
}
/** The other pages only need to know which folders there are. */
void kept().then((all) => { if (all.length) useFolders.setState({ names: all.map((f) => f.name) }) })
