import { Copy, Eraser } from 'lucide-react'
import { drop, paper, useThings, write } from '../../../store/things'
import { toast } from '../../../store/ui'
import { cx, Empty, IconButton } from '../../../ui/kit'
import { useMine } from '../../options'
import { options } from '../scratchpad'
import { copy, LeftOver, useAllWidgets, useWidgetId, Writing } from './bits'

/** The one that all scratchpads share. No widget has this id. */
const SHARED = 'scratchpad'
export default function Scratchpad() {
  const o = useMine(options)
  const mine = useWidgetId(SHARED)
  const id = o.own ? mine : SHARED
  const text = useThings((s) => paper(s, id, 'pad')?.text ?? '')
  const papers = useThings((s) => s.papers)
  const here = useAllWidgets()
  const lost = text ? [] : papers.flatMap((x) => (x.kind === 'pad' && x.id !== SHARED && x.text.trim() && !here.has(x.id) ? [{ id: x.id, name: x.text.trim().slice(0, 80) }] : []))
  const put = (t: string) => write(id, 'pad', () => ({ text: t }))
  const words = text.match(/\S+/g)?.length ?? 0
  const clear = () => { put(''); toast('Scratchpad cleared.', 'info', { label: 'Undo', run: () => { if (!paper(useThings.getState(), id, 'pad')?.text) put(text) } }) }
  return (
    <div className={cx('pad')} data-size={o.size}>
      <Writing of={id} text={text} label="Scratchpad" hint="Anything. It is saved as you type." mono={o.font === 'mono'} save={put} />
      {!lost.length && <Empty title="Room to think">For whatever does not need a place yet: a phone number, a rough idea, a draft. Press anywhere here and type.{!o.own && ' Every scratchpad shows the same text.'}</Empty>}
      <LeftOver list={lost} use={(from) => { const old = paper(useThings.getState(), from, 'pad'); if (old) { put(old.text); drop('papers', [from]) } }} bin={(x) => drop('papers', [x])} />
      {text && <footer><small className="quiet">{words} word{words === 1 ? '' : 's'}<i>, {text.length} characters</i></small><span><IconButton label="Copy all of it" onClick={() => void copy(text)}><Copy size={14} /></IconButton><IconButton label="Clear the scratchpad" onClick={clear}><Eraser size={14} /></IconButton></span></footer>}
    </div>
  )
}
