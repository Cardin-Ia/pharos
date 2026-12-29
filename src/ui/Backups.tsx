import { Trash2 } from 'lucide-react'
import { useEffect, useState } from 'react'
import { dueText } from '../core/when'
import { caps } from '../platform'
import { hear } from '../platform/channel'
import { keepFeedsRight } from '../engine/feeds'
import { backupNow, backups, removeBackup, restore, type Backup, type Why } from '../store/backup'
import { useSettings } from '../store/settings'
import { confirmBox, toast } from '../store/ui'
import { useUndo } from '../store/undo'
import { Button, IconButton, Row } from './kit'

const WHY: Record<Why, string> = { day: 'Made by itself', hand: 'Made by you', import: 'Before you brought in a file', restore: 'Before you put a backup back' }
const count = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`
const holds = (b: Backup) => [count(b.tasks, 'task'), count(b.notes, 'note'), count(b.buttons, 'button'), count(b.layouts, 'layout')].join(', ')
const size = (n: number) => (n < 1e6 ? `${Math.max(1, Math.round(n / 1000))} KB` : `${(n / 1e6).toFixed(1)} MB`)

/** The backups in Settings: which there are, and putting one back. */
export function Backups() {
  const h24 = useSettings((s) => s.clock24)
  const [all, setAll] = useState<Backup[] | null>(null)
  const [busy, setBusy] = useState(false)
  const look = () => backups().then(setAll, () => setAll([]))
  useEffect(() => {
    void look()
    // Another window may have made one, or put one back.
    addEventListener('focus', look)
    const off = hear((w) => { if ('saved' in w) void look() })
    return () => { removeEventListener('focus', look); off() }
  }, [])
  const when = (b: Backup) => { const t = dueText(b.at, Date.now(), { h24 }); return new Date(b.at).toDateString() === new Date().toDateString() ? `Today, ${t}` : t }
  const run = async (job: () => Promise<string>, wrong: string) => {
    setBusy(true)
    try { toast(await job(), 'good') } catch (e) { toast((e as Error).message && !(e instanceof DOMException) ? (e as Error).message : wrong, 'bad') }
    await look()
    setBusy(false)
  }
  const make = () => run(async () => ((await backupNow('hand')) ? 'Backup made.' : 'Nothing has been saved yet, so there is nothing to back up.'), 'There is no room for a backup here.')
  const putBack = async (b: Backup) => {
    if (!(await confirmBox({
      title: 'Put this one back?', yes: 'Put it back', danger: true,
      body: `This is how it was: ${when(b)}, with ${holds(b)}. It takes the place of your tasks, notes, deadlines, reminders, buttons, layouts, rules, signals and settings. What you have now is kept as a backup first, so you can still change your mind.`,
    }))) return
    await run(async () => { await keepFeedsRight(() => restore(b.id)); useUndo.setState({ past: [], next: [] }); return `Back to how it was: ${when(b)}.` }, 'That could not be put back. Nothing was changed.')
  }
  const remove = async (b: Backup) => {
    if (await confirmBox({ title: 'Remove this backup?', body: `${when(b)}, with ${holds(b)}. What you have now stays as it is.`, yes: 'Remove', danger: true })) await run(async () => { await removeBackup(b.id); return 'Backup removed.' }, 'That could not be removed.')
  }
  const place = caps.desktop ? 'computer' : 'browser'
  return (
    <Row title="Backups" wide hint={`Pharos copies everything once a day, and before a file or a backup takes the place of what you have. The last 7 daily ones stay, and the last one you made yourself.`}>
      <p className="fine">They live in this {place} only. {caps.desktop ? 'If the computer is lost, so are they.' : 'Clearing the data of this site removes them too.'} For a copy that is safe elsewhere, use "Save a copy". Your own background picture, a calendar file you added, token logs you brought in and connected accounts are not in them.</p>
      <span className="btn-line"><Button small disabled={busy} onClick={() => void make()}>Make one now</Button></span>
      {all?.length === 0 && <p className="fine">There are none yet.</p>}
      {!!all?.length && (
        <ul className="plain">{all.map((b) => (
          <li key={b.id}>
            <span><b>{when(b)}</b><small>{WHY[b.why]}. {holds(b)}. {size(b.size)}.</small></span>
            <span className="btn-line"><Button small disabled={busy} onClick={() => void putBack(b)}>Put this one back</Button><IconButton label={`Remove the backup from ${when(b)}`} disabled={busy} onClick={() => void remove(b)}><Trash2 size={15} /></IconButton></span>
          </li>
        ))}</ul>
      )}
    </Row>
  )
}
