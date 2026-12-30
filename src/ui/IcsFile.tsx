import { FileUp } from 'lucide-react'
import { parseICal } from '../core/ical'
import { reload } from '../engine/feeds'
import { useBulk } from '../store/data'
import { toast } from '../store/ui'
import { Button } from './kit'
import { pickFile } from './kit'

/** A calendar out of a file, for when there is no link or the browser may not read it. Shown wherever a calendar link is asked for. */
export function IcsFile({ added }: { added?: () => void }) {
  const file = useBulk((s) => s.icsFile)
  const add = async () => {
    const [f] = await pickFile('.ics,text/calendar')
    if (!f) return
    if (/\.zip$/i.test(f.name)) { toast('That is a zip file. Open it first, then add the .ics file inside.', 'bad'); return }
    if (f.size > 2e6) { toast('That file is over 2 MB. Export a smaller calendar.', 'bad'); return }
    const text = await f.text()
    try { parseICal(text, Date.now(), Date.now() + 864e5) } catch { toast('That file is not a calendar. Choose one that ends in .ics.', 'bad'); return }
    useBulk.setState({ icsFile: { name: f.name, text } })
    void reload('calendar')
    toast(`${f.name} is added.`, 'good')
    added?.()
  }
  return (
    <span className="btn-line">
      <Button small onClick={() => void add()}><FileUp size={14} aria-hidden /> {file ? 'Choose another file' : 'Add an .ics file'}</Button>
      {file && <span className="fine">Added: <b>{file.name}</b>. <button type="button" className="link" onClick={() => { useBulk.setState({ icsFile: null }); void reload('calendar') }}>Remove</button></span>}
    </span>
  )
}
