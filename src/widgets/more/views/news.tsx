import type { FeedData } from '../../../connect/sources/feed'
import { platform } from '../../../platform'
import { ago, useNow } from '../../../ui/kit'
import { LinkView } from '../../link'
import { useMine } from '../../options'
import { options } from '../news'
import { HeldRow } from '../../../ui/HeldRow'
import { webThing } from '../../across'
import { webMenu } from '../../rowmenu'

export default function News() {
  const o = useMine(options)
  const now = useNow(60e3)
  return (
    <LinkView<FeedData> source="feed" only={o.from} say="Your news goes here">{(all) => {
      const list = all.flatMap((f) => f.data.entries.map((e) => ({ ...e, id: `${f.link.id}:${e.id}`, of: f.link.name || f.data.title || f.name }))).sort((a, b) => b.at - a.at).slice(0, o.most)
      if (!list.length) return <p className="quiet">These feeds are empty right now.</p>
      return <ul className="lines news">{list.map((e) => (
        <HeldRow name={e.title} menu={() => webMenu({ title: `Read: ${e.title}`, url: e.url })} give={() => webThing(e.title, e.url)} key={e.id}><button type="button" disabled={!e.url} onClick={() => e.url && platform.openUrl(e.url)}>
          {o.pictures && e.image && <img src={e.image} alt="" loading="lazy" referrerPolicy="no-referrer" />}
          <span><b>{e.title}</b><small>{[all.length > 1 && e.of, e.at > 0 && ago(e.at, now)].filter(Boolean).join(' · ')}</small></span></button></HeldRow>
      ))}</ul>
    }}</LinkView>
  )
}
