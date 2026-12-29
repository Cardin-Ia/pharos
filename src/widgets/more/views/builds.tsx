import { Check, CircleSlash, LoaderCircle, X } from 'lucide-react'
import type { Build, BuildData } from '../../../connect/sources/builds'
import { platform } from '../../../platform'
import { ago, useNow } from '../../../ui/kit'
import { LinkView } from '../../link'
import { useMine } from '../../options'
import { options } from '../builds'

const LOOK = { ok: [Check, 'Passed'], failed: [X, 'Failed'], running: [LoaderCircle, 'Running'], stopped: [CircleSlash, 'Stopped'], skipped: [CircleSlash, 'Skipped'] } as const
const took = (ms: number) => (ms < 60e3 ? `${Math.round(ms / 1000)} s` : `${Math.floor(ms / 60e3)} min${ms < 600e3 ? ` ${Math.round((ms % 60e3) / 1000)} s` : ''}`)

export default function Builds() {
  const o = useMine(options)
  const now = useNow(15e3)
  return (
    <LinkView<BuildData> source="builds" say="Your builds go here">{([x]) => {
      const all = x!.data.builds
      const list = all.filter((b) => !o.bad || b.state === 'failed' || b.state === 'running')
      const many = new Set(all.map((b) => b.repo)).size > 1
      const line = (b: Build) => [many ? b.repo : '', b.branch, b.state === 'running' ? `started ${ago(b.at, now)}` : ago(b.at, now), b.took ? `took ${took(b.took)}` : ''].filter(Boolean).join(' · ')
      if (!list.length) return <p className="quiet">{all.length ? 'Nothing is failing.' : 'No workflow has run here yet.'}</p>
      return <ul className="lines builds">{list.map((b) => { const [I, word] = LOOK[b.state]; return (
        <li key={b.id}><button type="button" disabled={!b.url} onClick={() => b.url && platform.openUrl(b.url)}><i className={`bd ${b.state}`}><I size={15} strokeWidth={2.6} aria-hidden /></i>
          <span><b>{b.name} <em>{word}</em></b><small>{line(b)}</small>{o.title && b.title && <small>{b.title}</small>}</span></button></li>) })}</ul>
    }}</LinkView>
  )
}
