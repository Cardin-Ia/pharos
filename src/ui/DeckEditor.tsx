import { ArrowDown, ArrowUp, Plus, ShieldCheck, Trash2 } from 'lucide-react'
import { useEffect, useState } from 'react'
import { allActions, cleanStep, describeStep, isDestructive, isUnknowable, MAX_STEPS, mustConfirm, needsApproval, needsDesktop, stepNeedsDesktop } from '../core/actions'
import { savedKeys } from '../core/secrets'
import { playSound, SOUNDS } from '../core/sound'
import type { Action, Slot, Step, StepType } from '../core/types'
import { approveAction, saveAction } from '../engine/run'
import { caps } from '../platform'
import { isTrusted, useDeck } from '../store/deck'
import { useLayout } from '../store/layout'
import { uid } from '../store/persist'
import { useSettings } from '../store/settings'
import { confirmBox, toast, ui, useUi } from '../store/ui'
import { THEMES } from '../theme/themes'
import { Icon, ICONS } from './Icon'
import { DeckKey } from './Deck'
import { Button, cx, DesktopBadge, Dialog, Empty, IconButton, Menu, pickFile, Radios, Row, Segmented, Switch } from './kit'

const COLORS = ['#ffcb70', '#ff9d5c', '#ff5d5d', '#ff7fb2', '#b08cff', '#4aa8ff', '#3fc1d0', '#5fc9a8', '#9ad84f', '#c9d1d6', '#6b7b86', '#1f2a33']
const TYPES: { id: StepType; name: string; blank: Step }[] = [
  { id: 'url', name: 'Open a website', blank: { type: 'url', url: '' } },
  { id: 'app', name: 'Open an app', blank: { type: 'app', target: '' } },
  { id: 'file', name: 'Open a file or folder', blank: { type: 'file', path: '' } },
  { id: 'command', name: 'Run a command', blank: { type: 'command', command: '' } },
  { id: 'script', name: 'Run a script', blank: { type: 'script', path: '' } },
  { id: 'request', name: 'Send a web request', blank: { type: 'request', method: 'POST', url: '' } },
  { id: 'timer', name: 'Start a timer', blank: { type: 'timer', minutes: 25 } },
  { id: 'theme', name: 'Change theme', blank: { type: 'theme', theme: 'aurora' } },
  { id: 'mode', name: 'Change mode', blank: { type: 'mode', mode: 'minimal' } },
  { id: 'profile', name: 'Switch layout', blank: { type: 'profile', profile: 'work' } },
  { id: 'dnd', name: 'Do not disturb', blank: { type: 'dnd', value: 'toggle' } },
  { id: 'sound', name: 'Play a sound', blank: { type: 'sound', sound: 'bell' } },
  { id: 'notify', name: 'Show a notification', blank: { type: 'notify', title: '' } },
  { id: 'wait', name: 'Wait', blank: { type: 'wait', ms: 1000 } },
]

export async function smallIcon(file: File): Promise<string | null> {
  try {
    const bmp = await createImageBitmap(file)
    const c = document.createElement('canvas')
    c.width = c.height = 96
    const k = Math.max(96 / bmp.width, 96 / bmp.height)
    c.getContext('2d')!.drawImage(bmp, (96 - bmp.width * k) / 2, (96 - bmp.height * k) / 2, bmp.width * k, bmp.height * k)
    const url = c.toDataURL('image/webp', 0.85)
    return url.length < 60_000 ? url : null
  } catch { return null }
}

export function DeckEditor() {
  const target = useUi((s) => s.editSlot)
  if (!target) return null
  return <Editor key={target.id ?? 'new'} board={target.board} id={target.id} />
}

