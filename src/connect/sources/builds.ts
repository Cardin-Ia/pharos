import { safeUrl } from '../../core/notify'
import { onOff, text } from '../../core/options'
import { refuse, waitOf } from '../gate'
import { odd, source, Trouble } from '../types'

export interface Build { id: string; repo: string; name: string; state: 'ok' | 'failed' | 'running' | 'stopped' | 'skipped'; at: number; took: number | null; branch: string; title: string; url?: string; /** The run before this one failed. */ again?: boolean }
export interface BuildData { builds: Build[]; empty: string[] }
const STATE: Record<string, Build['state']> = { success: 'ok', neutral: 'skipped', skipped: 'skipped', failure: 'failed', timed_out: 'failed', startup_failure: 'failed', cancelled: 'stopped', action_required: 'stopped', stale: 'stopped' }

const namesIn = (v: unknown) => [...new Set(String(v).split(/[\s,]+/).map((r) => r.replace(/^https?:\/\/github\.com\//i, '').replace(/(\.git)?\/*$/, '')).filter(Boolean))].slice(0, 10)

export default source<BuildData>({
  id: 'builds', name: 'GitHub builds', about: 'How the last run of each workflow went, for the repositories you name.', group: 'Code', icon: 'hammer', web: true,
  steps: [{ text: 'Public repositories need no token, but GitHub then allows 60 questions an hour from your network.' }, { text: 'For private ones, make a fine-grained token that can read Actions on just those repositories.', url: 'https://github.com/settings/personal-access-tokens/new' }],
  fields: { repos: text('Repositories', 400, 'owner/name, owner/other', 'With commas between them, ten at most.'), branch: text('Only this branch', 80, 'main'), fixed: onOff('Signal when it works again', true) },
  needs: ['repos'],
  keys: { token: { name: 'GitHub token', optional: true } },
  hosts: () => ['api.github.com'],
  every: 3 * 60e3,
  // Without a token GitHub answers 60 times an hour. Two thirds of that are for this, the rest for what else asks.
  pace: (set, keys) => (keys.includes('token') ? 3 : Math.max(3, namesIn(set.repos).length * 1.5)) * 60e3,
  async load(io) {
    const repos = namesIn(io.set.repos)
    const bad = repos.find((r) => !/^[\w.-]+\/[\w.-]+$/.test(r))
    if (bad || !repos.length) throw new Trouble(`${bad ? `"${bad}" is not a repository. ` : ''}Write them like owner/name.`)
    const branch = String(io.set.branch).trim()
    const empty: string[] = []
    const all = await Promise.all(repos.map(async (repo) => {
      const a = await io.ask({ url: `https://api.github.com/repos/${repo}/actions/runs?per_page=30${branch ? `&branch=${encodeURIComponent(branch)}` : ''}`, headers: { Accept: 'application/vnd.github+json', ...(io.has('token') && { Authorization: 'Bearer {{token}}' }) } })
      if (a.status === 404) throw new Trouble(`GitHub does not show ${repo}. Check the name, or add a token when it is private.`)
      if ((a.status === 403 || a.status === 429) && !io.has('token')) throw new Trouble('GitHub has had enough questions for this hour. A token raises the limit.', waitOf(a, io.now) || 20 * 60e3)
      if (a.status > 299) throw refuse('GitHub', a, io.now)
      const newest = new Map<string, Build>()
      const runs = JSON.parse(a.text)?.workflow_runs
      if (!Array.isArray(runs)) throw odd('GitHub')
      for (const r of runs) {
        const key = `${r.workflow_id}:${r.head_branch}`
        const later = newest.get(key)
        const how = r.status === 'completed' ? (STATE[r.conclusion] ?? 'stopped') : 'running'
        // A run that was skipped says nothing about whether it works. The one before it does.
        if (later && (later.state !== 'skipped' || how === 'skipped')) { if (how === 'ok' || how === 'failed') later.again ??= how === 'failed'; continue }
        const from = Date.parse(r.run_started_at ?? r.created_at); const to = Date.parse(r.updated_at); const done = r.status === 'completed'
        newest.set(key, { id: String(r.id), repo, name: String(r.name ?? 'Build'), state: how, at: from, took: done && to > from ? to - from : null, branch: String(r.head_branch ?? ''), title: String(r.display_title ?? ''), url: safeUrl(r.html_url) })
      }
      if (!newest.size) empty.push(repo)
      return [...newest.values()]
    }))
    return { builds: all.flat().sort((a, b) => b.at - a.at), empty }
  },
  found: (d) => (d.builds.length ? `Found ${d.builds.length} workflow${d.builds.length === 1 ? '' : 's'}` : 'It answers, but nothing has run there yet'),
  news: (d, set) => d.builds.filter((b) => b.state === 'failed' || (b.state === 'ok' && b.again && set.fixed)).map((b) => (b.state === 'failed'
    ? { id: `${b.id}:failed`, title: `${b.name} failed on ${b.branch}`, body: `${b.repo}. ${b.title}`, url: b.url, kind: 'code' as const, priority: 'high' as const }
    : { id: `${b.id}:ok`, title: `${b.name} works again on ${b.branch}`, body: `${b.repo}. ${b.title}`, url: b.url, kind: 'code' as const, priority: 'low' as const })),
  facts: (d) => d.builds.filter((b) => b.state === 'failed').slice(0, 3).map((b) => ({ id: b.id, weight: 8, text: `${b.name} failed on ${b.branch} in ${b.repo.split('/')[1]}.`, url: b.url })),
  demo: (now) => ({ empty: [], builds: ([['Build', 'ok', 0.4, 212], ['Tests', 'running', 0.05, 0], ['Deploy', 'failed', 3, 48], ['Lint', 'ok', 5, 31]] as const).map(([name, state, h, s], i) => ({ id: `d${i}`, repo: 'you/harbor', name, state, at: now - h * 3600e3, took: s ? s * 1000 : null, branch: 'main', title: 'Light the lamp' })) }),
})
