import { BellRing, Check, Ellipsis, Flag, Play } from 'lucide-react'
import { useMemo, type CSSProperties, type KeyboardEvent, type PointerEvent, type Ref } from 'react'
import { clockText } from '../core/when'
import { describeWeather, type Weather } from '../core/weather'
import { useSettings } from '../store/settings'
import { Icon } from '../ui/Icon'
import { cx, Menu, timeOf, type MenuItem } from '../ui/kit'
import { hourMarks, spread, topOf, type Day, type Row } from './day'
import { handIn, startPlan, tick } from './do'
import { skyOf } from './sky'

/** Something that is being given a time. */
export interface Place { title: string; minutes: number; at: number; /** With the mouse, so letting go is the answer. */ drag?: boolean }
const NAMES: Partial<Record<Row['kind'], string>> = { task: 'Task', reminder: 'Reminder', deadline: 'Deadline', date: 'Due', focus: 'Focus done', plan: 'Focus planned', running: 'Focus now', class: 'Class' }

const Tick = ({ row }: { row: Row }) => <button type="button" className="tick" role="checkbox" aria-checked={!!row.done} aria-label={row.title} onClick={() => (row.kind === 'task' ? tick(row.id) : handIn(row.id, row.title))}><Check size={12} strokeWidth={3} aria-hidden /></button>

export function Timeline({ d, lo, hi, now, perHour, weather, place, menu, grab, small, track, onPlace, onEmpty }: {
  d: Day; lo: number; hi: number; now: number; perHour: number; weather?: Weather | null; place?: Place | null; /** For a small picture of the day. Nothing in it can be moved. */ small?: boolean; track?: Ref<HTMLDivElement>
  menu?: (r: Row) => (MenuItem | 'line')[]; grab?: (r: Row, e: PointerEvent) => void; onPlace?: (e: KeyboardEvent) => void; onEmpty?: (y: number) => void
}) {
  const { clock24: h24, celsius } = useSettings()
  const y = (t: number) => topOf(t, lo, perHour)
  const rows = useMemo(() => spread(d.timed, lo, perHour, small ? 17 : 30, hi), [d.timed, lo, hi, perHour, small])
  const hours = hourMarks(lo, hi)
  const every = perHour >= 26 ? 1 : perHour >= 13 ? 2 : 4
  const temp = (c: number) => `${Math.round(celsius ? c : c * 1.8 + 32)}°`
  // The sky is drawn where the sun is known, and left out where it is not.
  const sky = weather && d.today ? skyOf(weather.today.sunrise, weather.today.sunset, lo, hi) : null
  const wet = weather?.hours
  const near = (t: number) => d.today && !small && Math.abs(t - now) < (13 / perHour) * 3600e3
  return (
    <div className={cx('tl', small && 'small')} style={{ '--h': `${perHour}px`, height: y(hi) + (small ? 1 : 18) } as CSSProperties}>
      <ol className="tl-hours" aria-label={wet && !small ? 'Hours and weather' : undefined} aria-hidden={small || !wet || undefined}>
        {hours.map((t, i) => {
          const w = !small && t < hi ? wet?.find((h) => h.at === t) : undefined
          const code = w && describeWeather(w.code)
          return i % every ? null : (
            <li key={t} style={{ top: y(t) }}>
              <time className={cx(near(t) && 'under')}>{clockText(t, h24)}</time>
              {w && code && <span className={cx(near(t + 18e5) && 'under')} title={`${code.text}, ${temp(w.temp)}${w.rain >= 20 ? `, ${w.rain}% chance of rain` : ''}`}><Icon name={code.icon} size={14} /><b>{temp(w.temp)}</b>{w.rain >= 30 && <small>{w.rain}%</small>}<i className="sr">{code.text}</i></span>}
            </li>
          )
        })}
      </ol>
      <i className={cx('tl-sky', sky && 'lit')} style={sky ? { background: sky } : undefined} aria-hidden />
      <div className="tl-track" ref={track} onClick={(e) => { if (e.target === e.currentTarget && onEmpty && matchMedia('(pointer: fine)').matches) onEmpty(e.clientY - e.currentTarget.getBoundingClientRect().top) }}>
        <ol aria-label="Timeline">
          {rows.map(({ row, top, height, lane, of }) => {
            const live = !!row.end && row.at <= now && row.end > now && row.kind !== 'focus'
            const past = (row.end ?? row.at) <= now && !live
            const items = menu?.(row) ?? []
            const time = row.end ? `${timeOf(row.at, h24)} to ${timeOf(row.end, h24)}` : timeOf(row.at, h24)
            return (
              <li key={row.key} data-kind={row.kind} className={cx(!row.end && 'moment', live && 'live', past && 'past', row.done && 'done', height < 46 && 'low', grab && items.length > 0 && 'can')} style={{ top, height: row.end ? height - 2 : height, left: `${(lane / of) * 100}%`, width: `calc(${100 / of}% - ${lane < of - 1 ? 4 : 0}px)` }} onPointerDown={grab && ((e) => grab(row, e))}>
                {!small && (row.kind === 'task' || row.kind === 'deadline') && <Tick row={row} />}
                {!small && row.kind === 'plan' && <button type="button" className="tl-go" aria-label={`Start ${row.title} now`} title="Start it now" onClick={() => startPlan(row.id)}><Play size={12} aria-hidden /></button>}
                {row.kind === 'reminder' && <BellRing size={small ? 11 : 13} aria-hidden />}
                {(row.kind === 'date' || (small && row.kind === 'deadline')) && <Flag size={small ? 11 : 13} aria-hidden />}
                <span className="tl-words"><b title={row.title}>{row.title}</b><small>{NAMES[row.kind] && <i className="sr">{NAMES[row.kind]}, </i>}{time}{row.note && `, ${row.note}`}</small></span>
                {items.length > 0 && <Menu className="icon-btn tl-more" label={`More for ${row.title}`} trigger={<Ellipsis size={15} />} items={items} />}
              </li>
            )
          })}
        </ol>
        {place && (
          <div className={cx('tl-ghost', place.drag && 'held')} role="slider" tabIndex={0} aria-label={`Time for ${place.title}. Up and down arrows move it, Enter puts it there, Escape leaves it as it was.`} aria-orientation="vertical" aria-valuemin={0} aria-valuemax={1440} aria-valuenow={Math.round((place.at - d.from) / 60e3)} aria-valuetext={timeOf(place.at, h24)}
            style={{ top: y(place.at), height: Math.max(30, y(place.at + place.minutes * 60e3) - y(place.at) - 2) }} onKeyDown={onPlace} ref={(el) => { if (el && !place.drag && !el.dataset.seen) { el.dataset.seen = '1'; el.focus({ preventScroll: true }); el.scrollIntoView({ block: 'center' }) } }}>
            <b>{place.title}</b><small>{timeOf(place.at, h24)}</small>
          </div>
        )}
      </div>
      {d.today && now >= lo && now <= hi && <div className="tl-now" style={{ top: y(now) }}><time>{timeOf(now, h24)}</time><i aria-hidden /></div>}
    </div>
  )
}
