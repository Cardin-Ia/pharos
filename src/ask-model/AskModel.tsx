import { useEffect, useRef, useState } from 'react'
import { classEvents } from '../engine/everyday'
import { eventsElsewhere } from '../engine/links'
import { useData } from '../store/data'
import { useLive } from '../store/live'
import { Button } from '../ui/kit'
import { describe, saveCapture } from '../ui/save'
import { ask, useModel, type Choice } from './connection'
import { upcoming, type Reply } from './content'
import { reason } from './provider'
import './model.css'

export function schedule() {
  const now = Date.now()
  const { tasks, deadlines } = useData.getState()
  const mine = useLive.getState().calendar.data?.events ?? []
  const known = [...mine, ...eventsElsewhere(mine)]
  return upcoming({ tasks, deadlines, events: [...known, ...classEvents(now, known, 15)] }, now)
}

export function AskModel({ q, close }: { q: string; close: () => void }) {
  const choice = useModel((s) => s.choice)
  if (!choice?.on || !choice.model) return null
  return <Question key={JSON.stringify([choice, q])} q={q} choice={choice} close={close} />
}

function Question({ q, choice, close }: { q: string; choice: Choice; close: () => void }) {
  const [reply, setReply] = useState<Reply>()
  const [status, say] = useState('')
  const [busy, setBusy] = useState(false)
  const active = useRef<AbortController | null>(null)
  useEffect(() => () => active.current?.abort(), [])
  const send = async () => {
    if (active.current) return
    const job = active.current = new AbortController()
    setBusy(true)
    say('Waiting for your model…')
    try {
      setReply(await ask(choice, q, schedule, job.signal))
      say('')
    } catch (e) { say(reason(e)) }
    finally { setBusy(false); active.current = null }
  }
  // Native buttons stay outside the command list. Enter in the search field cannot send or accept.
  return (
    <div className="model-question" onKeyDown={(e) => e.stopPropagation()}>
      <div className="answer" role="status">
        {reply ? reply.kind === 'text' ? <span>{reply.text}</span> : <><small>Suggested by your model</small><b>{describe(reply)}</b></> :
          <><small>{choice.share ? 'Sends your question and two weeks of task, deadline and event titles and dates.' : 'Sends only your question.'}</small>{status && <span>{status}</span>}</>}
      </div>
      {busy ? <Button onClick={() => active.current?.abort()}>Cancel</Button> : !reply ? <Button onClick={send}>Ask your model</Button> :
        reply.kind !== 'text' && <Button tone="main" onClick={() => { close(); saveCapture(reply) }}>Save {reply.kind}</Button>}
    </div>
  )
}