function Editor({ board, id }: { board: string; id: string | null }) {
  const deck = useDeck()
  const old = deck.boards[board]?.slots.find((s) => s.id === id)
  const [kind, setKind] = useState<'action' | 'folder'>(old?.kind ?? 'action')
  const face = old ? (old.kind === 'action' ? old.action : old) : null
  const [label, setLabel] = useState(face?.label ?? '')
  const [icon, setIcon] = useState(face?.icon ?? 'zap')
  const [color, setColor] = useState(face?.color ?? COLORS[0]!)
  const [steps, setSteps] = useState<Step[]>(old?.kind === 'action' ? old.action.steps : [{ type: 'url', url: 'https://' }])
  const [confirm, setConfirm] = useState(old?.kind === 'action' ? old.action.confirm : undefined)
  const [phone, setPhone] = useState(old?.kind === 'action' ? !!old.action.phone : false)
  const [hotkey, setHotkey] = useState(old?.kind === 'action' ? (old.action.hotkey ?? '') : '')
  const [error, setError] = useState('')
  const close = () => ui({ editSlot: null })
  const actionId = old?.kind === 'action' ? old.action.id : (id ?? '')
  const draft: Slot = kind === 'folder' ? { kind: 'folder', id: 'x', label: label || 'Folder', icon, color, board: '' } : { kind: 'action', id: 'x', action: { id: 'x', label: label || 'Button', icon, color, steps: [] } }
  const save = async () => {
    if (!label.trim()) { setError('Give it a name first.'); return }
    if (kind === 'folder') {
      const b = old?.kind === 'folder' ? old.board : deck.addBoard(label.trim(), board)
      if (old?.kind === 'folder') deck.renameBoard(b, label.trim())
      deck.putSlot(board, { kind: 'folder', id: old?.id ?? uid(), label: label.trim(), icon, color, board: b })
      close()
      return
    }
    const clean = steps.map(cleanStep)
    const bad = clean.findIndex((s) => !s)
    if (bad >= 0) { setError(`Step ${bad + 1} is missing something.`); return }
    const a: Action = { id: actionId || uid(), label: label.trim().slice(0, 40), icon, color, steps: clean as Step[], confirm, phone: phone || undefined, hotkey: hotkey || undefined }
    if (await saveAction(board, old?.id ?? null, a, old?.kind === 'action' ? old.action : undefined)) close()
    else setError('Not saved, because it was not approved.')
  }
  const change = (i: number, s: Step) => setSteps(steps.map((x, j) => (j === i ? s : x)))
  const move = (i: number, by: number) => { const n = [...steps]; n.splice(i + by, 0, ...n.splice(i, 1)); setSteps(n) }
  const risky = steps.some(isDestructive)
  const unknown = steps.some(isUnknowable)
  const desk = needsDesktop({ steps }) && !caps.commands
  return (
    <Dialog open onClose={close} title={old ? 'Edit button' : 'New button'} className="editor" footer={
      <>{old && <Button tone="danger" onClick={async () => { const inside = old.kind === 'folder' ? (deck.boards[old.board]?.slots.length ?? 0) : 0; if (inside && !(await confirmBox({ title: `Delete ${face!.label}?`, body: `The ${inside} button${inside === 1 ? '' : 's'} inside go with it.`, yes: 'Delete', danger: true }))) return; deck.removeSlot(board, old.id); close() }}><Trash2 size={15} /> Delete</Button>}
        <span className="grow">{error && <span className="error" role="alert">{error}</span>}</span><Button onClick={close}>Cancel</Button><Button tone="main" onClick={() => void save()}>Save button</Button></>}>
      <div className="ed-face">
        <div className="ed-preview"><DeckKey slot={draft} onPress={() => {}} /></div>
        <div className="ed-look">
          {!old && <Segmented label="Kind" value={kind} set={(k) => { setKind(k); if (k === 'folder') setIcon('folder') }} options={[{ id: 'action', name: 'Button' }, { id: 'folder', name: 'Folder' }]} />}
          <input autoFocus placeholder="Label" aria-label="Label" maxLength={40} value={label} onChange={(e) => setLabel(e.target.value)} />
          <Radios className="swatches" label="Color">{COLORS.map((c) => <button key={c} type="button" role="radio" aria-checked={c === color} aria-label={c} style={{ background: c }} onClick={() => setColor(c)} />)}<input type="color" aria-label="Any color" value={color} onChange={(e) => setColor(e.target.value)} /></Radios>
        </div>
      </div>
      <details className="ed-icons"><summary>Icon <Icon name={icon} size={16} /></summary>
        <div className="icon-tools"><input placeholder="Or type an emoji" aria-label="Emoji" maxLength={8} onChange={(e) => { if (e.target.value.trim()) setIcon(e.target.value.trim()) }} />
          <Button small onClick={async () => { const [f] = await pickFile('image/png,image/jpeg,image/webp'); if (!f) return; const u = await smallIcon(f); if (u) setIcon(u); else toast('That picture could not be used.', 'bad') }}>Use a picture</Button></div>
        <div className="icon-grid">{Object.keys(ICONS).map((n) => <button key={n} type="button" aria-label={n.replace(/-/g, ' ')} aria-pressed={icon === n} onClick={() => setIcon(n)}><Icon name={n} size={18} /></button>)}</div></details>
      {kind === 'action' && <>
        <h3>What it does</h3>
        <ol className="steps">{steps.map((s, i) => (
          <li key={i}>
            <div className="step-head"><span className="step-n">{i + 1}</span><b>{TYPES.find((t) => t.id === s.type)!.name}</b>{stepNeedsDesktop(s) && !caps.commands && <DesktopBadge />}<span className="grow" />
              <IconButton label="Move up" disabled={i === 0} onClick={() => move(i, -1)}><ArrowUp size={14} /></IconButton><IconButton label="Move down" disabled={i === steps.length - 1} onClick={() => move(i, 1)}><ArrowDown size={14} /></IconButton><IconButton label="Remove step" onClick={() => setSteps(steps.filter((_, j) => j !== i))}><Trash2 size={14} /></IconButton></div>
            <StepFields s={s} set={(x) => change(i, x)} />
          </li>
        ))}</ol>
        <Menu className="btn small" align="start" label="Add a step" trigger={<><Plus size={14} /> Add a step</>} items={TYPES.map((t) => ({ label: t.name, disabled: steps.length >= MAX_STEPS, note: stepNeedsDesktop(t.blank) && !caps.commands ? 'Desktop app' : undefined, run: () => setSteps([...steps, structuredClone(t.blank)]) }))} />
        {risky && <p className="warn">A step here looks like it could delete or change things. Pharos will ask before every run.</p>}
        {desk && <p className="fine"><DesktopBadge /> {steps.length > 1 ? 'Buttons with more than one step run in the desktop app.' : 'This kind of step runs in the desktop app.'} You can save it here, export your deck, and approve it there.</p>}
        <Row title="Ask before running" hint={risky ? 'Always on, because a step looks destructive.' : unknown ? 'On unless you turn it off, because nobody can tell from the text what this will do.' : 'Shows what it does and waits for a yes.'}><Switch label="Ask before running" on={mustConfirm({ steps, confirm })} disabled={risky} set={(v) => setConfirm(v || unknown ? v : undefined)} /></Row>
        <Row title="Global hotkey" badge={!caps.hotkeys} hint="Works while other apps are in front."><HotkeyInput value={hotkey} set={setHotkey} disabled={!caps.hotkeys} /></Row>
        <Row title="Show on paired phones" badge={!caps.phone}><Switch label="Show on paired phones" on={phone} disabled={!caps.phone} set={setPhone} /></Row>
      </>}
    </Dialog>
  )
}

