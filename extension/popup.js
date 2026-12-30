const field = document.querySelector('textarea')
const status = document.querySelector('output')
chrome.tabs.query({ active: true, currentWindow: true }).then(([tab]) => {
  const url = tab.url || ''
  document.querySelector('#address').textContent = url
  field.value = (tab.title || url).slice(0, field.maxLength)
  field.select()
  for (const button of document.querySelectorAll('button')) button.onclick = async () => {
    const kind = button.dataset.kind
    const text = field.value.trim()
    const item = kind === 'focus' ? { kind, minutes: document.querySelector('input').valueAsNumber }
      : { kind, text, url: kind === 'link' && text !== tab.title && /^https?:\/\/\S+$/i.test(text) ? text : url }
    try {
      const queued = await chrome.runtime.sendMessage(item)
      if (queued === null) throw new Error()
      status.value = queued ? 'Queued for delivery to Pharos.' : 'Check the text, web address or minutes.'
    } catch { status.value = 'Could not queue. Check extension storage.' }
  }
})
