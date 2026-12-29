import { PREFIX } from '../platform/storage'

/** Pictures of the photo frame and the clipboard shelf. They share the drawer of the background picture, so erasing takes them along. */
const open = () => new Promise<IDBDatabase>((ok, no) => {
  const r = indexedDB.open(`${PREFIX}media`, 1)
  r.onupgradeneeded = () => r.result.createObjectStore('files')
  r.onsuccess = () => ok(r.result)
  r.onerror = () => no(r.error)
})
async function files<T>(mode: IDBTransactionMode, job: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open()
  try { return await new Promise<T>((ok, no) => { const tx = db.transaction('files', mode); const r = job(tx.objectStore('files')); tx.oncomplete = () => ok(r.result); tx.onabort = () => no(tx.error) }) } finally { db.close() }
}
const key = (id: string) => `picture:${id}`
export const getPicture = async (id: string): Promise<Blob | null> => (await files<Blob | undefined>('readonly', (s) => s.get(key(id)))) ?? null

let swept = false
/**
 * Throws away pictures that nothing goes by any more. It looks twice with a minute in between, so one that is just coming
 * in, or that comes back with Undo, is never lost.
 */
export function sweep(used: () => Set<string>) {
  if (swept) return
  swept = true
  const loose = async () => { const keep = used(); return ((await files('readonly', (s) => s.getAllKeys())) as unknown[]).filter((k): k is string => typeof k === 'string' && k.startsWith('picture:') && !keep.has(k.slice(8))) }
  void loose().then((first) => { if (first.length) setTimeout(() => void loose().then((now) => Promise.all(now.filter((k) => first.includes(k)).map((k) => files('readwrite', (s) => s.delete(k))))).catch(() => {}), 60e3) }).catch(() => {})
}

const MOST = 1920
/** Keeps a picture, made smaller when it is bigger than any screen here needs. Throws when it is not one. */
export async function putPicture(id: string, file: Blob): Promise<void> {
  if (!/^image\/(?!svg)/.test(file.type)) throw new Error('That is not a picture Pharos can show.')
  let bmp: ImageBitmap
  try { bmp = await createImageBitmap(file) } catch { throw new Error('That picture could not be read.') }
  let out: Blob = file
  const scale = Math.min(1, MOST / Math.max(bmp.width, bmp.height))
  if (scale < 1 || file.size > 1.5e6) {
    const c = new OffscreenCanvas(Math.max(1, Math.round(bmp.width * scale)), Math.max(1, Math.round(bmp.height * scale)))
    c.getContext('2d')!.drawImage(bmp, 0, 0, c.width, c.height)
    // A moving picture or one with see-through parts that is small stays as it is.
    const small = await c.convertToBlob({ type: 'image/webp', quality: 0.86 })
    if (small.size < file.size) out = small
  }
  bmp.close()
  try { await files('readwrite', (s) => s.put(out, key(id))) } catch (e) { throw (e as DOMException | null)?.name === 'QuotaExceededError' ? new Error('There is no room left for that picture.') : e }
}

/** Anything else that only this drawer can hold, like a folder the person picked. The name may not start with "picture:". */
export const keepInDrawer = (name: string, v: unknown): Promise<unknown> => files<unknown>('readwrite', (s) => (v === null ? s.delete(name) : s.put(v, name)) as IDBRequest<unknown>)
export const takeFromDrawer = async (name: string): Promise<unknown> => (await files<unknown>('readonly', (s) => s.get(name))) ?? null
