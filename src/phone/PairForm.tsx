import { type FormEvent, type ReactNode, useEffect, useRef, useState } from 'react'
import { NoLink, pair, readAddress, whyNot, type Paired } from '../link/client'

export const deviceName = () => { const u = navigator.userAgent; return /iPad/.test(u) ? 'iPad' : /iPhone/.test(u) ? 'iPhone' : /Android/.test(u) ? (/Mobile/.test(u) ? 'Android phone' : 'Android tablet') : /Windows/.test(u) ? 'Windows browser' : /Mac/.test(u) ? 'Mac browser' : 'Browser' }
const why = (e: unknown, url: string, by: 'code' | 'scan') => {
  const s = e instanceof NoLink ? e.status : -1
  if (s === 0) return whyNot(url)
  if (s === 401 || s === -1) return by === 'scan' ? 'That picture is used up or too old. Scan the one on the computer now, or type the code.' : 'That code is not right. Look at the computer for the one of now.'
  if (s === 423) return 'Websites are switched off there. On the computer, in Settings, under Phone, switch on "The website in a browser", then try again.'
  if (s === 403) return 'It was not let in on the computer.'
  if (s === 429) return 'Too many tries. Wait a minute, then use a new code.'
  return 'Your computer could not finish that. Try again.'
}

/** Pairs with the code on the computer's screen. `secret` is what a scanned picture brought, and then nothing has to be typed. */
export function PairForm({ url, secret, kind, done, children }: { url?: string; secret?: string; kind: 'phone' | 'web'; done: (p: Paired) => void; children?: ReactNode }) {
  const [at, setAt] = useState('')
  const [code, setCode] = useState('')
  const [name, setName] = useState(deviceName)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const went = useRef(false)
  const go = async (to: string, word: string, by: 'code' | 'scan') => {
    setBusy(true); setError('')
    try { done(await pair(to, word, by, name.trim() || deviceName(), kind)) } catch (e) { setError(why(e, to, by)); setCode('') }
    setBusy(false)
  }
  useEffect(() => { if (url && secret && !went.current) { went.current = true; void go(url, secret, 'scan') } }, [url, secret]) // eslint-disable-line react-hooks/exhaustive-deps
  const submit = (e: FormEvent) => {
    e.preventDefault()
    const a = url ? { url } : readAddress(at)
    if (!a) { setError('That address does not look right. The computer shows one like 192.168.1.20:4272.'); return }
    void go(a.url, code.replace(/\D/g, ''), 'code')
  }
  return (
    <form className="pp-form" onSubmit={submit}>
      {!url && <label>Address<input value={at} inputMode="url" autoCapitalize="none" autoComplete="off" spellCheck={false} placeholder="192.168.1.20:4272" required onChange={(e) => setAt(e.target.value)} /></label>}
      <label>Code<input className="pp-code" value={code} inputMode="numeric" autoComplete="one-time-code" maxLength={7} placeholder="000 000" required onChange={(e) => setCode(e.target.value)} /></label>
      <label>Name for this device<input value={name} maxLength={40} autoComplete="off" onChange={(e) => setName(e.target.value)} /></label>
      <button type="submit" className="pp-go" disabled={busy || code.replace(/\D/g, '').length !== 6}>{busy ? (kind === 'web' ? 'Look at the desktop app' : 'Pairing') : 'Pair'}</button>
      <p className="pp-say" role="status">{error}</p>
      {children}
    </form>
  )
}
