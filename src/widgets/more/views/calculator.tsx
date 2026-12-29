import { ArrowUpDown, Copy, Delete } from 'lucide-react'
import { useRef, useState } from 'react'
import { convert, copyText, reckon, tidyNumber } from '../../../core/sums'
import { UNIT_KINDS, unitName, type UnitKind } from '../../../core/units'
import { cx, IconButton, Segmented } from '../../../ui/kit'
import { useMine } from '../../options'
import { options } from '../calculator'
import { copy, useBox } from './bits'

const KEYS = ['C', '(', ')', '÷', '7', '8', '9', '×', '4', '5', '6', '-', '1', '2', '3', '+', '0', '.', '%', '='] as const
const SAY: Partial<Record<(typeof KEYS)[number], string>> = { C: 'Clear', '÷': 'Divided by', '×': 'Times', '-': 'Minus', '+': 'Plus', '=': 'Equals', '.': 'Point', '%': 'Percent', '(': 'Open bracket', ')': 'Close bracket' }
interface Done { text: string; is: string; raw: string }
/** The last sums, until the page is closed. */
let past: Done[] = []

export default function Calculator() {
  const o = useMine(options)
  const [ref, box] = useBox<HTMLDivElement>()
  const [tab, setTab] = useState(o.open as 'sum' | 'units')
  return (
    <div className="calc" ref={ref}>
      {box.h > 120 && <Segmented label="What to work out" value={tab} set={setTab} options={[{ id: 'sum', name: 'Sums' }, { id: 'units', name: 'Units' }]} />}
      {tab === 'sum' ? <Sum h={box.h} w={box.w} /> : <Units h={box.h} />}
    </div>
  )
}

function Sum({ h, w }: { h: number; w: number }) {
  const [text, set] = useState('')
  const [old, setOld] = useState(past)
  const input = useRef<HTMLInputElement>(null)
  const ask = `= ${text}`
  const r = text.trim() ? reckon(ask) : null
  const equals = () => {
    if (!r) return
    const raw = copyText(ask) ?? r.text
    past = [{ text: text.trim(), is: r.text, raw }, ...past.filter((p) => p.text !== text.trim())].slice(0, 20)
    setOld(past); set(raw)
  }
  const press = (k: (typeof KEYS)[number]) => {
    if (k === '=') { equals(); return }
    if (k === 'C') { set(''); return }
    const el = input.current
    const [a, b] = el && document.activeElement === el ? [el.selectionStart ?? text.length, el.selectionEnd ?? text.length] : [text.length, text.length]
    const put = '+-×÷'.includes(k) ? ` ${k} ` : k
    set(`${text.slice(0, a)}${put}${text.slice(b)}`)
  }
  const keys = h > 290
  const list = h > 430 || (h > 170 && !keys)
  return (
    <>
      <form className="calc-line" onSubmit={(e) => { e.preventDefault(); equals() }}>
        <input ref={input} value={text} placeholder="80 + 15%" aria-label="Sum" inputMode={keys ? 'none' : 'text'} autoComplete="off" spellCheck={false} onChange={(e) => set(e.target.value)} />
        {text && <IconButton label="Take the last one off" onClick={() => set(text.trimEnd().slice(0, -1).trimEnd())}><Delete size={16} /></IconButton>}
      </form>
      <button type="button" className="calc-is" disabled={!r} title={r ? 'Copy it' : undefined} aria-label={r ? `${r.text}. Copy it` : 'No result yet'} onClick={() => void copy(copyText(ask) ?? r!.text)}><output>{r?.text ?? (text.trim() ? '' : '0')}</output>{r && <Copy size={14} aria-hidden />}</button>
      {keys && <div className="calc-keys">{KEYS.map((k) => <button key={k} type="button" className={cx('+-×÷'.includes(k) && 'op', k === '=' && 'eq', /[C()%]/.test(k) && 'soft')} aria-label={SAY[k] ?? k} onPointerDown={(e) => e.preventDefault()} onClick={() => press(k)}>{k}</button>)}</div>}
      {list && old.length > 0 && <ul className="calc-past">{old.slice(0, keys ? Math.max(1, Math.floor((h - 400) / 30)) : 8).map((p) => <li key={p.text}><button type="button" onClick={() => set(p.text)}><span>{p.text}</span><b>{p.is}</b></button></li>)}</ul>}
      {list && !keys && !old.length && w > 200 && <p className="quiet">Try 3 * (4 + 5), 20% off 50 or 5 km in miles.</p>}
    </>
  )
}

function Units({ h }: { h: number }) {
  const [kind, setKind] = useState<UnitKind>('length')
  const k = UNIT_KINDS[kind]
  const [n, setN] = useState('1')
  const [a, setA] = useState<string>(k.first[0])
  const [b, setB] = useState<string>(k.first[1])
  const num = Number(n.replace(',', '.'))
  const plain = n.trim() && Number.isFinite(num) ? num.toLocaleString('en-US', { useGrouping: false, maximumFractionDigits: 15 }) : null
  const to = (u: string) => (plain === null ? null : a === u ? num : (convert(`${plain} ${a} in ${u}`)?.value ?? null))
  const is = to(b)
  const pick = (id: UnitKind) => { setKind(id); setA(UNIT_KINDS[id].first[0]); setB(UNIT_KINDS[id].first[1]) }
  const choice = (v: string, set: (u: string) => void, label: string) => <select aria-label={label} value={v} onChange={(e) => set(e.target.value)}>{k.units.map((u) => <option key={u} value={u}>{unitName(u)}</option>)}</select>
  return (
    <div className="units">
      {h > 160 && <select aria-label="Kind of unit" value={kind} onChange={(e) => pick(e.target.value as UnitKind)}>{Object.entries(UNIT_KINDS).map(([id, x]) => <option key={id} value={id}>{x.name}</option>)}</select>}
      <div className="unit-line"><input aria-label="How much" inputMode="decimal" value={n} onChange={(e) => setN(e.target.value)} />{choice(a, setA, 'From')}</div>
      <div className="unit-line"><button type="button" className="calc-is" disabled={is === null} aria-label={is === null ? 'No result' : `${tidyNumber(is)} ${b}. Copy it`} title="Copy it" onClick={() => void copy(String(Number(is!.toPrecision(12))))}><output>{is === null ? '' : tidyNumber(is)}</output></button><IconButton label="Swap the two" onClick={() => { setA(b); setB(a); if (is !== null) setN(String(Number(is.toPrecision(12)))) }}><ArrowUpDown size={15} /></IconButton>{choice(b, setB, 'To')}</div>
      {h > 300 && plain !== null && <ul className="unit-all">{k.units.filter((u) => u !== a && u !== b).map((u) => { const v = to(u); return v === null ? null : <li key={u}><button type="button" onClick={() => setB(u)}><span>{unitName(u)}</span><b>{tidyNumber(v)}</b></button></li> })}</ul>}
    </div>
  )
}
