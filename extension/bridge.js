const allowed = () => window === top && location.href.startsWith('https://cardin-ia.github.io/pharos/')
let ready = false
const pending = new Map()
window.addEventListener('message', event => {
  if (!allowed() || event.source !== window || event.origin !== location.origin) return
  const msg = event.data
  if (msg === 'pharos.ready.v1' && !ready) {
    ready = true
    chrome.runtime.sendMessage('ready')
  }
  if (msg?.type === 'pharos.saved.v1') pending.get(msg.id)?.(msg.id)
})
chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  if (!allowed() || !ready || sender.id !== chrome.runtime.id) return
  if (msg === 'ready?') { reply(true); return }
  if (msg?.type !== 'pharos.capture.v1' || typeof msg.id !== 'string') return
  const timeout = setTimeout(() => pending.get(msg.id)?.(null), 10000)
  pending.set(msg.id, result => {
    clearTimeout(timeout)
    pending.delete(msg.id)
    reply(result)
  })
  window.postMessage(msg, location.origin)
  return true
})
if (allowed()) window.postMessage('pharos.probe.v1', location.origin)
