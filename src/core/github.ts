import type { GitHubData, GitHubItem } from '../platform/types'
import { localDay } from './tokens/collector'

const VERBS: Record<string, (e: any) => { title: string; type: string; url?: string } | null> = {
  PushEvent: (e) => ({ title: `Pushed to ${String(e.payload.ref ?? '').replace('refs/heads/', '')}`, type: 'push', url: e.payload.head ? `https://github.com/${e.repo.name}/commit/${e.payload.head}` : undefined }),
  PullRequestEvent: (e) => ({ title: `${cap(e.payload.action)} pull request #${e.payload.number ?? e.payload.pull_request?.number}`, type: 'pr', url: `https://github.com/${e.repo.name}/pull/${e.payload.number ?? e.payload.pull_request?.number}` }),
  PullRequestReviewEvent: (e) => ({ title: `Reviewed pull request #${e.payload.pull_request?.number}`, type: 'review', url: `https://github.com/${e.repo.name}/pull/${e.payload.pull_request?.number}` }),
  IssuesEvent: (e) => ({ title: `${cap(e.payload.action)} issue: ${e.payload.issue?.title ?? ''}`, type: 'issue', url: e.payload.issue?.html_url }),
  IssueCommentEvent: (e) => ({ title: `Commented on: ${e.payload.issue?.title ?? ''}`, type: 'comment', url: e.payload.comment?.html_url }),
  CreateEvent: (e) => ({ title: `Created ${e.payload.ref_type}${e.payload.ref ? ` ${e.payload.ref}` : ''}`, type: 'create' }),
  ReleaseEvent: (e) => ({ title: `Released ${e.payload.release?.tag_name ?? ''}`, type: 'release', url: e.payload.release?.html_url }),
  WatchEvent: () => ({ title: 'Starred', type: 'star' }),
  ForkEvent: () => ({ title: 'Forked', type: 'fork' }),
}
const webUrl = (n: any) => {
  const m = String(n.subject?.url ?? '').match(/repos\/(.+?)\/(pulls|issues)\/(\d+)$/)
  return m ? `https://github.com/${m[1]}/${m[2] === 'pulls' ? 'pull' : 'issues'}/${m[3]}` : (n.repository?.html_url ?? 'https://github.com/notifications')
}
const cap = (s?: string) => (s ? s[0]!.toUpperCase() + s.slice(1) : '')

/** Public activity works with just a username. A token adds private activity and the unread count. */
export async function fetchGitHub(user: string, token: string | null, f: typeof fetch = fetch): Promise<GitHubData> {
  const headers: Record<string, string> = { accept: 'application/vnd.github+json' }
  if (token) headers.authorization = `Bearer ${token}`
  const get = async (path: string) => {
    const r = await f(`https://api.github.com${path}`, { headers, signal: AbortSignal.timeout(20_000) })
    if (r.status === 401) throw new Error('GitHub did not accept that token.')
    if (r.status === 403 || r.status === 429) throw new Error('GitHub is rate limiting. Add a token in Settings or wait a bit.')
    if (r.status === 404) throw new Error('GitHub has no user with that name.')
    if (!r.ok) throw new Error(`GitHub answered ${r.status}.`)
    return r.json()
  }
  const login = token ? ((await get('/user')).login as string) : user.trim()
  if (!login) throw new Error('Add a GitHub username or token in Settings.')
  const since = Date.now() - 28 * 86400e3
  /** Three pages is as far back as GitHub goes for events. Stops early once the page covers the 28 days shown. */
  const pages = async (path: string, size: number, enough: (last: any) => boolean) => {
    const all: any[] = []
    for (let p = 1; p <= 3; p++) {
      const got = await get(`${path}?per_page=${size}&page=${p}`)
      if (!Array.isArray(got)) return { all, more: false }
      all.push(...got)
      if (got.length < size || enough(got.at(-1))) return { all, more: false }
    }
    return { all, more: true }
  }
  const [{ all: events, more: partial }, unreads] = await Promise.all([
    pages(`/users/${encodeURIComponent(login)}/events`, 100, (e) => Date.parse(e?.created_at) < since),
    token ? pages('/notifications', 50, () => false).catch(() => null) : null,
  ])
  const notes = unreads?.all ?? null
  const items: GitHubItem[] = []
  const counts = new Map<string, number>()
  for (const e of events) {
    const at = Date.parse(e.created_at)
    counts.set(localDay(at), (counts.get(localDay(at)) ?? 0) + 1)
    const v = VERBS[e.type]?.(e)
    if (v) items.push({ id: e.id, title: v.title, type: v.type, repo: e.repo.name, at, url: v.url ?? `https://github.com/${e.repo.name}` })
  }
  const days = Array.from({ length: 28 }, (_, i) => {
    const d = new Date()
    d.setDate(d.getDate() - 27 + i)
    const day = localDay(d.getTime())
    return { day, count: counts.get(day) ?? 0 }
  })
  return {
    login, items: items.slice(0, 40), days, partial, unread: notes ? notes.length : null, unreadMore: !!unreads?.more,
    notices: (notes ?? []).map((n: any) => ({ id: `${n.id}:${n.updated_at}`, title: n.subject?.title ?? 'Update', repo: n.repository?.full_name ?? '', reason: String(n.reason ?? '').replace(/_/g, ' '), url: webUrl(n) })),
  }
}
