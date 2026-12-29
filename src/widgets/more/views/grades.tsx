import type { CanvasData } from '../../../connect/sources/canvas'
import { platform } from '../../../platform'
import { LinkView } from '../../link'
import { useMine } from '../../options'
import { options } from '../grades'

export default function Grades() {
  const o = useMine(options)
  return (
    <LinkView<CanvasData> source="canvas" say="Your grades go here">{(all) => {
      const list = all.flatMap((x) => x.data.courses).filter((c) => o.none || c.score !== null)
      if (!list.length) return <p className="quiet">{all.some((x) => x.data.courses.length) ? 'None of your courses shows a grade yet.' : 'You are in no active courses.'}</p>
      return <ul className="lines grades">{list.map((c) => (
        <li key={c.id}><button type="button" onClick={() => platform.openUrl(`${c.url}/grades`)}><span><b>{c.code}</b><small>{c.name}</small>{c.score !== null && <i className="gr-bar" aria-hidden><i style={{ width: `${Math.min(100, c.score)}%` }} /></i>}</span>
          <em className="digits">{c.score === null ? <small>no grade</small> : <>{o.letters && c.grade && <b>{c.grade}</b>}<small>{c.score}%</small></>}</em></button></li>
      ))}</ul>
    }}</LinkView>
  )
}
