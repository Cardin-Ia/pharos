import { PREFIX } from '../platform/storage'
/** Your own background file, kept in this browser's IndexedDB. */
const open = () => new Promise<IDBDatabase>((ok, no) => {
  const r = indexedDB.open(`${PREFIX}media`, 1)
  r.onupgradeneeded = () => r.result.createObjectStore('files')
  r.onsuccess = () => ok(r.result)
  r.onerror = () => no(r.error)
})
export async function putMedia(id: 'image' | 'video', file: Blob) {
  const db = await open()
  await new Promise<void>((ok, no) => { const t = db.transaction('files', 'readwrite'); t.objectStore('files').put(file, id); t.oncomplete = () => ok(); t.onerror = () => no(t.error) })
  db.close()
}
export async function getMedia(id: 'image' | 'video'): Promise<Blob | null> {
  const db = await open()
  const f = await new Promise<Blob | null>((ok, no) => { const r = db.transaction('files').objectStore('files').get(id); r.onsuccess = () => ok(r.result ?? null); r.onerror = () => no(r.error) })
  db.close()
  return f
}
export const dropMedia = () => new Promise<void>((ok) => {
  if (!globalThis.indexedDB) { ok(); return }
  const r = indexedDB.deleteDatabase(`${PREFIX}media`)
  // "blocked" means another window still has it open. It goes as soon as that window lets go.
  r.onsuccess = r.onerror = r.onblocked = () => ok()
})
