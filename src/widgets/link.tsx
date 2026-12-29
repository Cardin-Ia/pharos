import type { ReactNode } from 'react'
import { SOURCES } from '../connect'
import { loadLink, useLinked, type Linked } from '../engine/links'
import { caps } from '../platform'
import { ui } from '../store/ui'
import { Button, Empty } from '../ui/kit'

/**
 * What a widget of a connection shows until there is something to show: an invitation when nothing is connected, a wait,
 * or the plain reason when it fails. An older copy stays up with a note. The drawing part only ever gets real answers.
 */
export function LinkView<D>({ source, only, say, children }: { source: string; only?: string; /** What connecting brings, as a title. */ say: string; children: (all: { data: D; link: Linked<D>['link']; name: string }[]) => ReactNode }) {
  const s = SOURCES[source]!
  const all = useLinked<D>(source, only)
  const open = () => ui({ connect: { source, link: all[0]?.link.id } })
  if (!all.length) return <Empty title={say} action={<Button small onClick={open}>{s.web === true || caps.desktop ? 'Connect' : 'See why'}</Button>}>{s.web === true || caps.desktop ? s.about : `${s.name} cannot be read from a browser.`}</Empty>
  const have = all.filter((x) => x.feed.data !== null)
  const bad = all.find((x) => x.feed.error)
  const part = !bad && all.find((x) => x.feed.note)
  if (!have.length) return bad
    ? <Empty title="No data right now" action={<span className="btn-line"><Button small onClick={() => all.forEach((x) => void loadLink(x.link.id, true))}>Try again</Button><Button small onClick={open}>Open {s.name}</Button></span>}>{bad.feed.error}</Empty>
    : <div className="loading" role="status" aria-label="Loading"><i /><i /><i /></div>
  return <>{part && <p className="stale" title={part.feed.note!}>{part.name}: {part.feed.note}</p>}{bad && <p className="stale" title={bad.feed.error!}>{bad.name}: {bad.feed.error}{bad.feed.data !== null && ` Showing the copy from ${new Date(bad.feed.okAt).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}.`}</p>}{children(have.map((x) => ({ data: x.feed.data as D, link: x.link, name: x.name })))}</>
}
