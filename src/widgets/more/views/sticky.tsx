import { drop, paper, useThings, write } from '../../../store/things'
import { Empty } from '../../../ui/kit'
import { useMine } from '../../options'
import { options } from '../sticky'
import { LeftOver, Tints, useAllWidgets, useWidgetId, Writing } from './bits'

export default function Sticky() {
  const o = useMine(options)
  const id = useWidgetId('sticky')
  const p = useThings((s) => paper(s, id, 'sticky'))
  const papers = useThings((s) => s.papers)
  const here = useAllWidgets()
  const lost = p?.text ? [] : papers.flatMap((x) => (x.kind === 'sticky' && x.text.trim() && !here.has(x.id) ? [{ id: x.id, name: x.text.trim().slice(0, 80) }] : []))
  return (
    <div className="sticky" data-tint={p?.tint ?? 0} data-size={o.size}>
      <Writing of={id} text={p?.text ?? ''} label="Note" hint="Write it down" save={(text) => write(id, 'sticky', () => ({ text }))} />
      {!lost.length && <Empty title="One thing to remember">A note that is always open. Press here and type, and pick its color below.</Empty>}
      <LeftOver list={lost} use={(from) => { const old = paper(useThings.getState(), from, 'sticky'); if (old) { write(id, 'sticky', () => ({ text: old.text, tint: old.tint })); drop('papers', [from]) } }} bin={(x) => drop('papers', [x])} />
      <Tints label="Color of the note" value={p?.tint ?? 0} set={(tint) => write(id, 'sticky', () => ({ tint }))} />
    </div>
  )
}
