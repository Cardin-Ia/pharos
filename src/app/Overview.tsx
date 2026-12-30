import { useData } from '../store/data'
import { useSettings } from '../store/settings'
import { ui } from '../store/ui'
import { useNow } from '../ui/kit'
import { useUnread } from './Bars'

export function Overview() {
  const now = useNow(60000), name = useSettings((s) => s.name), count = useUnread()
  const hour = new Date(now).getHours(), end = new Date(now).setHours(24, 0, 0, 0)
  const due = useData((s) => s.tasks.filter((t) => !t.done && t.due && t.due < end).length +
    s.deadlines.filter((d) => !d.doneAt && d.at < end).length)
  return <section className="overview" aria-label="Day overview">
    <strong>Good {hour < 12 ? 'morning' : hour < 18 ? 'afternoon' : 'evening'}{name ? ', ' + name : ''}</strong>
    <button type="button" onClick={() => ui({ sheet: 'today' })}>{due ? due + ' due by tonight' : 'Nothing due today'}</button>
    <button type="button" onClick={() => ui({ sheet: 'signals' })}>{count ? count + ' unread' : 'All caught up'}</button>
    <button type="button" onClick={() => ui({ sheet: 'crew' })}>Crew</button>
    <button type="button" onClick={() => ui({ sheet: 'routines' })}>Routines</button>
  </section>
}
