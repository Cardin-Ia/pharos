import { Monitor, Smartphone, Unlink } from 'lucide-react'
import qr from 'qrcode'
import { useEffect, useRef, useState } from 'react'
import { isDemo } from '../platform/storage'
import { onApple, useInstall } from '../platform/install'
import { useData } from '../store/data'
import { canAsk, setLinked, useLinked, useLinkedHub } from '../store/linked'
import { toast, ui } from '../store/ui'
import { Button, Dialog, Row } from '../ui/kit'
import { Companion, HubDeck } from './Companion'
import { makeCopy } from './copy'
import { PairForm } from './PairForm'
import './companion.css'

/** The shared buttons of the desktop app, inside the deck of the website. */
export function LinkedDeck() {
  const link = useLinkedHub()
  if (link.status === 'removed') return <p className="quiet">The desktop app does not know this browser any more. <button type="button" className="link" onClick={() => { setLinked(null); ui({ sheet: 'settings', settingsTab: 'phone' }) }}>Pair it again</button></p>
  return <>{link.status === 'looking' && <p className="quiet" role="status">{link.hub.deck ? 'The desktop app does not answer right now.' : 'Looking for the desktop app.'} <button type="button" className="link" onClick={link.wake}>Try now</button></p>}<HubDeck link={link} failed={(t) => toast(t, 'bad')} /></>
}

/** The same view a phone gets from the computer, on top of this page. */
export function LinkedView() {
  const link = useLinkedHub()
  const box = useRef<HTMLDialogElement>(null)
  useEffect(() => { box.current?.showModal() }, [])
  const close = () => useLinked.setState({ open: false })
  if (!link.paired) return null
  return <dialog ref={box} className="linked" aria-label="Your computer" onCancel={(e) => { if (e.target === box.current) { e.preventDefault(); close() } }}><Companion url={link.paired.url} link={link} close={close} gone={() => setLinked(null)} /></dialog>
}

const HERE = 'http://127.0.0.1:4273'
/** Settings in a browser: the desktop app on this computer or nearby, a copy for a phone, and the home screen. */
export function LinkSettings() {
  const link = useLinkedHub(!!useLinked((s) => s.paired))
  const [form, setForm] = useState<'here' | 'near' | null>(null)
  const [copy, setCopy] = useState(false)
  const { installed, canInstall } = useInstall()
  const small = matchMedia('(pointer: coarse)').matches
  const ask = (where: 'here' | 'near') => (
    <Row title={where === 'here' ? 'The desktop app on this computer' : 'Your computer, over the Wi-Fi'} wide={form === where}
      hint={where === 'here' ? 'Its deck shows up next to this one, so this page can open apps and run macros through it.' : 'Your deck, tasks, dates and signals from Pharos on your computer, kept up to date while both are on the same Wi-Fi.'}>
      {!canAsk(where) ? <small className="quiet">{where === 'here' ? 'Safari does not let a website talk to an app on the same computer. Chrome, Edge and Firefox do.' : 'This browser does not let a website reach a computer at home. Scan the code on your computer with the camera instead. That opens a page that can.'}</small>
        : form === where ? <div className="pair-form"><p>{where === 'here' ? 'In the desktop app, open Settings, Phone, and switch on "The website in a browser". Then type the code it shows.' : 'In Pharos on your computer, open Settings, Phone, switch on both "Phone and second screen" and "The website in a browser", type what it shows, and say yes there.'} Your browser may ask whether this page may reach {where === 'here' ? 'apps on this device' : 'devices on your network'}. It has to be allowed.</p>
          <PairForm url={where === 'here' ? HERE : undefined} kind="web" done={(p) => { setLinked(p); setForm(null); toast('Paired with your computer.', 'good') }} /></div>
          : <Button small disabled={isDemo} onClick={() => setForm(where)}>Pair</Button>}
    </Row>
  )
  return (
    <>
      <p className="fine">{small ? 'Pharos works on this phone by itself, with no computer on. Pair it as well, and your computer is at hand too.' : 'Pharos in a browser works by itself. Paired with the desktop app, it can do more.'}</p>
      {link.paired ? <Row title="Paired with your computer" hint={link.status === 'on' ? `Connected to ${link.paired.url.replace('http://', '')}` : link.status === 'removed' ? 'It was removed there. Pair it again.' : 'It does not answer right now.'}><span className="btn-line"><Button small tone="main" onClick={() => { ui({ sheet: 'none' }); useLinked.setState({ open: true }) }}><Monitor size={14} /> Open</Button><Button small onClick={() => setLinked(null)}><Unlink size={14} /> Forget</Button></span></Row>
        : <>{!small && ask('here')}{ask('near')}</>}
      {!small && <Row title="Take a copy to your phone" hint="Open tasks, coming dates, reminders and notes, in one QR code. It is a copy of now. After that, each goes its own way."><Button small onClick={() => setCopy(true)}><Smartphone size={14} /> Show the code</Button></Row>}
      {!installed && !canInstall && small && <Row title="On your home screen" hint={onApple() ? 'In Safari, press Share, then Add to Home Screen. Do it before you put anything in: iPhone keeps an app on the home screen apart from Safari, so each has its own tasks and notes.' : 'Open the menu of your browser and choose Install app, or Add to Home screen. It then opens like an app and works without a connection.'} />}
      <p className="fine">Two browsers cannot find each other without a server in between, and Pharos has none. So a phone stays in step only with the desktop app, on the same Wi-Fi. To move everything between browsers, use Export and Import under Your data.</p>
      {copy && <CopyBox close={() => setCopy(false)} />}
    </>
  )
}

const names = (l: string[]) => l.slice(0, 12).map((x) => `"${x}"`).join(', ') + (l.length > 12 ? ` and ${l.length - 12} more` : '')
function CopyBox({ close }: { close: () => void }) {
  const d = useData()
  const [got, set] = useState<(Awaited<ReturnType<typeof makeCopy>> & { img: string }) | null>(null)
  useEffect(() => { void makeCopy(d).then(async (c) => set({ ...c, img: await qr.toDataURL(c.url, { margin: 2, width: 880, errorCorrectionLevel: 'L' }) })) }, [d])
  return (
    <Dialog open onClose={close} title="Take a copy to your phone" footer={<><span className="grow" /><Button tone="main" onClick={close}>Done</Button></>}>
      {!got ? <p role="status">Making the code.</p> : !got.sent ? <p>{got.left ? 'What you have is too long for one code.' : got.repeats ? 'There is nothing to take along but reminders that repeat.' : 'There is nothing open to take along yet.'}</p> : <div className="copy-qr"><img src={got.img} alt="QR code with a copy of your tasks, dates, reminders and notes" /><p>Scan it with the camera of your phone. Pharos opens there and asks before it adds anything.</p>
        <p className="fine">{got.sent} {got.sent === 1 ? 'thing is' : 'things are'} in the code. It is all inside the picture and is not sent to anyone, so do not share the picture itself.</p></div>}
      {got && (got.left > 0 || got.cut.length > 0 || got.repeats > 0) && <div className="fine" role="status">
        {got.cut.length > 0 && <p>Too long, so only the start goes along: {names(got.cut)}.</p>}
        {got.left > 0 && <p>{got.left} did not fit and {got.left === 1 ? 'stays' : 'stay'} here: {names(got.out)}.</p>}
        {got.repeats > 0 && <p>{got.repeats === 1 ? 'One reminder that repeats stays' : `${got.repeats} reminders that repeat stay`} here.</p>}
        <p>Use Export under Your data to take everything.</p></div>}
    </Dialog>
  )
}
