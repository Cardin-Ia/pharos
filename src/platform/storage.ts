/** Demo data lives under its own prefix, so it can never mix with real data. */
const FLAG = 'pharos:demo'
export const isDemo = (() => {
  try { return localStorage.getItem(FLAG) === '1' } catch { return false }
})()
export const PREFIX = isDemo ? 'pharos-demo:' : 'pharos:'

/** Opens this part of Settings after the page has loaded again. */
export const OPEN_NEXT = 'pharos:open'
export async function setDemo(on: boolean, then?: string) {
  if (then) sessionStorage.setItem(OPEN_NEXT, then)
  if (on) localStorage.setItem(FLAG, '1')
  else {
    localStorage.removeItem(FLAG)
    for (const k of Object.keys(localStorage)) if (k.startsWith('pharos-demo:')) localStorage.removeItem(k)
    await Promise.all(['pharos-demo:state', 'pharos-demo:media', 'pharos-demo:backups'].map((name) => new Promise<void>((done) => {
      const r = indexedDB.deleteDatabase(name)
      // Another tab still showing the demo holds it open. It goes as soon as that tab closes.
      r.onsuccess = r.onerror = r.onblocked = () => done()
    })))
  }
  location.reload()
}
