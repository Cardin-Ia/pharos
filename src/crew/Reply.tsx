import { Undo2 } from 'lucide-react'
import { Button } from '../ui/kit'
import { accept, decline, undoEntry } from './jobs'
import { crew, type Entry } from './state'
import type { Answer } from './talk'

/** What somebody of the crew says back, with a yes or no when it is an offer. `put` takes the next thing it says, or null when that was all. */
export function Reply({ reply, entry, put }: { reply?: Answer | null; entry?: Entry; put: (a: Answer | null) => void }) {
  return (
    <div className="mate-reply" role="status">
      <p>{reply?.text ?? entry?.text}</p>
      {entry?.detail && entry.state === 'offer' && <ul>{entry.detail.split('\n').slice(0, 8).map((l, i) => <li key={i}>{l}</li>)}</ul>}
      {reply?.save && <span className="btn-line"><Button small tone="main" onClick={() => { reply.save!(); put({ text: reply.yes ? 'On it.' : 'Written down.' }) }}>{reply.yes ?? 'Yes, save it'}</Button><Button small onClick={() => put(null)}>No</Button></span>}
      {entry?.state === 'offer' && <span className="btn-line"><Button small tone="main" onClick={() => { accept(entry.id); const e = crew().log.find((x) => x.id === entry.id)!; put({ text: e.state === 'failed' ? e.why! : `${e.text}.`, entry: entry.id }) }}>Yes please</Button><Button small onClick={() => { decline(entry.id); put(null) }}>Not now</Button></span>}
      {entry?.state === 'done' && entry.undo && <Button small onClick={() => { undoEntry(entry.id); put({ text: 'Put back as it was.' }) }}><Undo2 size={13} /> Undo</Button>}
    </div>
  )
}