export function HotkeyInput({ value, set, disabled }: { value: string; set: (v: string) => void; disabled?: boolean }) {
  const [rec, setRec] = useState(false)
  useEffect(() => {
    if (!rec) return
    const on = (e: KeyboardEvent) => {
      e.preventDefault(); e.stopPropagation()
      if (e.key === 'Escape') { setRec(false); return }
      if (['Control', 'Shift', 'Alt', 'Meta'].includes(e.key)) return
      const code = e.code.replace(/^Key|^Digit/, '').replace(/^Arrow/, '')
      const mods = [(e.ctrlKey || e.metaKey) && 'CommandOrControl', e.altKey && 'Alt', e.shiftKey && 'Shift'].filter(Boolean)
      if (!mods.length && !/^F\d+$/.test(code)) return
      set([...mods, code].join('+'))
      setRec(false)
    }
    addEventListener('keydown', on, true)
    return () => removeEventListener('keydown', on, true)
  }, [rec, set])
  const nice = value.replace('CommandOrControl', /Mac/.test(navigator.platform) ? '⌘' : 'Ctrl').replace(/\+/g, ' + ')
  return <span className="hotkey"><Button small disabled={disabled} onClick={() => setRec(!rec)}>{rec ? 'Press the keys' : nice || 'Set a hotkey'}</Button>{value && !disabled && <button type="button" className="link" onClick={() => set('')}>Clear</button>}</span>
}

