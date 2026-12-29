import './hosted.css'
import '../styles/deck.css'
import './companion.css'
import { useState } from 'react'
import { createRoot } from 'react-dom/client'
import { type Paired } from '../link/client'
import { Companion, useHub } from './Companion'
import { PairForm } from './PairForm'

/** The page the desktop app gives to a phone on the same Wi-Fi. It holds everything it needs, and asks nobody else for anything. */
const KEY = 'pharos:paired'
const OLD = 'pharos:phone'
const get = (k: string) => { try { return localStorage.getItem(k) } catch { return null } }
const put = (k: string, v: string | null) => { try { if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v) } catch { /* Private browsing keeps nothing. */ } }
const known = (): Paired | null => { try { const p = JSON.parse(get(KEY) ?? 'null') as Paired | null; return p && typeof p.id === 'string' && /^[\w-]{43}$/.test(p.key) ? { id: p.id, key: p.key, url: location.origin } : null } catch { return null } }

const secret = /^#pair=([\w-]{22,64})$/.exec(location.hash)?.[1]
// It works once, so it has no place in the address bar or the history.
if (location.hash) history.replaceState(null, '', '/')
const iphone = /iPhone|iPad|iPod/.test(navigator.userAgent)
const app = (navigator as { standalone?: boolean }).standalone === true || matchMedia('(display-mode: standalone)').matches

function HomeScreen() {
  if (app) return null
  return (
    <details className="pp-home"><summary>Put it on your home screen</summary>
      {iphone ? <><ol><li>Tap the Share button of Safari.</li><li>Choose <b>Add to Home Screen</b>, then <b>Add</b>.</li><li>Open Pharos from there and type the code of your computer.</li></ol><p className="pp-fine">The code is needed again because iPhone keeps an app on the home screen apart from Safari. Safari does not let a page vibrate, so buttons are silent here.</p></>
        : <><ol><li>Open the menu of your browser, the three dots.</li><li>Choose <b>Add to Home screen</b>.</li></ol><p className="pp-fine">It opens in your browser from there. A page from your own computer has no certificate, so Android does not install it as an app of its own.</p></>}
    </details>
  )
}

const On = ({ paired, gone }: { paired: Paired; gone: () => void }) => <Companion url={paired.url} link={useHub(paired)} gone={gone} extra={<HomeScreen />} />
function Hosted() {
  const [paired, setPaired] = useState(known)
  const [old] = useState(() => { const had = !!get(OLD); put(OLD, null); return had })
  if (paired) return <On key={paired.key} paired={paired} gone={() => { put(KEY, null); setPaired(null) }} />
  return (
    <div className="pp"><div className="pp-start">
      <h1>{old ? 'Pair this device again' : 'Your computer, in your hand'}</h1>
      <p>{old ? 'The connection is encrypted now, and that needs a new pairing. Your buttons are all still there.' : 'Press the buttons of your deck, and see your tasks, dates and signals.'} The code is in Pharos on the computer, in Settings, under Phone.</p>
      <PairForm url={location.origin} secret={secret} kind="phone" done={(p) => { put(KEY, JSON.stringify({ id: p.id, key: p.key })); setPaired(p) }} />
      <HomeScreen />
    </div></div>
  )
}
createRoot(document.getElementById('root')!).render(<Hosted />)
