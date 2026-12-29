import { ArrowDown, ArrowUp, Plus, ShieldCheck, Trash2 } from 'lucide-react'
import { useEffect, useState } from 'react'
import { allActions, cleanStep, isDestructive, isUnknowable, MAX_STEPS, mustConfirm, needsApproval, needsDesktop, runsCode, SLIDES, stepNeedsDesktop, stepsOf } from '../core/actions'
import { savedKeys } from '../core/secrets'
import { playSound, SOUNDS } from '../core/sound'
import type { Action, Shows, SlideOf, Slot, Step, StepType } from '../core/types'
import { approveAction, ruleName, saveAction, sayStep } from '../engine/run'
import { caps } from '../platform'
import { isTrusted, useDeck } from '../store/deck'
import { useLayout } from '../store/layout'
import { nameOf, useLinks } from '../store/links'
import { uid } from '../store/persist'
import { useRules } from '../store/rules'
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
  { id: 'stop', name: 'Stop the timer', blank: { type: 'stop' } },
  { id: 'media', name: 'Control the music', blank: { type: 'media', cmd: 'toggle' } },
  { id: 'volume', name: 'Set the volume', blank: { type: 'volume', to: 40 } },
  { id: 'mute', name: 'Mute the sound', blank: { type: 'mute', value: 'toggle' } },
  { id: 'rule', name: 'Switch a rule', blank: { type: 'rule', rule: '', value: 'toggle' } },
  { id: 'copy', name: 'Copy a text', blank: { type: 'copy', text: '' } },
  { id: 'wait', name: 'Wait', blank: { type: 'wait', ms: 1000 } },
]
/** What a switch can go by, and the steps that go with it. */
const SHOWS: { id: Shows['of']; name: string; pair?: [Step[], Step[]?]; list?: true }[] = [
  { id: 'last', name: 'What I pressed last' },
  { id: 'dnd', name: 'Do not disturb', pair: [[{ type: 'dnd', value: 'on' }], [{ type: 'dnd', value: 'off' }]] },
  { id: 'timer', name: 'Whether a timer runs', pair: [[{ type: 'timer', minutes: 25, label: 'Focus' }], [{ type: 'stop' }]] },
  { id: 'playing', name: 'Whether music plays', pair: [[{ type: 'media', cmd: 'toggle' }]] },
  { id: 'muted', name: 'Whether the sound is muted', pair: [[{ type: 'mute', value: 'on' }], [{ type: 'mute', value: 'off' }]] },
  { id: 'theme', name: 'A theme', list: true }, { id: 'profile', name: 'A layout', list: true }, { id: 'rule', name: 'A rule', list: true }, { id: 'link', name: 'The latest from a connection', list: true },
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
  return <Editor key={target.id ?? 'new'} board={target.board} id={target.id} recorded={target.steps} />
}

