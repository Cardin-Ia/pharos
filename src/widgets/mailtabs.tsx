import { Reply } from "./Reply"
import { useState } from 'react'
import { platform } from '../platform'
import type { MailBox, MailItem } from '../platform/types'
import { ago, cx } from '../ui/kit'
import { HeldRow } from '../ui/HeldRow'
import { webThing } from './across'
import { webMenu } from './rowmenu'

export type Tab = MailBox | 'waiting'
/** What belongs under which name. A message is only told apart from the others when it is just there to be looked at. */
export const inTab = (tab: MailBox, m: MailItem) => (tab === 'inbox' ? m.box === 'inbox' || (!m.box && m.inbox !== false) : m.box === tab)
export const NONE: Record<Tab, string> = { inbox: 'Nothing in your inbox.', sent: 'Nothing sent lately.', drafts: 'No drafts.', waiting: 'No mail matches your search yet.' }
const NAMES: Record<Tab, string> = { inbox: 'Inbox', sent: 'Sent', drafts: 'Drafts', waiting: 'Waiting for' }

export const Tabs = <T extends Tab>({ tab, set, all = ['inbox', 'sent', 'drafts'] as T[] }: { tab: T; set: (t: T) => void; all?: T[] }) => (
  <div className="mail-tabs" role="group" aria-label="Which mail">{all.map((t) => <button key={t} type="button" aria-pressed={t === tab} onClick={() => set(t)}>{NAMES[t]}</button>)}</div>
)
export const MailRows = ({ list, now, none }: { list: MailItem[]; now: number; none: string }) => (
  <ul className="rows mail">
    {list.map((x) => { const to = x.box === 'sent' || x.box === 'drafts', who = to ? (x.who ? `To ${x.who}` : 'Nobody yet') : x.from; return <HeldRow name={x.subject || who} menu={() => webMenu({ title: x.subject || who, url: x.url })} give={() => webThing(x.subject || who, x.url)} key={`${x.to ?? ''}${x.id}`} className={cx(x.unread && !to && 'unread')}><button type="button" onClick={() => platform.openUrl(x.url)}><span className="avatar" aria-hidden>{(to ? x.who || '?' : x.from).replace(/["']/g, '').trim()[0]?.toUpperCase()}</span><span><b>{who}</b><em>{x.subject}</em><small>{x.snippet}</small></span><time>{ago(x.at, now)}</time></button>{!to && <Reply mail={x} />}</HeldRow> })}
    {!list.length && <li className="quiet">{none}</li>}
  </ul>
)
export function MailTabs({ m, now, waiting }: { m: MailItem[]; now: number; waiting: (m: MailItem) => boolean }) {
  const [tab, setTab] = useState<Tab>('inbox')
  const list = m.filter((x) => (tab === 'waiting' ? waiting(x) : inTab(tab, x))).sort((a, b) => b.at - a.at)
  return <><Tabs<Tab> tab={tab} set={setTab} all={['inbox', 'waiting', 'sent', 'drafts']} /><MailRows list={list} now={now} none={NONE[tab]} /></>
}
