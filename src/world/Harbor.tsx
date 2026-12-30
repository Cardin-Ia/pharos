import { useEffect, useId, useMemo, useRef, useState } from 'react'
import { useLook } from '../app/theme'
import { daylight, hourNow } from '../backgrounds/daylight'
import { pace } from '../backgrounds/pace'
import { dice } from '../backgrounds/pixel/grid'
import { whileSeen } from '../buddies/awake'
import { alsoOn } from '../engine/everyday'
import { useData } from '../store/data'
import { useLive } from '../store/live'
import { useNotifs } from '../store/notifs'
import { useThings } from '../store/things'
import { mix } from '../theme/mix'
import { reveal } from '../ui/reveal'
import { harborOf } from './harbor'
import { useWorld } from './now'
import './harbor.css'

function usePort() {
  const [now, setNow] = useState(Date.now)
  useEffect(() => whileSeen(30000, () => setNow(Date.now())), [])
  const data = useData()
  const goals = useThings((s) => s.goals)
  const list = useNotifs((s) => s.list)
  const events = useLive((s) => s.calendar.data?.events)
  const port = useMemo(() => harborOf(data, goals, list, [...(events ?? []), ...alsoOn(events)], now), [data, goals, list, events, now])
  return { ...port, now }
}

const buildings = [
  ['tasks', 'Shipyard', 'Completed tasks bring ships into port', '#cb6150'],
  ['focus', 'Workshop', 'Every 25 focus minutes adds a building stage', '#408d91'],
  ['signals', 'Post office', 'Unread signals arrive by mail boat', '#d98842'],
  ['calendar', 'Terminal', 'Calendar events are upcoming departures', '#5a79ad'],
  ['goals', 'Flag loft', 'Completed goals fly flags over the harbor', '#b05167'],
]

function House({ i, stage, departures }: { i: number; stage: number; departures: number }) {
  const h = 53 + stage * 22 + [0, 15, 35, 18, 2][i]
  return <svg viewBox="0 0 160 210" aria-hidden>
    <g transform={`translate(80 ${207 - h})`}>
      <rect x="-60" width="120" height={h} fill={buildings[i][3]} />
      <path fill="#132a4644" d={`M29 0H60V${h}H29Z`} />
      <path fill="#23354f" d="M-75 4L-13 -41H26L75 4Z" />
      <path fill="#415874" d="M-13 -41H26L75 4H35Z" />
      <path stroke="#f7c697" strokeWidth="5" d="M-72 4H72" />
      <rect x="-16" y={h - 39} width="28" height="39" rx="3" fill="#202e46" />
      {Array.from({ length: stage + 1 }, (_, j) => [-41, 41].map((x) => <g key={x + ':' + j} transform={`translate(${x} ${h - 30 - j * 22})`}>
        <rect width="15" height="17" rx="2" x="-8" fill="#ffdb8d" stroke="#413249" strokeWidth="3" />
        <path stroke="#804948" d="M-1 0V17" />
      </g>))}
      {i === 2 && <path fill="#fff2c2" stroke="#a65333" strokeWidth="2" d="M-20 13H20V37H-20ZM-20 13L0 28L20 13" />}
      {i === 3 && Array.from({ length: Math.min(3, departures) }, (_, j) => <rect key={j} x={-15 + j * 11} y="20" width="8" height="9" fill="#fff7a4" />)}
      {i === 3 && <><circle cy="-8" r="15" fill="#fff0c4" /><path d="M0 -19V-8L8 -4" stroke="#24384d" strokeWidth="3" fill="none" /></>}
    </g>
  </svg>
}

