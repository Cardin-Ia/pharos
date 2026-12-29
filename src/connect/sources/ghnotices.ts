import { byDay } from '../calendar'
import { refuse, waitOf } from '../gate'
import { odd, source, Trouble } from '../types'

interface Notice { id: string; title: string; repo: string; reason: string; url: string; at: number }
interface Inbox { notices: Notice[]; modified?: string; interval?: number; more?: boolean }
const inbox = 'https://github.com/notifications'
const count = (n: number) => n + (n === 1 ? ' unread notification' : ' unread notifications')

/** Subject URLs lead to JSON. Build the browser address only for paths we recognise. */
function page(repo: string, subject: any) {
  if (!/^[\w.-]+\/[\w.-]+$/.test(repo)) return inbox
  const root = 'https://github.com/' + repo
  const api = 'https://api.github.com/repos/' + repo + '/'
  if (typeof subject.html_url === 'string' && subject.html_url.startsWith(root + '/')) return subject.html_url
  const path = String(subject.url ?? '')
  if (path.startsWith(api)) {
    const tail = path.slice(api.length)
    const pull = /^pulls\/(\d+)$/.exec(tail)
    if (pull) return root + '/pull/' + pull[1]
    if (subject.type === 'PullRequest' && /^issues\/\d+$/.test(tail)) return root + '/pull/' + tail.slice(7)
    if (/^(issues|discussions|actions\/runs)\/\d+$/.test(tail)) return root + '/' + tail
    if (/^commits\/[a-f\d]+$/i.test(tail)) return root + '/' + tail.replace('commits/', 'commit/')
    if (/^releases\/\d+$/.test(tail)) return root + '/releases'
  }
  if (subject.type === 'CheckSuite') return root + '/actions'
  return inbox + '?query=' + encodeURIComponent('repo:' + repo)
}

export default source<Inbox>({
  id: 'ghnotices', name: 'GitHub notifications', icon: 'bell', group: 'Code', web: true,
  about: 'Unread GitHub threads, their repositories and why you were notified.',
  steps: [
    { text: 'In GitHub, open Settings, Developer settings, Personal access tokens, Tokens (classic).', url: 'https://github.com/settings/tokens' },
    { text: 'Click Generate new token, then Generate new token (classic). Confirm your identity if asked. Enter Pharos under Note and choose an expiration date.' },
    { text: 'Select only notifications. Click Generate token. Copy the token now and paste it here. Fine-grained tokens do not work for this.' },
  ],
  note: 'This permission also allows marking notifications as read. Pharos only reads them. Not tried with a real account.',
  fields: {}, keys: { token: { name: 'GitHub token' } }, hosts: () => ['api.github.com'], every: 120_000,
  async load(io) {
    const had = io.had as Inbox | null
    const notices = new Map<string, Notice>()
    let modified, interval = 0, more = false
    for (let p = 1; p <= 5; p++) {
      const headers: Record<string, string> = { Authorization: 'Bearer {{token}}', Accept: 'application/vnd.github+json' }
      if (p === 1 && had?.modified) headers['If-Modified-Since'] = had.modified
      const a = await io.ask({ url: 'https://api.github.com/notifications?all=false&per_page=100&page=' + p, headers })
      const wait = Number(a.headers['x-poll-interval'])
      if (Number.isFinite(wait) && wait > 0) interval = Math.max(interval, wait * 1000)
      if (p === 1) {
        modified = a.headers['last-modified']
        if (a.status === 304 && had) return { ...had, interval: interval || had.interval, modified: modified || had.modified }
      }
      if (a.status === 403) throw new Trouble('Check the notifications scope on your classic token. GitHub may also be limiting requests.', waitOf(a, io.now) || interval)
      if (a.status !== 200) throw refuse('GitHub', a, io.now)
      const items = JSON.parse(a.text)
      if (!Array.isArray(items)) throw odd('GitHub')
      for (const n of items) {
        if (!n.unread) continue
        const repo = n.repository?.full_name
        const at = Date.parse(n.updated_at)
        if (!repo || !n.id || !n.subject || !Number.isFinite(at)) throw odd('GitHub')
        notices.set(n.id, { id: n.id + ':' + n.updated_at, title: String(n.subject.title || 'Update'), reason: String(n.reason || 'update').replaceAll('_', ' '), repo, at, url: page(repo, n.subject) })
      }
      more = a.headers.link ? /rel="next"/.test(a.headers.link) : items.length === 100
      if (!more) break
    }
    return { notices: [...notices.values()], modified, interval, more }
  },
  found: (d) => count(d.notices.length) + (d.more ? '. Only the first 5 pages are shown.' : ''),
  news: (d) => d.notices.map((n) => ({ id: n.id, title: n.title, body: n.repo + ' · ' + n.reason, url: n.url, kind: 'code', priority: /review|mention|assign/.test(n.reason) ? 'high' : 'normal' })),
  facts: (d) => d.notices.slice(0, 3).map((n) => ({ id: n.id, text: `${n.repo} · ${n.reason} · ${n.title}`, weight: 6, url: n.url })),
  counts: (d) => [{ name: 'Unread by last update', days: byDay(d.notices.map((n) => n.at)), unit: count }],
  demo: (now) => ({ notices: [{ id: 'demo', title: 'Improve tide forecasts', reason: 'review requested', repo: 'you/harbor', url: inbox, at: now }] }),
})
