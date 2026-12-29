import { Plus, X } from 'lucide-react'
import { useEffect, useState } from 'react'
import type { Board } from '../core/types'
import { caps } from '../platform'
import { useDeck } from '../store/deck'
import { useSystem } from '../store/keys'
import { Button, DesktopBadge, Dialog, IconButton } from './kit'

/** Which apps bring this page of the deck up. */
export function PageApps({ board, close }: { board: Board; close: () => void }) {
  const [text, setText] = useState('')
  const seen = useSystem((s) => s.apps)
  const { setApps } = useDeck()
  const mine = board.apps ?? []
  useEffect(() => { useSystem.setState({ choosing: true }); return () => useSystem.setState({ choosing: false }) }, [])
  const add = (name: string) => { const n = name.trim().slice(0, 80); if (n && !mine.some((x) => x.toLowerCase() === n.toLowerCase())) setApps(board.id, [...mine, n].slice(0, 20)); setText('') }
  return (
    <Dialog open onClose={close} title={`Apps for ${board.name}`} footer={<><span className="grow" /><Button tone="main" onClick={close}>Done</Button></>}>
      <p>This page comes up here and on paired phones when one of these apps is in front. When you go on to something else, the page from before is back.</p>
      {!caps.system && <p className="fine">{caps.desktop ? 'This system does not tell Pharos which app is in front, so nothing changes by itself here. On Windows and Mac it does.' : <><DesktopBadge /> A browser cannot see which app is in front. What you choose here works in the desktop app.</>}</p>}
      {mine.length > 0 && <ul className="plain">{mine.map((n) => <li key={n}><b>{n}</b><IconButton label={`Remove ${n}`} onClick={() => setApps(board.id, mine.filter((x) => x !== n))}><X size={15} /></IconButton></li>)}</ul>}
      <form className="btn-line" onSubmit={(e) => { e.preventDefault(); add(text) }}><input value={text} maxLength={80} spellCheck={false} aria-label="Name of an app" placeholder={/Mac/.test(navigator.platform) ? 'Safari' : 'chrome'} onChange={(e) => setText(e.target.value)} /><Button type="submit" small disabled={!text.trim()}><Plus size={14} /> Add</Button></form>
      {caps.system && <><h3>In front lately</h3>{seen.length ? <div className="chips">{seen.map((n) => <Button key={n} small disabled={mine.includes(n)} onClick={() => add(n)}>{n}</Button>)}</div> : <p className="fine">Switch to an app and come back, and its name is here.</p>}
        <p className="fine">Pharos looks at the name of the app in front only while a page asks for it. It never looks at window titles, and keeps none of this.</p></>}
    </Dialog>
  )
}
