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

/** When each picture that nothing goes by was first found like that. It is in the drawer too, so every window goes by the same. */
const LOOSE = 'loose'
const DAY = 86400e3
const SOON = 5 * 60e3
let looked = -Infinity
/** Whether there is any picture at all, so that nothing is opened or read for somebody who has none. */
let some = true
/**
 * Throws away pictures that nothing has gone by for a day. Every window looks, and one that still has a picture in use,
 * even if only to undo something, takes it off the list. A computer that slept leaves windows no time for that, so nothing
 * goes unless this window saw the same a few minutes before. True when it is worth looking again in a few minutes.
 */
export async function lookOver(used: () => Set<string>, now = Date.now()): Promise<boolean> {
  if (!some && !used().size) return false
  const again = now - looked < SOON * 2
  looked = now
  const db = await open()
  let more = false
  try {
    await new Promise<void>((ok, no) => {
      const tx = db.transaction('files', 'readwrite')
      const s = tx.objectStore('files')
      const [keys, was] = [s.getAllKeys(), s.get(LOOSE)]
      was.onsuccess = () => {
        const all = (keys.result as unknown[]).flatMap((k) => (typeof k === 'string' && k.startsWith('picture:') ? k.slice(8) : []))
        some = all.length > 0
        const old = (was.result ?? {}) as Record<string, number>
        const keep = used()
        const next: Record<string, number> = {}
        for (const id of all) {
          if (keep.has(id)) continue
          // A clock that was set back starts the day over.
          const since = Math.min(old[id] ?? now, now)
          if (now - since <= DAY) next[id] = since
          else if (again) s.delete(key(id))
          else { next[id] = since; more = true }
        }
        if (JSON.stringify(next) !== JSON.stringify(old)) s.put(next, LOOSE)
      }
      tx.oncomplete = () => ok()
      tx.onabort = () => no(tx.error)
    })
  } finally { db.close() }
  return more
}
/** Looks soon after the start and then every hour. */
export function lookAfter(used: () => Set<string>) {
  const look = () => void lookOver(used).then((more) => { if (more) setTimeout(look, SOON) }).catch(() => {})
  setTimeout(look, 15e3)
  setInterval(look, 3600e3)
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
  some = true
  try { await files('readwrite', (s) => s.put(out, key(id))) } catch (e) { throw (e as DOMException | null)?.name === 'QuotaExceededError' ? new Error('There is no room left for that picture.') : e }
}

/** Anything else that only this drawer can hold, like a folder the person picked. The name may not start with "picture:" or be "loose". */
export const keepInDrawer = (name: string, v: unknown): Promise<unknown> => files<unknown>('readwrite', (s) => (v === null ? s.delete(name) : s.put(v, name)) as IDBRequest<unknown>)
export const takeFromDrawer = async (name: string): Promise<unknown> => (await files<unknown>('readonly', (s) => s.get(name))) ?? null
