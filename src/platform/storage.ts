/** Demo data lives under its own prefix, so it can never mix with real data. */
const FLAG = 'pharos:demo'
export const isDemo = (() => {
  try { return localStorage.getItem(FLAG) === '1' } catch { return false }
})()
export const PREFIX = isDemo ? 'pharos-demo:' : 'pharos:'

export function setDemo(on: boolean) {
  if (on) localStorage.setItem(FLAG, '1')
  else {
    localStorage.removeItem(FLAG)
    for (const k of Object.keys(localStorage)) if (k.startsWith('pharos-demo:')) localStorage.removeItem(k)
    globalThis.indexedDB?.deleteDatabase('pharos-demo:media')
  }
  location.reload()
}
