import type { ReactNode } from 'react'
import type { Feed } from '../store/live'
import { Button, DesktopBadge, Empty } from '../ui/kit'
import { openSettings } from '../store/ui'
import { refresh } from '../engine/feeds'
import type { FeedName } from '../store/live'

/** Shows a feed, or says plainly why there is nothing to show. Old data stays up with a note if a refresh fails. */
export function FeedView<T>({ feed, name, connect, tab, supported = true, desktopNote, children }: {
  feed: Feed<T>; name: FeedName; connect: { title: string; text: string; button: string }; tab: string; supported?: boolean; desktopNote?: string; children: (data: T) => ReactNode
}) {
  if (feed.data !== null) return <>{feed.error ? <p className="stale" title={feed.error}>Could not refresh. Showing the copy from {new Date(feed.okAt).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}.</p> : feed.note && <p className="stale">{feed.note}</p>}{children(feed.data)}</>
  if (!supported) return <Empty title={connect.title} action={<DesktopBadge />}>{desktopNote ?? connect.text}</Empty>
  if (feed.busy || !feed.at) return <div className="loading" role="status" aria-label="Loading"><i /><i /><i /></div>
  if (feed.error) return <Empty title="No data right now" action={<Button small onClick={() => void refresh(name, true)}>Try again</Button>}>{feed.error}</Empty>
  return <Empty title={connect.title} action={<Button small onClick={() => openSettings(tab)}>{connect.button}</Button>}>{connect.text}</Empty>
}
