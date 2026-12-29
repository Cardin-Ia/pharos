import { useEffect, useMemo, useState } from 'react'
import { capsOf, KEYS, keyFor, pressed, type KeyId } from '../core/keys'
import { caps, platform } from '../platform'
import { useSettings } from '../store/settings'
import { openSettings, ui } from '../store/ui'
import { Button, cx, Dialog, Empty } from '../ui/kit'

const mac = platform.os === 'darwin' || /Mac|iPhone|iPad/.test(navigator.platform)
interface Line { name: string; /** Each one does it by itself. */ keys: string[]; /** As it is written, when it stands for several. */ shown?: string[] }

const SIGN: Record<string, string> = { mod: mac ? '⌘' : 'Ctrl', shift: 'Shift', alt: mac ? '⌥' : 'Alt', arrowup: '↑', arrowdown: '↓', arrowleft: '←', arrowright: '→', escape: 'Esc', enter: 'Enter', space: 'Space' }
const signOf = (k: string) => SIGN[k] ?? (k.length === 1 ? k.toUpperCase() : k[0]!.toUpperCase() + k.slice(1))
/** What the system calls its keys, as this page does. */
const global = (k: string) => k.split('+').map((x) => (/^(CommandOrControl|CmdOrCtrl|Command|Cmd|Control|Ctrl|Super)$/i.test(x) ? 'mod' : /^(option|alt)$/i.test(x) ? 'alt' : x.toLowerCase())).join('+')

/** Every key there is, as it is set now. Pressing one here lights it up and does nothing else. */
export default function Shortcuts() {
  const s = useSettings()
  const [q, setQ] = useState('')
  const [down, setDown] = useState<{ caps: string[]; what: string }>({ caps: [], what: '' })
  const all = useMemo(() => {
    const own = (...ids: KeyId[]): Line[] => ids.flatMap((id) => { const k = keyFor(id, s.keys); return k ? [{ name: KEYS[id].name, keys: [k] }] : [] })
    const groups: [string, Line[]][] = [
      ['Open', own('palette', 'today', 'signals', 'looks', 'numbers', 'rules', 'settings', 'shortcuts')],
      ['Do', own('focus', 'quiet', 'edit')],
      ['Get around', [{ name: 'Go to a page', keys: [1, 2, 3, 4, 5, 6, 7, 8, 9].map(String), shown: ['1', '9'] }, { name: 'Close, or back to the dashboard', keys: ['escape'] }]],
      ['In your day', [{ name: 'Another day', keys: ['arrowleft', 'arrowright'] }, { name: 'Move what has no time yet by 15 minutes', keys: ['arrowup', 'arrowdown'] }, { name: 'Put it there', keys: ['enter'] }]],
      ['While you edit the layout', [{ name: 'Move the widget you are on', keys: ['arrowup', 'arrowdown', 'arrowleft', 'arrowright'] }, { name: 'Change its size', keys: ['shift+arrowup', 'shift+arrowdown', 'shift+arrowleft', 'shift+arrowright'], shown: ['shift+arrowright'] }, { name: 'Undo', keys: ['mod+z'] }, { name: 'Redo', keys: ['mod+y', 'mod+shift+z'] }]],
    ]
    if (caps.desktop) groups.push(['From any app', [...(s.paletteKey ? [{ name: 'Command bar', keys: [global(s.paletteKey)] }] : []), ...(s.showKey ? [{ name: 'Bring Pharos to the front', keys: [global(s.showKey)] }] : [])]])
    return groups
  }, [s.keys, s.paletteKey, s.showKey])
  const off = (Object.keys(KEYS) as KeyId[]).filter((id) => !keyFor(id, s.keys)).map((id) => KEYS[id].name)

  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      const what = pressed(e) ?? ''
      const mods = [(e.ctrlKey || e.metaKey) && 'mod', e.altKey && 'alt', e.shiftKey && 'shift'].filter((x): x is string => !!x)
      setDown({ caps: what ? capsOf(what).concat(mods) : mods, what })
      const writing = e.target instanceof HTMLInputElement
      if (what === keyFor('shortcuts', s.keys) && !writing && !e.repeat) { e.preventDefault(); e.stopPropagation(); ui({ sheet: 'none' }); return }
      // The command bar would open on top otherwise. Copying and the like go on working.
      if (what === keyFor('palette', s.keys)) { e.preventDefault(); e.stopPropagation() }
    }
    const clear = () => setDown({ caps: [], what: '' })
    let t: ReturnType<typeof setTimeout>
    const soon = () => { clearTimeout(t); t = setTimeout(clear, 220) }
    addEventListener('keydown', on, true); addEventListener('keyup', soon, true); addEventListener('blur', clear)
    return () => { clearTimeout(t); removeEventListener('keydown', on, true); removeEventListener('keyup', soon, true); removeEventListener('blur', clear) }
  }, [s.keys])

  const words = q.toLowerCase().split(/\s+/).filter(Boolean)
  const hit = (g: string, l: Line) => words.every((w) => `${g} ${l.name} ${l.keys.flatMap((k) => capsOf(k).map(signOf)).join(' ')}`.toLowerCase().includes(w))
  const shown = all.map(([g, l]) => [g, l.filter((x) => hit(g, x))] as const).filter(([, l]) => l.length)
  const meant = down.what ? all.flatMap(([, l]) => l).filter((l) => l.keys.includes(down.what)) : []
  const cap = (k: string, i: number) => <kbd key={i} className={cx('cap', k.length > 1 && !k.startsWith('arrow') && 'long', down.caps.includes(k) && 'lit')}>{signOf(k)}</kbd>
  return (
    <Dialog open onClose={() => ui({ sheet: 'none' })} title="Keys" className="wide shortcuts" footer={<><span className="grow quiet" role="status">{meant.length ? meant.map((l) => l.name).join(', ') : down.what && !words.length ? `${capsOf(down.what).map(signOf).join(' ')} does nothing yet` : 'Press a key to see what it does'}</span><Button small onClick={() => openSettings('keys')}>Change keys</Button></>}>
      <input type="search" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Find a key" placeholder="Find what you want to do" />
      <div className="cap-groups" data-first tabIndex={-1}>
        {shown.map(([g, l]) => (
          <section key={g}><h3>{g}</h3><ul>{l.map((x) => (
            <li key={x.name} className={cx(x.keys.includes(down.what) && 'now')}><span>{x.name}</span><span className="caps">{(x.shown ?? x.keys).map((k, i) => <span key={k}>{i > 0 && <small>{x.shown ? 'to' : ''}</small>}{capsOf(k).map(cap)}</span>)}</span></li>
          ))}</ul></section>
        ))}
        {!shown.length && <Empty title="No key for that">Everything can be found in the command bar as well.</Empty>}
      </div>
      {off.length > 0 && !words.length && <p className="fine">Without a key right now: {off.join(', ')}.</p>}
    </Dialog>
  )
}
