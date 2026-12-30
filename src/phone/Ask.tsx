import { Mic, Send, Square } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { BUDDIES } from '../buddies/list'
import { useModel } from '../ask-model/connection'
import { canListen, listen } from '../crew/hear'
import { Reply } from '../crew/Reply'
import { useCrew } from '../crew/state'
import { answer, type Answer } from '../crew/talk'
import { useSettings } from '../store/settings'
import { ui } from '../store/ui'
import { Dialog, IconButton } from '../ui/kit'
import { buzz } from './buzz'

const IDEAS = ['What is due today?', 'Plan my day', 'What is on tomorrow?', 'Will it rain?', 'Set a timer for 10 minutes', 'Find ']
interface Turn { n: number; q: string; a: Answer | null }

/** A talk with the buddy, for a phone. It answers from what is kept here, so it works without a connection. */
export default function Ask() {
  const id = useSettings((s) => s.buddy.id), speech = useSettings((s) => s.allow?.speech !== false), log = useCrew((s) => s.log)
  const who = BUDDIES.find((b) => b.id === id) ?? BUDDIES[0]!, model = useModel((s) => s.choice)
  const [turns, setTurns] = useState<Turn[]>([]), [q, setQ] = useState(''), [hears, setHears] = useState(false), [why, setWhy] = useState('')
  const [net, setNet] = useState(navigator.onLine)
  const field = useRef<HTMLInputElement>(null), end = useRef<HTMLDivElement>(null), mic = useRef<(() => void) | null>(null), work = useRef(new AbortController()), count = useRef(0)
  useEffect(() => { const c = work.current = new AbortController(); return () => { c.abort(); mic.current?.() } }, [])
  useEffect(() => { const see = () => setNet(navigator.onLine); addEventListener('online', see); addEventListener('offline', see); return () => { removeEventListener('online', see); removeEventListener('offline', see) } }, [])
  useEffect(() => { end.current?.scrollIntoView({ block: 'end' }) }, [turns])
  const put = (n: number, a: Answer) => setTurns((all) => all.map((t) => (t.n === n ? { ...t, a } : t)))
  const waiting = turns.some((t) => !t.a)
  const send = async (text: string) => {
    if (!text.trim() || waiting) return
    const n = ++count.current, { signal } = work.current
    buzz(); setQ(''); setWhy(''); setTurns((all) => [...all.slice(-19), { n, q: text.trim(), a: null }])
    try { const a = await answer(who.id, text, signal); if (!signal.aborted) put(n, a) } catch (e) { if (!signal.aborted) put(n, { text: e instanceof Error ? e.message : 'That did not work.' }) }
  }
  const talk = () => { if (mic.current) { mic.current(); return } setWhy(''); setHears(true); mic.current = listen(setQ, (no) => { mic.current = null; setHears(false); if (no) setWhy(no); field.current?.focus() }) }
  const idea = (t: string) => { if (t.endsWith(' ')) { setQ(t); field.current?.focus() } else void send(t) }
  return (
    <Dialog open onClose={() => ui({ sheet: 'none' })} title={`Ask ${who.name}`} className="pocket ask-sheet" footer={
      <form onSubmit={(e) => { e.preventDefault(); void send(q) }}>
        <input ref={field} value={q} onChange={(e) => setQ(e.target.value)} aria-label={`Ask or tell ${who.name} something`} placeholder="Ask, or say what to do" maxLength={400} enterKeyHint="send" autoComplete="off" />
        {canListen && speech && net && <IconButton type="button" label={hears ? 'Stop listening' : 'Say it. Your browser turns speech into text, some send the sound to their maker for that.'} aria-pressed={hears} onClick={talk}>{hears ? <Square size={18} /> : <Mic size={20} />}</IconButton>}
        <IconButton type="submit" label="Send" className="ask-send" disabled={!q.trim() || waiting}><Send size={20} /></IconButton>
      </form>}>
      <div className="ask-log" role="log" aria-label="What was said">
        <div className="ask-hello"><img src={`./buddies/${who.id}.webp`} alt="" width={42} height={60} /><p>{who.hello}</p></div>
        {turns.map((t) => <div key={t.n} className="ask-turn"><p className="ask-q">{t.q}</p>{t.a ? <Reply reply={t.a} entry={log.find((e) => e.id === t.a!.entry)} put={(a) => put(t.n, a ?? { text: 'Fine, I leave it as it is.' })} /> : <p className="fine">Thinking</p>}</div>)}
        <div ref={end} />
      </div>
      {why && <p role="alert" className="fine">{why}</p>}
      <div className="ask-ideas" role="group" aria-label="Things to ask">{IDEAS.map((t) => <button key={t} type="button" disabled={waiting} onClick={() => idea(t)}>{t.endsWith(' ') ? 'Find something' : t}</button>)}</div>
      <p className="fine">{!net ? 'No connection right now. This works from what is kept on this phone.' : model?.on && model.model ? `Answers come from this phone first. What it cannot answer goes to your model${model.share ? ', with your schedule' : ''}.` : 'Answers come from what is kept on this phone, also without a connection.'}</p>
    </Dialog>
  )
}