function StepFields({ s, set }: { s: Step; set: (s: Step) => void }) {
  const themes = useSettings((x) => x.customThemes)
  const profiles = useLayout((x) => x.profiles)
  const text = (k: string, label: string, ph = '', area = false) => {
    const v = ((s as any)[k] ?? '') as string
    const on = (e: { target: { value: string } }) => set({ ...s, [k]: e.target.value } as Step)
    return <label className="f"><span>{label}</span>{area ? <textarea rows={2} spellCheck={false} placeholder={ph} value={v} onChange={on} /> : <input spellCheck={false} placeholder={ph} value={v} onChange={on} />}</label>
  }
  const pick = (k: string, label: string, opts: [string, string][]) => <label className="f"><span>{label}</span><select value={(s as any)[k]} onChange={(e) => set({ ...s, [k]: e.target.value } as Step)}>{opts.map(([v, n]) => <option key={v} value={v}>{n}</option>)}</select></label>
  switch (s.type) {
    case 'url': return text('url', 'Address', 'https://')
    case 'app': return <>{text('target', 'App', 'notepad, Spotify, or a full path')}{text('args', 'Extra arguments')}</>
    case 'file': return text('path', 'Path', 'C:\\Users\\me\\Documents or ~/Documents')
    case 'command': return <>{text('command', 'Command', 'npm run deploy', true)}{text('cwd', 'Run in folder', 'Home folder')}<label className="check"><input type="checkbox" checked={!!s.showOutput} onChange={(e) => set({ ...s, showOutput: e.target.checked || undefined })} /> Show me the output</label></>
    case 'script': return <>{text('path', 'Script', '~/scripts/backup.sh')}{text('args', 'Arguments')}</>
    case 'request': return <>{pick('method', 'Method', ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'].map((m) => [m, m]))}{text('url', 'Address', 'https://')}{text('headers', 'Headers', 'Content-Type: application/json', true)}{savedKeys({ steps: [s] }).length > 0 ? <small className="quiet">{'{{saved}}'} stands for a value kept in {caps.secureSecrets ? "your computer's key store" : 'this browser'}. Type over it to change it.</small> : <small className="quiet">Keys typed here are moved to {caps.secureSecrets ? "your computer's key store" : 'a separate place in this browser'} when you save, and are never in an export.{!caps.secureSecrets && ' This browser keeps them unencrypted, so use a key you can revoke.'}</small>}{s.method !== 'GET' && text('body', 'Body', '', true)}</>
    case 'sound': return <div className="f-line">{pick('sound', 'Sound', Object.entries(SOUNDS).map(([k, v]) => [k, v.name]))}<Button small onClick={() => playSound(s.sound)}>Listen</Button></div>
    case 'theme': return pick('theme', 'Theme', [...THEMES, ...themes].map((t) => [t.id, t.name]))
    case 'mode': return pick('mode', 'Mode', [['dashboard', 'Full dashboard'], ['minimal', 'Minimal'], ['island', 'Island'], ['dock', 'Side dock'], ['deck', 'Deck'], ['tray', 'Hidden in tray']])
    case 'profile': return pick('profile', 'Layout', profiles.map((p) => [p.id, p.name]))
    case 'dnd': return pick('value', 'Set it', [['toggle', 'Toggle'], ['on', 'On'], ['off', 'Off']])
    case 'timer': return <><label className="f"><span>Minutes</span><input type="number" min={1} max={1440} value={s.minutes} onChange={(e) => set({ ...s, minutes: +e.target.value })} /></label>{text('label', 'Name')}</>
    case 'notify': return <>{text('title', 'Title')}{text('body', 'Text')}</>
    case 'wait': return <label className="f"><span>Seconds</span><input type="number" min={0} max={600} step={0.5} value={s.ms / 1000} onChange={(e) => set({ ...s, ms: +e.target.value * 1000 })} /></label>
  }
}

/** Every imported button is listed with exactly what it does, and stays off until allowed here. */
export function ReviewSheet() {
  const open = useUi((s) => s.sheet === 'review')
  const deck = useDeck()
  const [, bump] = useState(0)
  if (!open) return null
  const waiting = allActions(deck).filter((a) => !isTrusted(a))
  // A browser cannot run these, so there is nothing to say yes to here.
  const later = waiting.filter((a) => needsDesktop(a) && !caps.commands)
  const list = waiting.filter((a) => !later.includes(a))
  const allow = async (a: Action) => { if (await approveAction(a)) bump((n) => n + 1) }
  return (
    <Dialog open onClose={() => ui({ sheet: 'none' })} title="Review buttons" className="editor">
      {later.length > 0 && <p className="fine"><DesktopBadge /> {later.length === 1 ? `${later[0]!.label} needs` : `${later.length} buttons need`} the desktop app, and {later.length === 1 ? 'is' : 'are'} reviewed there.</p>}
      {!list.length ? <Empty title="All clear" action={<ShieldCheck size={28} />}>{later.length ? 'Nothing else is waiting for you.' : 'Every button on your deck has been allowed by you.'}</Empty> : <>
        <p className="fine">These came from a file, or changed since you last allowed them. They are switched off. Read what each one does, then allow the ones you trust.</p>
        <ul className="review">{list.map((a) => (
          <li key={a.id} className={cx(mustConfirm(a) && 'risky')}>
            <div className="step-head"><span className="review-icon" style={{ color: a.color }}><Icon name={a.icon} size={18} /></span><b>{a.label}</b>{mustConfirm(a) && <em className="flag">{a.steps.some(isDestructive) ? 'Looks destructive' : 'Asks before running'}</em>}</div>
            <pre>{a.steps.map((s, i) => `${i + 1}. ${describeStep(s)}`).join('\n') || 'Does nothing yet.'}</pre>
            {(a.hotkey || a.phone || a.confirm === false) && <p className="fine">{[a.hotkey && `Also runs with ${a.hotkey.replace('CommandOrControl', 'Ctrl or ⌘')}.`, a.phone && 'Shows on paired phones.', a.confirm === false && 'Set to run without asking.'].filter(Boolean).join(' ')}</p>}
            <div className="btn-line"><Button small tone="main" onClick={() => void allow(a)}>Allow{needsApproval(a) && caps.commands ? ' (asks again)' : ''}</Button>
              <Button small onClick={() => { for (const b of Object.values(deck.boards)) if (b.slots.some((s) => s.kind === 'action' && s.action.id === a.id)) deck.removeSlot(b.id, b.slots.find((s) => s.kind === 'action' && s.action.id === a.id)!.id) }}>Delete</Button></div>
          </li>
        ))}</ul></>}
    </Dialog>
  )
}
