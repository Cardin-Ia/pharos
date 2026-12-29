import { ArrowUpRight, PictureInPicture2, RotateCw } from 'lucide-react'
import { useContext, useEffect, useRef, useState } from 'react'
import { cannotFrame, refuses, sandbox, toEmbed, type Embed } from '../../../core/embed'
import { platform } from '../../../platform'
import { Elsewhere } from '../../../popout/Offer'
import { popOut, usePlaysHere } from '../../../popout/pops'
import { setWidget } from '../../../store/contents'
import { toast } from '../../../store/ui'
import { Button, cx, Empty, IconButton } from '../../../ui/kit'
import { ThisWidget, useMine } from '../../options'
import { options } from '../webpage'

/** The address is one of the widget's own settings, so it goes along with it and Undo knows about it. */
export default function WebPage() {
  const o = useMine(options)
  const w = useContext(ThisWidget)
  const at = o.url.trim()
  const [text, setText] = useState(at)
  const [round, setRound] = useState(0)
  useEffect(() => setText(at), [at])
  const e = at ? toEmbed(at) : null
  const here = usePlaysHere(w?.id ?? '')
  const go = () => {
    const t = text.trim()
    if (!t) { if (w) setWidget(w.id, { url: undefined, fine: undefined }); return }
    const next = toEmbed(t)
    if (!next) { toast('That is not a web address.', 'bad'); return }
    if (next.open === at) setRound(round + 1)
    else if (w) setWidget(w.id, { url: next.open, fine: undefined })
  }
  return (
    <div className="webpage">
      {(o.bar || !e) && <form className="web-bar" onSubmit={(x) => { x.preventDefault(); go() }}>
        <input inputMode="url" aria-label="Address" placeholder="A YouTube, Spotify or web address" value={text} spellCheck={false} autoComplete="off" onFocus={(x) => x.target.select()} onChange={(x) => setText(x.target.value)} />
        {e && <>{here && w && platform.role === 'main' && <IconButton label="Pop out" onClick={() => void popOut(`w:${w.id}`)}><PictureInPicture2 size={15} /></IconButton>}<IconButton label="Load it again" onClick={() => setRound(round + 1)}><RotateCw size={14} /></IconButton><IconButton label="Open in the browser" onClick={() => platform.openUrl(e.open)}><ArrowUpRight size={15} /></IconButton></>}
      </form>}
      {e && !here ? <Elsewhere id={w!.id} what={e.kind === 'page' ? 'The page' : 'The player'} /> : e ? <Frame key={`${e.src} ${round}`} e={e} fine={w?.set?.fine === true} setFine={() => { if (w) setWidget(w.id, { fine: true }) }} /> : <Empty title="A page of your choice">Paste a link to a video, an album or a page. Some sites do not allow this, and then it opens in your browser.</Empty>}
    </div>
  )
}

/**
 * A browser never says that a site refused: the frame loads an error page and reports that all is well. So the ones that
 * are known to refuse are not tried, one that does not answer is noticed, and for the rest the way out stays in sight
 * until the page shows a sign of life or the person says that it is fine.
 */
function Frame({ e, fine, setFine }: { e: Embed; fine: boolean; setFine: () => void }) {
  const frame = useRef<HTMLIFrameElement>(null)
  const [state, setState] = useState<'wait' | 'slow' | 'here' | 'sure' | 'ours'>('wait')
  const [anyway, setAnyway] = useState(false)
  const no = cannotFrame(e, location.origin)
  const known = refuses(e)
  useEffect(() => {
    if (state !== 'wait') return
    const t = setTimeout(() => setState('slow'), 12_000)
    return () => clearTimeout(t)
  }, [state])
  const loaded = () => {
    const win = frame.current?.contentWindow
    // Only a page from our own address can be read from here. A player never should be one, and then it has to go.
    let own = false
    try { own = !!win && win.location.href !== 'about:blank' } catch { /* As it should be. */ }
    if (own) { setState('ours'); return }
    // A page with frames of its own is really there. An error page has none.
    setState(e.kind !== 'page' || (win?.length ?? 0) > 0 ? 'sure' : 'here')
  }
  const out = <Button small onClick={() => platform.openUrl(e.open)}>Open in the browser <ArrowUpRight size={14} /></Button>
  if (no || state === 'ours') return <Empty title="This one opens in the browser" action={out}>{no ?? 'Pharos cannot show itself.'}</Empty>
  if (known && !anyway) return <Empty title={`${e.host} does not allow this`} action={<span className="btn-line">{out}<Button small onClick={() => setAnyway(true)}>Try anyway</Button></span>}>The site keeps itself out of other pages. Links to one video, song or album from YouTube and Spotify do work.</Empty>
  const offer = !fine && (state === 'slow' || state === 'here')
  return (
    <div className={cx('web-frame', e.kind === 'spotify' && 'spotify')}>
      {state === 'wait' && <div className="loading" role="status" aria-label="Loading"><i /><i /><i /></div>}
      <iframe ref={frame} src={e.src} title={e.host} sandbox={sandbox(e)} onLoad={loaded} loading="lazy" allow="encrypted-media; fullscreen; picture-in-picture"
        // YouTube only plays when it is told which site it is on. Nobody else needs to know.
        referrerPolicy={e.kind === 'youtube' ? 'strict-origin-when-cross-origin' : 'no-referrer'} />
      {offer && <p className="web-out" role="status"><span>{state === 'slow' ? 'This is taking long. Are you online?' : 'A page in here cannot keep anything, so signing in may not work. If it stays blank, the site does not allow this.'}</span><button type="button" className="link" onClick={() => platform.openUrl(e.open)}>Open in a window</button>{state === 'here' && <button type="button" className="link" onClick={setFine}>It is fine</button>}</p>}
    </div>
  )
}
