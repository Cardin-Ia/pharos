chrome.runtime.onInstalled.addListener(() => {
  for (const kind of ['task', 'note', 'link']) {
    chrome.contextMenus.create({ id: kind, title: 'Pharos • Save as ' + (kind === 'link' ? 'shelf link' : kind),
      contexts: ['selection', 'page', 'link'], documentUrlPatterns: ['https://*/*', 'http://*/*'] })
  }
})

function valid(item) {
  if (item.kind === 'focus') return Number.isInteger(item.minutes) && item.minutes > 0 && item.minutes <= 1440
  if (!['task', 'note', 'link'].includes(item.kind) || !item.text.trim() || item.text.length > 16000) return false
  try {
    const u = new URL(item.url)
    return /^https?:\/\/[^\s\\]+$/i.test(item.url) && !u.username && !u.password && item.url.length <= 4096
  } catch { return false }
}

// Each capture owns a storage key so simultaneous saves cannot overwrite one another.
async function enqueue(item) {
  if (!valid(item)) return false
  const id = crypto.randomUUID()
  await chrome.storage.local.set({ [id]: { type: 'pharos.capture.v1', id, ...item, queued: Date.now() } })
  flush()
  return true
}

let tail = Promise.resolve()
function flush() {
  tail = tail.then(async () => {
    const items = Object.values(await chrome.storage.local.get(null)).sort((a, b) => a.queued - b.queued)
    if (!items.length) return
    // Probe with no page data. Only the statically matched bridge can respond.
    for (const tab of await chrome.tabs.query({})) {
      const send = msg => chrome.tabs.sendMessage(tab.id, msg, { frameId: 0 }).catch(() => null)
      if (await send('ready?') !== true) continue
      for (const { queued, ...item } of items) {
        if (await send(item) !== item.id) return
        await chrome.storage.local.remove(item.id)
      }
      return
    }
  }).catch(() => chrome.action.setBadgeText({ text: '!' }))
}
chrome.runtime.onMessage.addListener((item, sender, reply) => {
  if (sender.id !== chrome.runtime.id) return
  if (sender.tab) {
    if (item === 'ready' && sender.frameId === 0 && sender.url.startsWith('https://cardin-ia.github.io/pharos/')) flush()
    return
  }
  if (sender.url !== chrome.runtime.getURL('popup.html')) return
  enqueue(item).then(reply, () => reply(null))
  return true
})
chrome.contextMenus.onClicked.addListener((info, tab) => {
  const text = (info.selectionText || tab.title || info.pageUrl).trim().slice(0, 16000)
  const url = info.menuItemId === 'link' && info.selectionText && /^https?:\/\/\S+$/i.test(text) ? text : info.linkUrl || info.pageUrl
  enqueue({ kind: info.menuItemId, text, url }).then(ok => {
    chrome.action.setBadgeText({ text: ok ? '' : '!' })
  }, () => chrome.action.setBadgeText({ text: '!' }))
})
