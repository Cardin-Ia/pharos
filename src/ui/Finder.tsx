import { Check, Search } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { among, type Find, type Finder as Way } from '../connect/finders'
import { caps, platform } from '../platform'
import { cx } from './kit'

const parts = (v: string) => v.split(/[\s,]+/).filter(Boolean)
/** A search or a list where an address would have to be pasted otherwise. */
export function Finder({ way, as, value, set, disabled }: { way: Way; as: string; value: string; set: (v: string) => void; disabled?: boolean }) {
  const [q, setQ] = useState('')
  const [found, setFound] = useState<Find[]>([])
  const [state, setState] = useState<'' | 'busy' | 'none' | 'lost'>('')
  const word = q.trim()
  useEffect(() => {
    setFound([]); setState('')
    if (!way.ask || word.length < 2 || word.length > 80 || (way.field === 'host' && way.typed?.(word))) return
    let gone = false
    setState('busy')
    const t = setTimeout(async () => {
      const a = way.ask!(word)
      const r = await platform.ask(as, typeof a === 'string' ? { url: a } : a)
      if (gone) return
      if (!r.ok || r.data.status !== 200) return setState('lost')
      try { const l = way.read!(JSON.parse(r.data.text)); setFound(l); setState(l.length ? '' : 'none') } catch { setState('lost') }
    }, 450)
    return () => { gone = true; clearTimeout(t) }
  }, [word, way, as])
  const has = way.several ? parts(value) : value ? [value] : []
  const shown = useMemo(() => {
    const own = word && way.typed?.(word)
    const list = [...among((way.start ?? []).filter((x) => caps.desktop || !x.desktop), word), ...found]
    return own && !list.some((x) => x.value === own) ? [...list, { value: own, name: own, about: 'As typed' }] : list
  }, [way, word, found])
  const rows = [...(word ? [] : has.filter((v) => !shown.some((x) => x.value === v)).map((v): Find => ({ value: v, name: v }))), ...shown]
  const press = (v: string) => { if (!way.several) return set(v); set((has.includes(v) ? has.filter((x) => x !== v) : [...has, v]).join(', ')) }
  return (
    <div className="finder">
      <label><b>{way.label}</b><span className="finder-in"><Search size={15} aria-hidden /><input type="search" aria-label={way.label} placeholder={way.placeholder} autoComplete="off" spellCheck={false} disabled={disabled} value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && word) { e.preventDefault(); if (shown[0]) press(shown[0].value) } }} /></span></label>
      {rows.length > 0 && <ul>{rows.slice(0, 40).map((x) => <li key={x.value}><button type="button" aria-pressed={has.includes(x.value)} className={cx(has.includes(x.value) && 'on')} disabled={disabled} onClick={() => press(x.value)}><span><b>{x.name}</b>{x.about && <small>{x.about}</small>}</span>{has.includes(x.value) && <Check size={15} aria-hidden />}</button></li>)}</ul>}
      <p className="fine" role="status">{state === 'busy' ? 'Looking' : state === 'none' ? (shown.length ? '' : 'Nothing by that name. Try fewer words.') : state === 'lost' ? 'The search does not answer right now. Try again in a minute.' : ''}</p>
    </div>
  )
}
