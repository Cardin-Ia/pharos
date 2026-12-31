import { Reply } from "../../Reply"
import { platform } from '../../../platform'
import { useState } from 'react'
import { inTab, MailRows, NONE, Tabs } from '../../mailtabs'
import type { MailBox, MailItem } from '../../../platform/types'
import { ago, cx, useNow } from '../../../ui/kit'
import { LinkView } from '../../link'
import { useMine } from '../../options'
import { options } from '../mail'
import { HeldRow } from '../../../ui/HeldRow'
import { webThing } from '../../across'
import { webMenu } from '../../rowmenu'

export default function Mail() {
  const o = useMine(options)
  const [tab, setTab] = useState<MailBox>('inbox')
  const now = useNow(60e3)
  const row = (m: MailItem, key: string, of?: string) => (
    <HeldRow name={m.subject || m.from} menu={() => webMenu({ title: m.subject || `Mail from ${m.from}`, url: m.url })} give={() => webThing(m.subject || `Mail from ${m.from}`, m.url)} key={key} className={cx(m.unread && 'unread')}><button type="button" onClick={() => platform.openUrl(m.url)}><span className="avatar" aria-hidden>{m.from.trim()[0]?.toUpperCase()}</span><span><b>{m.from}</b><em>{m.subject}</em>{(of || o.snippet) && <small>{[of, o.snippet && m.snippet].filter(Boolean).join(' · ')}</small>}</span><time>{ago(m.at, now)}</time></button><Reply mail={m} /></HeldRow>
  )
  return (
    <LinkView<MailItem[]> source="gmailweb" only={o.from} say="Your mail goes here">{(found) => {
      if (tab !== 'inbox') { const list = found.flatMap((x) => x.data.filter((m) => inTab(tab, m)).slice(0, o.most * 2)).sort((a, b) => b.at - a.at); return <><Tabs tab={tab} set={setTab} /><MailRows list={list} now={now} none={NONE[tab]} /></> }
      const all = found.map((x) => ({ ...x, data: x.data.filter((m) => inTab('inbox', m)) }))
      // An account without a name of its own goes by its address.
      const boxes = all.map((x) => ({ id: x.link.id, name: x.link.name || x.data.find((m) => m.to)?.to || x.name, unread: x.data.filter((m) => m.unread).length, list: [...x.data].sort((a, b) => b.at - a.at).slice(0, o.most) }))
      if (boxes.length > 1 && o.split) return <><Tabs tab={tab} set={setTab} /><div className="mailboxes">{boxes.map((b) => (
        <section key={b.id} aria-label={b.name}><h4>{b.name} <small>{b.unread ? `${b.unread} unread` : 'all read'}</small></h4>
          {b.list.length ? <ul className="rows mail">{b.list.map((m) => row(m, m.id))}</ul> : <p className="quiet">Nothing waiting here.</p>}</section>
      ))}</div></>
      const list = boxes.flatMap((b) => b.list.map((m) => ({ m, b }))).sort((x, y) => y.m.at - x.m.at)
      return <><Tabs tab={tab} set={setTab} />{list.length ? <ul className="rows mail">{list.map(({ m, b }) => row(m, `${b.id}:${m.id}`, boxes.length > 1 ? b.name : undefined))}</ul> : <p className="quiet">Nothing in your inbox.</p>}</>
    }}</LinkView>
  )
}