type Kind = 'action' | 'switch' | 'slider' | 'folder'
function Editor({ board, id, recorded }: { board: string; id: string | null; recorded?: Step[] }) {
  const deck = useDeck()
  const old = deck.boards[board]?.slots.find((s) => s.id === id)
  const had = old?.kind === 'action' ? old.action : null
  const [kind, setKind] = useState<Kind>(had?.slide ? 'slider' : had?.shows ? 'switch' : (old?.kind ?? 'action'))
  const [shows, setShows] = useState<Shows>(had?.shows ?? { of: 'last' })
  const [off, setOff] = useState<Step[] | undefined>(had?.off)
  const [slide, setSlide] = useState<SlideOf>(had?.slide ?? (caps.system ? 'volume' : 'timer'))
  const [touched, setTouched] = useState(!!had || !!recorded)
  const face = old ? (old.kind === 'action' ? old.action : old) : null
  const [label, setLabel] = useState(face?.label ?? '')
  const [icon, setIcon] = useState(face?.icon ?? 'zap')
  const [color, setColor] = useState(face?.color ?? COLORS[0]!)
  const [steps, setSteps] = useState<Step[]>(had?.steps ?? recorded ?? [{ type: 'url', url: 'https://' }])
  const [confirm, setConfirm] = useState(old?.kind === 'action' ? old.action.confirm : undefined)
  const [phone, setPhone] = useState(old?.kind === 'action' ? !!old.action.phone : false)
  const [free, setFree] = useState(old?.kind === 'action' ? !!old.action.phoneFree : false)
  const [hotkey, setHotkey] = useState(old?.kind === 'action' ? (old.action.hotkey ?? '') : '')
  const [error, setError] = useState('')
  const close = () => ui({ editSlot: null })
  const actionId = old?.kind === 'action' ? old.action.id : (id ?? '')
  /** The part that makes it a switch or a slider. */
  const more = kind === 'switch' ? { shows, ...(off && { off }) } : kind === 'slider' ? { slide } : {}
  const draft: Slot = kind === 'folder' ? { kind: 'folder', id: 'x', label: label || 'Folder', icon, color, board: '' } : { kind: 'action', id: 'x', action: { id: 'x', label: label || 'Button', icon, color, steps: [], ...(kind === 'slider' ? { slide } : kind === 'switch' ? { shows: { of: 'last' } } : {}) } }
  const all = kind === 'slider' ? [] : stepsOf({ steps, ...more })
  const runs = runsCode({ steps: all })
  const asks = mustConfirm({ steps: all, confirm })
  const save = async () => {
    if (!label.trim()) { setError('Give it a name first.'); return }
    if (kind === 'folder') {
      const b = old?.kind === 'folder' ? old.board : deck.addBoard(label.trim(), board)
      if (old?.kind === 'folder') deck.renameBoard(b, label.trim())
      deck.putSlot(board, { kind: 'folder', id: old?.id ?? uid(), label: label.trim(), icon, color, board: b })
      close()
      return
    }
    const clean = (kind === 'slider' ? [] : steps).map(cleanStep)
    const other = kind === 'switch' ? off?.map(cleanStep) : undefined
    const bad = [clean, other ?? []].map((l) => l.findIndex((s) => !s))
    if (bad[0]! >= 0 || bad[1]! >= 0) { setError(`Step ${(bad[0]! >= 0 ? bad[0]! : bad[1]!) + 1}${bad[0]! >= 0 ? '' : ' for switching off'} is missing something.`); return }
    if (kind === 'switch' && 'id' in shows && !shows.id) { setError('Choose what the switch shows.'); return }
    const a: Action = { id: actionId || uid(), label: label.trim().slice(0, 40), icon, color, steps: clean as Step[], ...more, ...(other && { off: other as Step[] }), confirm, phone: phone || undefined, ...(phone && free && runs && !asks && { phoneFree: true }), hotkey: hotkey || undefined }
    if (await saveAction(board, old?.id ?? null, a)) close()
    else setError(all.some((s) => s.type === 'rule' && !ruleName(s.rule)) ? 'Not saved, because it switches a rule that is gone.' : 'Not saved, because it was not approved.')
  }
  const risky = all.some(isDestructive)
  const unknown = all.some(isUnknowable)
  const desk = needsDesktop({ steps: all, ...more }) && !caps.commands
  const look = (x: Shows) => {
    setShows(x)
    const id = 'id' in x ? x.id : ''
    const pair: [Step[], Step[]?] | undefined = SHOWS.find((o) => o.id === x.of)!.pair ?? (!id ? undefined : x.of === 'theme' ? [[{ type: 'theme', theme: id }]] : x.of === 'profile' ? [[{ type: 'profile', profile: id }]] : x.of === 'rule' ? [[{ type: 'rule', rule: id, name: ruleName(id), value: 'on' }], [{ type: 'rule', rule: id, name: ruleName(id), value: 'off' }]] : undefined)
    // The steps that belong to it, unless the person already made some.
    if (pair && !touched) { setSteps(structuredClone(pair[0])); setOff(structuredClone(pair[1])) }
  }
  return (
    <Dialog open onClose={close} title={old ? 'Edit button' : 'New button'} className="editor" footer={
      <>{old && <Button tone="danger" onClick={async () => { const inside = old.kind === 'folder' ? (deck.boards[old.board]?.slots.length ?? 0) : 0; if (inside && !(await confirmBox({ title: `Delete ${face!.label}?`, body: `The ${inside} button${inside === 1 ? '' : 's'} inside go with it.`, yes: 'Delete', danger: true }))) return; deck.removeSlot(board, old.id); close() }}><Trash2 size={15} /> Delete</Button>}
        <span className="grow">{error && <span className="error" role="alert">{error}</span>}</span><Button onClick={close}>Cancel</Button><Button tone="main" onClick={() => void save()}>Save button</Button></>}>
      <div className="ed-face">
        <div className="ed-preview"><DeckKey slot={draft} onPress={() => {}} /></div>
        <div className="ed-look">
{(!old || kind !== 'folder') && <Segmented label="Kind" value={kind} set={(k) => { setKind(k as Kind); if (k === 'folder') setIcon('folder'); if (k === 'slider' && icon === 'zap') setIcon('volume-2') }} options={[{ id: 'action', name: 'Button' }, { id: 'switch', name: 'Switch' }, { id: 'slider', name: 'Slider' }, ...(old ? [] : [{ id: 'folder', name: 'Folder' }])]} />}
          <input data-first placeholder="Label" aria-label="Label" maxLength={40} value={label} onChange={(e) => setLabel(e.target.value)} />
          <Radios className="swatches" label="Color">{COLORS.map((c) => <button key={c} type="button" role="radio" aria-checked={c === color} aria-label={c} style={{ background: c }} onClick={() => setColor(c)} />)}<input type="color" aria-label="Any color" value={color} onChange={(e) => setColor(e.target.value)} /></Radios>
        </div>
      </div>
      <details className="ed-icons"><summary>Icon <Icon name={icon} size={16} /></summary>
        <div className="icon-tools"><input placeholder="Or type an emoji" aria-label="Emoji" maxLength={8} onChange={(e) => { if (e.target.value.trim()) setIcon(e.target.value.trim()) }} />
          <Button small onClick={async () => { const [f] = await pickFile('image/png,image/jpeg,image/webp'); if (!f) return; const u = await smallIcon(f); if (u) setIcon(u); else toast('That picture could not be used.', 'bad') }}>Use a picture</Button></div>
        <div className="icon-grid">{Object.keys(ICONS).map((n) => <button key={n} type="button" aria-label={n.replace(/-/g, ' ')} aria-pressed={icon === n} onClick={() => setIcon(n)}><Icon name={n} size={18} /></button>)}</div></details>
      {kind === 'slider' && <>
        <h3>What it moves</h3>
        <label className="f"><span>Slider for</span><select value={slide} onChange={(e) => setSlide(e.target.value as SlideOf)}>{Object.entries(SLIDES).map(([k, v]) => <option key={k} value={k}>{v.name}</option>)}</select></label>
        <p className="fine">{slide === 'volume' ? 'Works in the desktop app on Windows and Mac.' : slide === 'timer' ? 'The timer starts when you let go. All the way to the left stops it.' : 'Works everywhere.'} There is no slider for the brightness of the screen, because an ordinary app cannot change that dependably.</p>
      </>}
      {kind === 'switch' && <>
        <h3>What it shows</h3>
        <div className="f-line"><label className="f"><span>It is on when this is</span><select value={shows.of} onChange={(e) => { const of = e.target.value as Shows['of']; look((SHOWS.find((x) => x.id === of)!.list ? { of, id: '' } : { of }) as Shows) }}>{SHOWS.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select></label>
          {'id' in shows && <Which shows={shows} set={(x) => look(x)} />}</div>
        {shows.of === 'last' && <p className="fine">Pharos cannot look inside other apps. This only remembers which way you pressed it last, and has a dashed edge to say so.</p>}
        {shows.of === 'link' && <p className="fine">The key shows the first thing this connection has to say right now. It is not a switch then.</p>}
      </>}
      {(kind === 'action' || kind === 'switch') && <>
        <h3>{kind === 'switch' && off ? 'To switch it on' : 'What it does'}</h3>
        <StepList steps={steps} set={(x) => { setTouched(true); setSteps(x) }} />
        {kind === 'switch' && <>
          <Row title="Does something else when it is on" hint="Two buttons in one. Without this it does the same every time."><Switch label="Does something else when it is on" on={!!off} set={(v) => { setTouched(true); setOff(v ? [] : undefined) }} /></Row>
          {off && <><h3>To switch it off</h3><StepList steps={off} set={(x) => { setTouched(true); setOff(x) }} /></>}
        </>}
        {risky && <p className="warn">A step here looks like it could delete or change things. Pharos will ask before every run.</p>}
        {desk && <p className="fine"><DesktopBadge /> {all.length > 1 ? 'One of these steps runs in the desktop app only.' : 'This kind of step runs in the desktop app only.'} You can save it here, export your deck, and approve it there.</p>}
        <Row title="Ask before running" hint={risky ? 'Always on, because a step looks destructive.' : unknown ? 'On unless you turn it off, because nobody can tell from the text what this will do.' : 'Shows what it does and waits for a yes.'}><Switch label="Ask before running" on={asks} disabled={risky} set={(v) => setConfirm(v || unknown ? v : undefined)} /></Row>
      </>}
      {kind !== 'folder' && <>
        {kind !== 'slider' && <Row title="Global hotkey" badge={!caps.hotkeys} hint="Works while other apps are in front."><HotkeyInput value={hotkey} set={setHotkey} disabled={!caps.hotkeys} /></Row>}
        <Row title="Show on paired phones" badge={!caps.phone}><Switch label="Show on paired phones" on={phone} disabled={!caps.phone} set={setPhone} /></Row>
        {phone && runs && <Row title="Also run it from my phone without asking" hint={asks ? 'It asks here anyway, because Ask before running is on.' : 'Anyone who holds a paired phone can then start this on your computer, and nobody here has to say yes.'}><Switch label="Also run it from my phone without asking" on={free && !asks} disabled={asks} set={setFree} /></Row>}
      </>}
    </Dialog>
  )
}

/** The steps of a button in order, with everything to change them. */
function StepList({ steps, set }: { steps: Step[]; set: (s: Step[]) => void }) {
  const move = (i: number, by: number) => { const n = [...steps]; n.splice(i + by, 0, ...n.splice(i, 1)); set(n) }
  return (
    <>
      <ol className="steps">{steps.map((s, i) => (
        <li key={i}>
          <div className="step-head"><span className="step-n">{i + 1}</span><b>{TYPES.find((t) => t.id === s.type)!.name}</b>{stepNeedsDesktop(s) && !caps.commands && <DesktopBadge />}<span className="grow" />
            <IconButton label="Move up" disabled={i === 0} onClick={() => move(i, -1)}><ArrowUp size={14} /></IconButton><IconButton label="Move down" disabled={i === steps.length - 1} onClick={() => move(i, 1)}><ArrowDown size={14} /></IconButton><IconButton label="Remove step" onClick={() => set(steps.filter((_, j) => j !== i))}><Trash2 size={14} /></IconButton></div>
          <StepFields s={s} set={(x) => set(steps.map((y, j) => (j === i ? x : y)))} />
        </li>
      ))}</ol>
      <Menu className="btn small" align="start" label="Add a step" trigger={<><Plus size={14} /> Add a step</>} items={TYPES.map((t) => ({ label: t.name, disabled: steps.length >= MAX_STEPS, note: stepNeedsDesktop(t.blank) && !caps.commands ? 'Desktop app' : undefined, run: () => set([...steps, structuredClone(t.blank)]) }))} />
    </>
  )
}

/** Which theme, layout, rule or connection. */
function Which({ shows, set }: { shows: Extract<Shows, { id: string }>; set: (s: Shows) => void }) {
  const themes = useSettings((x) => x.customThemes)
  const profiles = useLayout((x) => x.profiles)
  const rules = useRules((x) => x.rules)
  const links = useLinks((x) => x.links)
  const list = shows.of === 'theme' ? [...THEMES, ...themes].map((t) => [t.id, t.name]) : shows.of === 'profile' ? profiles.map((p) => [p.id, p.name]) : shows.of === 'rule' ? rules.map((r) => [r.id, r.name || 'A rule']) : links.map((l) => [l.id, nameOf(l)])
  return <label className="f"><span>Which one</span><select value={shows.id} onChange={(e) => set({ ...shows, id: e.target.value })}><option value="">{list.length ? 'Choose one' : shows.of === 'rule' ? 'No rules yet' : 'Nothing connected yet'}</option>{list.map(([v, n]) => <option key={v} value={v}>{n}</option>)}</select></label>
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
  const rules = useRules((x) => x.rules)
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
    case 'stop': return null
    case 'media': return pick('cmd', 'Do this', [['toggle', 'Play or pause'], ['next', 'Next song'], ['previous', 'Previous song']])
    case 'volume': return <label className="f"><span>Percent</span><input type="number" min={0} max={100} value={s.to} onChange={(e) => set({ ...s, to: +e.target.value })} /></label>
    case 'mute': return pick('value', 'Set it', [['toggle', 'Mute or unmute'], ['on', 'Mute'], ['off', 'Unmute']])
    case 'rule': return <><label className="f"><span>Rule</span><select value={s.rule} onChange={(e) => set({ ...s, rule: e.target.value, name: ruleName(e.target.value) })}><option value="">{rules.length ? 'Choose one' : 'No rules yet'}</option>{rules.map((r) => <option key={r.id} value={r.id}>{r.name || 'A rule'}</option>)}</select></label>{pick('value', 'Set it', [['toggle', 'On or off'], ['on', 'On'], ['off', 'Off']])}</>
    case 'copy': return text('text', 'Text', 'It is on the clipboard then, ready to paste', true)
    case 'wait': return <label className="f"><span>Seconds</span><input type="number" min={0} max={600} step={0.5} value={s.ms / 1000} onChange={(e) => set({ ...s, ms: +e.target.value * 1000 })} /></label>
  }
}

