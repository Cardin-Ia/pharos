import { copyTextToClipboard } from '../platform/copy'
import { Check, Copy, Link } from 'lucide-react'
import qr from 'qrcode'
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { useCalm } from '../ui/calm'
import { activeProfile, countWidgets, useLayout, type Profile } from '../store/layout'
import { uid } from '../store/persist'
import { settings, useSettings } from '../store/settings'
import { toast, ui, useUi } from '../store/ui'
import { applyTheme, findTheme, type Theme } from '../theme/themes'
import { Button, cx, Dialog, Segmented } from '../ui/kit'
import { Icon } from '../ui/Icon'
import { WIDGETS } from '../widgets'
import { layoutCode, leftOut, readCode, themeCode, type Shared } from './code'

/** Where a link leads. The desktop app has no address of its own, so its links go to the website. */
const link = (code: string) => `${/^https?:$/.test(location.protocol) ? location.origin + location.pathname : 'https://cardin-ia.github.io/pharos/'}#share=${code}`
const copy = (text: string, said: string) => copyTextToClipboard(text).then(() => toast(said, 'good'), () => toast('The browser did not allow copying. Select the code and copy it by hand.', 'bad'))
/** What a QR code can hold and a phone can still read off a screen. */
const QR_MOST = 1500

type Tab = 'theme' | 'layout' | 'code'
export default function Share() {
  const from = useUi((s) => s.settingsTab)
  const handed = useUi((s) => s.shared)
  const [tab, setTab] = useState<Tab>(handed ? 'code' : from === 'layout' || from === 'code' ? from : 'theme')
  const close = () => ui({ sheet: 'none', shared: '' })
  return (
    <Dialog open onClose={close} title={handed ? 'Someone shared this with you' : 'Share'} className="wide share">
      {!handed && <Segmented label="What" value={tab} set={setTab} options={[{ id: 'theme', name: 'Your theme' }, { id: 'layout', name: 'Your layout' }, { id: 'code', name: 'Use a code' }]} />}
      {tab === 'code' ? <Use handed={handed} close={close} /> : <Give kind={tab} key={tab} />}
    </Dialog>
  )
}

function Give({ kind }: { kind: 'theme' | 'layout' }) {
  const { theme, customThemes, background } = useSettings()
  const profile = activeProfile(useLayout())
  const now = findTheme(theme, customThemes)
  const code = useMemo(() => (kind === 'theme' ? themeCode({ ...now, background: background ?? now.background }) : layoutCode(profile)), [kind, now, background, profile])
  const shared = useMemo(() => readCode(code), [code])
  const url = link(code)
  const [img, setImg] = useState('')
  useEffect(() => { let on = true; setImg(''); if (url.length <= QR_MOST) void qr.toDataURL(url, { margin: 1, width: 400, errorCorrectionLevel: 'L' }).then((x) => { if (on) setImg(x) }); return () => { on = false } }, [url])
  const lost = background === 'image' || background === 'video' || (!background && /image|video/.test(now.background))
  if ('why' in shared) return <p className="fine">{kind === 'layout' && countWidgets([profile]) ? 'This layout is too big for a code. Save a copy in Settings, under Your data, instead.' : 'There is nothing to share in this layout yet. Add a widget first.'}</p>
  const less = 'layout' in shared ? leftOut(profile, shared.layout) : ''
  return (
    <div className="share-two">
      <Preview shared={shared} />
      <div className="share-side">
        <div><h3>In the code</h3><p>{kind === 'theme' ? 'The colors, fonts, shapes, movement and background of this theme.' : 'Which kinds of widgets there are, how big they are and where they stand on a wide screen, which ones show only on a phone or only on a wide screen, and choices like "seconds" or "list".'}</p></div>
        <div><h3>Not in it</h3><p>{kind === 'theme' ? `The name you gave it, and pictures or videos of yours.${lost ? ' Your own background becomes a gradient.' : ''}` : `Names of layouts, pages and widgets, photos, tasks, notes, addresses, connections, deck buttons and everything else that is yours. Smaller screens get the same order, worked out from the wide one.${less && ` ${less}`}`}</p></div>
        <textarea readOnly rows={3} value={code} aria-label="The code" onFocus={(e) => e.currentTarget.select()} />
        <div className="btn-line"><Button tone="main" onClick={() => void copy(code, 'The code is copied.')}><Copy size={15} /> Copy the code</Button><Button onClick={() => void copy(url, 'The link is copied.')}><Link size={15} /> Copy a link</Button></div>
        {img ? <figure className={cx('share-qr', url.length > 500 && 'tall')}><img src={img} alt="QR code with the link" width={url.length > 500 ? 236 : 132} /><figcaption>Point a camera at it to open the same preview. Nothing is sent anywhere, all of it is in the code.</figcaption></figure>
          : url.length > QR_MOST && <p className="fine">This layout is too big for a QR code. The code and the link hold the same.</p>}
      </div>
    </div>
  )
}