function Bay({ mini = false, close }: { mini?: boolean; close?: () => void }) {
  const { ships, flags, mail, minutes, stages, departures, now } = usePort()
  const { calm, low } = useLook()
  const sky = useWorld((s) => s.sky)
  const day = daylight(hourNow(new Date(now)), sky?.sun).day
  const wet = sky && (sky.rain || sky.snow)
  const id = useId()
  const water = useRef<SVGSVGElement>(null)
  useEffect(() => {
    if (calm || low) return
    const el = water.current!
    const boats = el.querySelectorAll('[data-boat]')
    const weather = el.querySelector('[data-weather]')
    return pace((t) => {
      boats.forEach((boat, i) => {
        const come = boat.hasAttribute('data-mail') ? 250 * Math.exp(-t * .72) : 0
        boat.setAttribute('transform', `translate(${come + 9 * Math.sin(t * .42 + i)} ${3 * Math.sin(t + i)})`)
      })
      weather?.setAttribute('transform', `translate(0 ${t * (sky?.snow ? 24 : 175) % 540})`)
    }, undefined, () => 64, true)
  }, [calm, low, sky, mail, ships])
  const count = (n: number, name: string) => `${n} ${name}${n === 1 ? '' : 's'}`
  const details = [count(ships, 'task') + ' done', count(minutes, 'focus minute'), count(mail, 'unread signal'), count(departures.length, 'departure'), count(flags, 'goal') + ' reached']
  const top = mix('#101835', '#4485ad', day)
  const skyColor = mix(top, '#707b8b', sky?.cloud ?? 0)
  return <div className="harbor-bay" data-mini={mini || undefined}>
    <div className="harbor-map" style={{ background: `linear-gradient(${skyColor}, ${mix('#98577a', '#ffd7a7', day)} 54%, #36788b 54%, #112a48)` }}>
      <svg ref={water} viewBox="0 0 1000 540" width="100%" height="100%" aria-hidden>
        <defs><radialGradient id={id}><stop stopColor="#ffdd9c" stopOpacity=".6" /><stop offset="1" stopColor="#ffe6b9" stopOpacity="0" /></radialGradient></defs>
        <circle cx="732" cy="100" r="137" fill={`url(#${id})`} />
        <circle cx="732" cy="100" r="47" fill="#ffedc1" />
        {Array.from({ length: 78 }, (_, i) => <circle key={i} cx={dice(i) * 1000} cy={dice(i + 11) * 209} r={dice(i + 6) * 2} fill="#ffffff" opacity={1 - day} />)}
        <path fill="#455878" d="M0 150L100 214L284 115L526 245L661 173L761 227L935 103L1000 163V297H0Z" />
        <path fill="#223e59" d="M0 202L188 257L492 165L826 251L1000 193V301H0Z" />
        <rect y="298" width="1000" height="31" fill="#392e42" />
        <path stroke="#e2a465" strokeWidth="7" d="M0 301H1000" />
        {Array.from({ length: 21 }, (_, i) => <rect key={i} x={i * 50} y="308" width="13" height="36" fill="#241f33" />)}
        {flags > 0 && <path d="M0 8Q500 108 1000 8" fill="none" stroke="#ffebbe" strokeWidth="3" />}
        {Array.from({ length: Math.min(flags, 12) }, (_, i) => {
          const x = 55 + i * 81, y = 58 - (x - 500) ** 2 / 5000
          return <path key={i} transform={`translate(${x} ${y})`} fill={i % 2 ? '#ffe189' : '#fb7950'} d="M-26 0H26L0 40Z" />
        })}
        {Array.from({ length: 139 }, (_, i) => <rect key={i} x={dice(i) * 1000} y={337 + dice(i + 3) * 200} width={dice(i + 84) * 66} height="3" rx="2" fill={i % 6 ? '#7acbcc' : '#ffca85'} opacity=".38" />)}
        {Array.from({ length: Math.min(ships, 10) }, (_, i) => <g key={i} transform={`translate(${79 + i % 5 * 143 + (i >= 5 ? 51 : 0)} ${i < 5 ? 397 : 502})`}>
          <g data-boat=""><path fill="#142338" d="M-55 0H57L36 22H-35Z" /><path fill="#ffdf9f" d="M-5 -77V-4H-46Z" /><path fill={i % 2 ? '#ea795b' : '#71bdba'} d="M2 -63V-4H43Z" /></g>
        </g>)}
        {Array.from({ length: Math.min(mail, 3) }, (_, i) => <g key={i} transform={`translate(${820 + i % 2 * 83} ${385 + i * 59})`}>
          <g data-boat="" data-mail=""><path fill="#f38153" d="M-48 0H48L32 20H-32Z" /><path stroke="#88443e" strokeWidth="3" fill="#ffecb3" d="M-29 -38H29V0H-29ZM-29 -38L0 -14L29 -38" /></g>
        </g>)}
        {!!wet && <g data-weather="" stroke="#dfefff" strokeWidth="3" opacity=".6">{Array.from({ length: 175 }, (_, i) => {
          const x = dice(i) * 1000, y = dice(i + 26) * 540
          return <path key={i} d={`M${x} ${y}l${sky.snow ? '0 4' : '-3 15'}M${x} ${y - 540}l${sky.snow ? '0 4' : '-3 15'}`} />
        })}</g>}
      </svg>
      {buildings.map(([type, name, tip], i) => <button key={type} type="button" style={{ left: 2 + i * 20 + '%' }} title={tip} aria-label={name + '. ' + tip + '. ' + details[i]} onClick={() => { if (reveal(type)) close?.() }}>
        <House i={i} stage={stages[i]} departures={departures.length} />
        <span>{name}</span>
        <small>{tip}. {details[i]}.</small>
      </button>)}
    </div>
    {!mini && <>
      <div className="harbor-stats">{details.map((d) => <span key={d}>{d}</span>)}</div>
      <h2>Next departures</h2>
      {departures.length ? departures.slice(0, 4).map((e) => <p key={e.uid + ':' + e.start}><time>{new Date(e.start).toLocaleString(undefined, { weekday: 'short', month: 'short', day: 'numeric', ...(e.allDay ? {} : { hour: 'numeric', minute: '2-digit' }) })}{e.allDay && ' · All day'}</time> {e.title}</p>) : <p>Upcoming calendar events will appear here.</p>}
    </>}
  </div>
}

export function HarborMini() {
  return <Bay mini />
}

export function Harbor({ close }: { close: () => void }) {
  return <main className="harbor-page" role="dialog" aria-modal="true" aria-label="The Harbor">
    <header><h1>The Harbor</h1><button type="button" autoFocus onClick={close}>Close</button></header>
    <Bay close={close} />
  </main>
}
