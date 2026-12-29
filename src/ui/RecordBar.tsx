import { Plus, Square, X } from 'lucide-react'
import { MAX_STEPS } from '../core/actions'
import type { Step } from '../core/types'
import { finish, record, useRecorder } from '../engine/recorder'
import { sayStep } from '../engine/run'
import { useDeck } from '../store/deck'
import { ui } from '../store/ui'
import { Button, IconButton, Menu } from './kit'

const ask = (title: string, step: (v: string) => Step) => ui({ askText: { title, value: '', yes: 'Add', max: 500, done: (v) => { ui({ askText: null }); if (v?.trim()) record(step(v.trim())) } } })

/** Floats while a button is being recorded. Closing it throws the recording away, stopping it opens the editor. */
export function RecordBar() {
  const { board, steps } = useRecorder()
  const name = useDeck((d) => (board ? d.boards[board]?.name : ''))
  if (!board) return null
  const last = steps.at(-1)
  return (
    <div className="rec-bar" role="region" aria-label="Recording">
      <i aria-hidden />
      <p role="status"><b>{steps.length ? `${steps.length} step${steps.length === 1 ? '' : 's'}` : `Recording for ${name}`}</b><small>{last ? sayStep(last).split('\n')[0] : 'Press buttons, open pages, change the look or start a timer.'}</small></p>
      <Menu className="btn small" label="Add a step by hand" trigger={<><Plus size={14} /> Add</>} items={[
        { label: 'Open an app', disabled: steps.length >= MAX_STEPS, run: () => ask('Which app?', (target) => ({ type: 'app', target })) },
        { label: 'Open a file or folder', run: () => ask('Which file or folder?', (path) => ({ type: 'file', path })) },
        { label: 'Copy a text', run: () => ask('Which text?', (text) => ({ type: 'copy', text })) },
        { label: 'Wait a second', run: () => record({ type: 'wait', ms: 1000 }) },
      ]} />
      <Button small tone="main" disabled={!steps.length} onClick={() => finish()}><Square size={13} /> Stop</Button>
      <IconButton label="Throw the recording away" onClick={() => finish(false)}><X size={16} /></IconButton>
    </div>
  )
}