function Use({ handed, close }: { handed: string; close: () => void }) {
  const [text, setText] = useState(handed)
  const got = useMemo(() => (text.trim() ? readCode(text) : null), [text])
  return (
    <>
      {!handed && <textarea data-first rows={3} value={text} onChange={(e) => setText(e.target.value)} aria-label="Code or link" placeholder="Paste a code or a link here" spellCheck={false} />}
      {got && 'why' in got && <p className="warn" role="alert">{got.why}</p>}
      {!got && <p className="fine">You see what is in it first. Nothing changes until you say so.</p>}
      {got && !('why' in got) && (
        <div className="share-two">
          <Preview shared={got} />
          <div className="share-side">
            <div><h3>{'theme' in got ? got.builtIn ? got.theme.name : 'A theme' : 'A layout'}</h3><p>{'theme' in got ? got.builtIn ? 'One of the themes that came with Pharos.' : 'It is added to your themes. Yours stay as they are.' : `${count(got.layout)}. It is added as a layout of its own. Yours stay as they are.`}</p></div>
            {'layout' in got && <ul className="share-kinds">{kinds(got.layout).map(([t, n]) => <li key={t}><Icon name={WIDGETS[t]!.icon} size={14} />{WIDGETS[t]!.name}{n > 1 && <small>{n}</small>}</li>)}</ul>}
            <p className="fine">A code can only change how things look and where they stand. It cannot hold commands, buttons, rules or addresses.</p>
            <div className="btn-line"><Button tone="main" onClick={() => { take(got); close() }}><Check size={15} /> Use it</Button><Button onClick={close}>Leave it</Button></div>
          </div>
        </div>
      )}
    </>
  )
}

const kinds = (p: Profile) => { const n = new Map<string, number>(); for (const g of p.pages) for (const it of g.items) for (const w of it.widgets) n.set(w.type, (n.get(w.type) ?? 0) + 1); return [...n].sort((a, b) => b[1] - a[1]) }
const count = (p: Profile) => { const n = kinds(p).reduce((a, [, x]) => a + x, 0), g = p.pages.length; return `${n} widget${n === 1 ? '' : 's'} on ${g} page${g === 1 ? '' : 's'}` }

/** Adds what was shared next to what is there, and offers the way back. */
export function take(x: Exclude<Shared, { why: string }>) {
  if ('theme' in x) {
    const { theme, background, saveTheme, set } = settings()
    const id = x.builtIn ?? `my-${uid()}`
    if (x.builtIn) set({ theme: id, background: null }); else { saveTheme({ ...x.theme, id }); set({ background: null }) }
    toast(`${x.theme.name} is on.`, 'good', { label: 'Undo', run: () => { if (!x.builtIn) settings().removeTheme(id); settings().set({ theme, background }) } })
    return
  }
  const before = useLayout.getState().active
  const fresh = new Map<string, string>()
  // New ids every time, so using the same code twice makes two layouts.
  const again = (o: string) => { if (!fresh.has(o)) fresh.set(o, uid()); return fresh.get(o)! }
  const p: Profile = { ...x.layout, id: again(x.layout.id), page: again(x.layout.page), pages: x.layout.pages.map((g) => ({ ...g, id: again(g.id), items: g.items.map((it) => ({ ...it, id: again(it.id), widgets: it.widgets.map((w) => ({ ...w, id: again(w.id) })) })), layouts: Object.fromEntries(Object.entries(g.layouts).map(([k, l]) => [k, l!.map((c) => ({ ...c, i: again(c.i) }))])) })) }
  useLayout.setState((s) => ({ profiles: [...s.profiles, p], active: p.id }))
  toast('The shared layout is on.', 'good', { label: 'Undo', run: () => { useLayout.getState().removeProfile(p.id); useLayout.getState().setProfile(before) } })
}

function Preview({ shared }: { shared: Exclude<Shared, { why: string }> }) {
  return 'theme' in shared ? <ThemeView t={shared.theme} /> : <LayoutView p={shared.layout} />
}

/** A small piece of the page, dressed in the theme. Only this box wears it. */
function ThemeView({ t }: { t: Theme }) {
  const box = useRef<HTMLDivElement>(null)
  const calm = useCalm()
  useLayoutEffect(() => { if (box.current) applyTheme(t, { calm, lowPower: false }, box.current) }, [t, calm])
  return (
    <div className="share-theme" ref={box} role="img" aria-label={`Preview of the theme: ${t.dark ? 'dark' : 'light'}, ${t.fonts.display}`}>
      <div className="card"><div className="card-in"><h2>9:41</h2><p>Lunch at the marina</p><span className="fillbar"><i style={{ width: '62%' }} /></span></div></div>
      <div className="card"><div className="card-in"><ul><li><i className="tick" aria-hidden /> Call home</li><li><i className="tick" data-on aria-hidden><Check size={13} strokeWidth={3} /></i> Buy stamps</li></ul><span className="btn small main">Start</span><span className="btn small">Later</span></div></div>
    </div>
  )
}

/** Each page as a small plan with its widgets at their places. */
function LayoutView({ p }: { p: Profile }) {
  return (
    <div className="share-plans">{p.pages.map((g) => {
      const l = g.layouts.lg ?? []
      const rows = Math.max(1, ...l.map((c) => c.y + c.h))
      return (
        <figure key={g.id}>
          {p.pages.length > 1 && <figcaption>{g.name}</figcaption>}
          <div className="share-plan" style={{ '--rows': rows } as CSSProperties}>{l.map((c) => {
            const it = g.items.find((i) => i.id === c.i)!, def = WIDGETS[it.widgets[0]!.type]!
            return <span key={c.i} className={cx(c.w < 3 && 'slim')} style={{ gridArea: `${c.y + 1} / ${c.x + 1} / span ${c.h} / span ${c.w}` }}><Icon name={def.icon} size={15} /><b>{def.name}</b>{it.widgets.length > 1 && <small>and {it.widgets.length - 1} more behind it</small>}{it.on && <small>{it.on === 'phone' ? 'Only on a phone' : 'Only on a wide screen'}</small>}</span>
          })}</div>
        </figure>
      )
    })}</div>
  )
}
