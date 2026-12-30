import { settled, unsaved } from '../store/persist'
import { keep } from '../store/things'
import { saveCapture } from '../ui/save'
import { isDemo } from './storage'

type Capture = { type: 'pharos.capture.v1'; id: string } & (
  | { kind: 'focus'; minutes: number }
  | { kind: 'task' | 'note' | 'link'; text: string; url: string }
)

export function validCapture(value: unknown): value is Capture {
  if (!value || typeof value !== 'object' || Object.getPrototypeOf(value) !== Object.prototype) return false
  const m = value as Record<string, unknown>
  if (m.type !== 'pharos.capture.v1' || typeof m.id !== 'string' ||
    !/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(m.id)) return false
  const size = Object.keys(m).length
  if (m.kind === 'focus') return size === 4 && typeof m.minutes === 'number' &&
    Number.isInteger(m.minutes) && m.minutes >= 1 && m.minutes <= 1440
  if (size !== 5 || (m.kind !== 'task' && m.kind !== 'note' && m.kind !== 'link') ||
    typeof m.text !== 'string' || !m.text.trim() || m.text.length > 16000 ||
    typeof m.url !== 'string' || m.url.length > 4096 || !/^https?:\/\/[^\s\\]+$/i.test(m.url)) return false
  try {
    const url = new URL(m.url)
    return !url.username && !url.password
  } catch { return false }
}

export function listenForExtension() {
  const allowed = () => !isDemo && window === top && location.href.startsWith('https://cardin-ia.github.io/pharos/')
  if (!allowed()) return
  const announce = () => window.postMessage('pharos.ready.v1', location.origin)
  const seen = new Set<string>()
  window.addEventListener('message', async event => {
    if (!allowed() || event.source !== window || event.origin !== location.origin) return
    const m: unknown = event.data
    if (m === 'pharos.probe.v1') return announce()
    if (!validCapture(m)) return
    if (!seen.has(m.id)) {
      if (m.kind === 'focus') saveCapture({ kind: 'timer', minutes: m.minutes, work: true })
      else if (m.kind === 'link') keep('clips', { id: m.id, kind: 'link', text: m.url, at: Date.now() }, true)
      else {
        const text = m.text === m.url ? m.url : m.text + '\n' + m.url
        if (m.kind === 'task') saveCapture({ kind: 'task', title: text })
        else saveCapture({ kind: 'note', text })
      }
      seen.add(m.id)
      if (seen.size > 1024) seen.delete(seen.values().next().value!)
    }
    await settled()
    if (!unsaved() && allowed()) window.postMessage({ type: 'pharos.saved.v1', id: m.id }, location.origin)
  })
  announce()
}
