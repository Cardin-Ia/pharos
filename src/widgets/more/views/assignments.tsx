import { Check } from 'lucide-react'
import type { CanvasData } from '../../../connect/sources/canvas'
import { dueText } from '../../../core/when'
import { platform } from '../../../platform'
import { useSettings } from '../../../store/settings'
import { cx, useNow } from '../../../ui/kit'
import { LinkView } from '../../link'
import { useMine } from '../../options'
import { options } from '../assignments'
import { HeldRow } from '../../../ui/HeldRow'
import { webThing } from '../../across'
import { webMenu } from '../../rowmenu'

export default function Assignments() {
  const o = useMine(options)
  const now = useNow(60e3)
  const h24 = useSettings((s) => s.clock24)
  return (
    <LinkView<CanvasData> source="canvas" say="Your coursework goes here">{(all) => {
      const list = all.flatMap((x) => x.data.assignments).filter((a) => o.show === 'all' || (!a.done && (!a.at || a.at > now - 7 * 86400e3)))
      if (!list.length) return <p className="quiet">Nothing left to hand in.</p>
      return <ul className="lines">{list.map((a) => (
        <HeldRow name={a.title} menu={() => webMenu({ title: a.title, url: a.url, due: a.at || undefined })} give={() => webThing(a.title, a.url, a.at || undefined)} key={a.id} className={cx(a.done && 'done', !a.done && !!a.at && a.at < now && 'late')}><button type="button" disabled={!a.url} onClick={() => a.url && platform.openUrl(a.url)}>
          <span><b>{a.title}</b><small>{[a.course, a.at ? dueText(a.at, now, { h24 }) : 'no date', o.points && a.points ? `${a.points} points` : ''].filter(Boolean).join(' · ')}</small></span>{a.done && <Check size={15} aria-label="Handed in" />}</button></HeldRow>
      ))}</ul>
    }}</LinkView>
  )
}