/** Every imported button is listed with exactly what it does, and stays off until allowed here. */
export function ReviewSheet() {
  const open = useUi((s) => s.sheet === 'review')
  const deck = useDeck()
  const [, bump] = useState(0)
  useRules((s) => s.rules)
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
            <div className="step-head"><span className="review-icon" style={{ color: a.color }}><Icon name={a.icon} size={18} /></span><b>{a.label}</b>{mustConfirm(a) && <em className="flag">{stepsOf(a).some(isDestructive) ? 'Looks destructive' : 'Asks before running'}</em>}</div>
            <pre>{a.slide ? `Slider: ${SLIDES[a.slide].name}` : [a.steps, ...(a.off ? [a.off] : [])].map((l, n) => `${a.off ? (n ? 'To switch it off:\n' : 'To switch it on:\n') : ''}${l.map((s, i) => `${i + 1}. ${sayStep(s)}`).join('\n') || 'Does nothing yet.'}`).join('\n\n')}</pre>
            {(a.hotkey || a.phone || a.confirm === false) && <p className="fine">{[a.hotkey && `Also runs with ${a.hotkey.replace('CommandOrControl', 'Ctrl or ⌘')}.`, a.phone && (a.phoneFree ? 'Runs from paired phones without asking here.' : 'Shows on paired phones.'), a.confirm === false && 'Set to run without asking.'].filter(Boolean).join(' ')}</p>}
            <div className="btn-line"><Button small tone="main" onClick={() => void allow(a)}>Allow{needsApproval(a) && caps.commands ? ' (asks again)' : ''}</Button>
              <Button small onClick={() => { for (const b of Object.values(deck.boards)) if (b.slots.some((s) => s.kind === 'action' && s.action.id === a.id)) deck.removeSlot(b.id, b.slots.find((s) => s.kind === 'action' && s.action.id === a.id)!.id) }}>Delete</Button></div>
          </li>
        ))}</ul></>}
    </Dialog>
  )
}
