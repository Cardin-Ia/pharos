import type { BuddyId } from '../store/settings'
import { Button, Row } from '../ui/kit'
import { putOne, useCrew } from './state'

export function Schedule({ id }: { id: BuddyId }) {
  const hours = useCrew((s) => s.one[id]?.hours)
  return <Row wide title="Job schedule" hint="While Pharos is running, check this job at the time you choose. Results appear in the crew log. Changes still need your approval.">
    {hours ? <div className="routine-list">
      <input aria-label="Job time" type="time" value={hours.time} onChange={(e) => { if (e.target.value) putOne(id, { hours: { ...hours, time: e.target.value } }) }} />
      <div className="btn-line" style={{ flexWrap: 'wrap' }}>{['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d, i) =>
        <label key={d}><input type="checkbox" checked={hours.days.includes(i)} onChange={(e) => putOne(id, { hours: { ...hours, days: e.target.checked ? [...hours.days, i] : hours.days.filter((x) => x !== i) } })} /> {d}</label>)}</div>
      <Button small onClick={() => putOne(id, { hours: undefined })}>Stop schedule</Button>
    </div> : <Button small onClick={() => putOne(id, { hours: { time: '09:00', days: [1, 2, 3, 4, 5] } })}>Check weekdays at 9 AM</Button>}
  </Row>
}
