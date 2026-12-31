import { Suspense, useState } from 'react'
import { createRoot } from 'react-dom/client'
import '../theme/fonts'
import '../styles/index.css'
import { connect, pair, readAddress, type Paired } from '../link/client'
import { Dashboard } from '../ui/Grid'
import { LookNow, useThemeOnPage } from '../app/theme'
import { Backdrop } from '../backgrounds/Backdrop'
import Buddy from '../buddies/Buddy'
import Crew from '../crew/Crew'
import { useCrew } from '../crew/state'
import { activeProfile, useLayout } from '../store/layout'
import { qualityOnPage, useQuality } from '../store/quality'
import { useSettings } from '../store/settings'
import { useData } from '../store/data'
import { useLive } from '../store/live'
import { useLife } from '../store/life'
import { useThings } from '../store/things'
import { useNotifs } from '../store/notifs'
import { useLinks, useBrought } from '../store/links'
import { useDeck } from '../store/deck'

document.documentElement.dataset.role = 'main'
qualityOnPage()
const root = createRoot(document.getElementById('root')!)
const storage = 'pharos:mirror:v1'
let selected = ''
function View() {
  const look = useThemeOnPage()
  const profile = useLayout(activeProfile)
  const buddy = useSettings(s => s.buddy.on)
  const crew = useCrew(s => s.ways.on)
  const { low } = useQuality()
  return <LookNow value={look}>
    <div inert><Backdrop />{buddy && <Suspense><Buddy />{crew && <Crew />}</Suspense>}</div>
    <div className="stage" data-mode="dashboard">
      <nav style={{ display: 'flex', gap: 16, overflowX: 'auto', padding: 16, flexShrink: 0 }}>
        {profile.pages.map(p => <button key={p.id} style={{ whiteSpace: 'nowrap', opacity: profile.page === p.id ? 1 : .65 }} onClick={() => profilePage(p.id)}>{p.name}</button>)}
        <label style={{ marginLeft: 'auto', whiteSpace: 'nowrap' }}><input type="checkbox" checked={low} onChange={() => useSettings.setState({ performance: low ? 'auto' : 'low', depth: low ? '3d' : '2d' })} /> Low power / 2D</label>
      </nav>
      <main className="page"><div inert><Dashboard /></div></main>
    </div>
  </LookNow>
}
function profilePage(id: string) {
  selected = id
  useLayout.getState().setPage(id)
}
function display(value: unknown) {
  if (!value) return
  const s = value as {
    layout: ReturnType<typeof useLayout.getState>
    settings: ReturnType<typeof useSettings.getState>
    live: ReturnType<typeof useLive.getState>
    data: ReturnType<typeof useData.getState>
    crew: ReturnType<typeof useCrew.getState>
    connections: { id: string; name?: string; source: string; feed: ReturnType<typeof useBrought.getState>[string] }[]
    things: ReturnType<typeof useThings.getState>
    life: ReturnType<typeof useLife.getState>
    notifs: ReturnType<typeof useNotifs.getState>
    pages: string[]
    boards: ReturnType<typeof useDeck.getState>['boards'][string][]
  }
  const profile = activeProfile(s.layout)
  if (profile.pages.some(p => p.id === selected)) profile.page = selected
  useLayout.setState(s.layout)
  useSettings.setState(s.settings)
  useData.setState(s.data)
  useThings.setState(s.things)
  useLife.setState(s.life)
  useNotifs.setState(s.notifs)
  if (s.live.tokens.data) {
    s.live.tokens.data.roots = []
    s.live.tokens.data.errors = []
    for (const bucket of s.live.tokens.data.buckets) bucket.project = ""
  }
  useLinks.setState({ links: s.connections.map(({ id, name, source }) => ({ id, name, source, on: true, added: 0, keys: [], set: {} })) })
  useBrought.setState(Object.fromEntries(s.connections.map(c => [c.id, c.feed])), true)
  useLive.setState(s.live)
  useCrew.setState({ ...s.crew, ways: { ...useCrew.getState().ways, ...s.crew.ways } })
  for (const board of s.boards) for (const slot of board.slots) {
    if (slot.kind === 'action') slot.action.steps = []
  }
  useDeck.setState({ pages: s.pages, boards: Object.fromEntries(s.boards.map(b => [b.id, b])) })
  root.render(<View />)
}
function disconnected() {
  root.render(<main className="mishap">Not connected</main>)
}
function start(p: Paired) {
  disconnected()
  connect(p, { state() {}, screen: display, status(status) {
    if (status === 'removed') {
      try { localStorage.removeItem(storage) } catch { /* Private browsing. */ }
      root.render(<Join />)
    } else if (status === 'looking') disconnected()
  } })
}
async function join(secret: string, scan = false) {
  try {
    const p = await pair(location.origin, secret, scan ? 'scan' : 'code', 'Mirror', 'mirror')
    try { localStorage.setItem(storage, JSON.stringify(p)) } catch { /* This tab only. */ }
    start(p)
  } catch { root.render(<Join error />) }
}
function Join({ error = false }) {
  const [code, set] = useState('')
  return <main className="mishap"><form onSubmit={e => { e.preventDefault(); void join(code) }}>
    <h1>Pharos Mirror</h1><p>Not connected</p>
    <p>Enter the mirror code from Settings → Phone on your computer.</p>
    <input aria-label="Mirror code" inputMode="numeric" pattern="[0-9]{6}" required value={code} onChange={e => set(e.target.value)} />
    <button type="submit">Pair</button>{error && <p>Could not pair. Check the code and try again.</p>}
  </form></main>
}
const secret = readAddress(location.href)?.secret
history.replaceState(null, '', '/')
function remembered(): Paired | null {
  try {
    const p = JSON.parse(localStorage.getItem(storage) ?? 'null')
    if (typeof p?.id === 'string' && /^[\w-]{43}$/.test(p.key)) return { ...p, url: location.origin }
  } catch { /* Missing or damaged pairing. */ }
  return null
}
const saved = remembered()
if (secret) void join(secret, true)
else if (saved) start(saved)
else root.render(<Join />)
