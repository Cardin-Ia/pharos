import { copyTextToClipboard } from '../platform/copy'
import { ArrowUpRight, Check, Copy } from 'lucide-react'
import { useState } from 'react'
import type { Guide as Way } from '../connect/guides'
import { platform } from '../platform'
import { Button } from './kit'

function CopyValue({ name, value }: { name: string; value: string }) {
  const [done, setDone] = useState(false)
  const copy = () => void copyTextToClipboard(value).then(() => { setDone(true); setTimeout(() => setDone(false), 1800) }, () => {})
  return <span className="guide-copy"><small>{name}</small><code>{value}</code><Button small aria-label={`Copy ${name}`} onClick={copy}>{done ? <Check size={13} /> : <Copy size={13} />} {done ? 'Copied' : 'Copy'}</Button></span>
}
/** Numbered, one thing at a time, with what has to be typed there ready to copy. */
export function Guide({ guide, brief }: { guide: Way; brief?: boolean }) {
  if (brief) return <div className="fine"><p>{guide.time}</p>{guide.steps.map(step => <p key={step.text}>{step.text}</p>)}</div>
  return (
    <>
      <p className="fine">{guide.time}</p>
      <ol className="guide">{guide.steps.map((x, i) => <li key={i}>{x.text}{x.url && <span className="guide-open"><Button small onClick={() => platform.openUrl(x.url!)}>{x.open ?? 'Open'} <ArrowUpRight size={13} aria-hidden /></Button></span>}{x.copy?.map((c) => <CopyValue key={c.name} {...c} />)}</li>)}</ol>
    </>
  )
}
export const Wrong = ({ guide }: { guide: Way }) => (guide.wrong ? <details className="advanced wrong"><summary>If it does not work</summary><ul>{guide.wrong.map((x) => <li key={x}>{x}</li>)}</ul></details> : null)
