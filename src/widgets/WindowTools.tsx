import './desktop.css'
import { useState } from 'react'
import type { PanelBox } from '../core/workspaces'
import { platform } from '../platform'
import type { AppSound } from '../platform/types'
import { saved, uid } from '../store/persist'
import { confirmBox, nameBox, toast } from '../store/ui'
import { Button, Empty, Slider } from '../ui/kit'

interface Workspace { id: string; name: string; boxes: PanelBox[] }
const useSpaces = saved<{ list: Workspace[] }>('windowWorkspaces', () => ({ list: [] }))

function OtherWindows() {
  const [busy, setBusy] = useState(false)
  const usePositions = async (action: 'save' | 'restore') => {
    setBusy(true)
    try {
      const api = platform.workspace!
      if (action === 'save') {
        const current = await api.other('count')
        if (!current.ok) { toast(current.error, 'bad'); return }
        if (current.data && !await confirmBox({ title: 'Replace the saved positions?', body: 'Only the latest group of other apps is kept.', yes: 'Replace' })) return
      }
      const result = await api.other(action)
      if (!result.ok) toast(result.error, 'bad')
      else if (result.data === 0) toast('No matching windows could be restored.')
      else if (result.data > 0) toast((action === 'save' ? 'Saved ' : 'Restored ') + result.data + (result.data === 1 ? ' window.' : ' windows.'), 'good')
    } catch { toast('Could not reach the other windows.', 'bad') }
    finally { setBusy(false) }
  }
  return <>
    <b>Other apps</b>
    <p className="fine">Keep up to 32 window positions until Pharos quits. Leave the apps open and the screens connected. {platform.os === 'darwin'
      ? 'Use one window per app. Your Mac may ask for Accessibility and Automation access.'
      : 'Only the main window of each process is included.'} Minimized and full screen windows may be skipped.</p>
    <div className="btn-line">
      <Button small disabled={busy} onClick={() => void usePositions('save')}>Save positions</Button>
      <Button small disabled={busy} onClick={() => void usePositions('restore')}>Restore positions</Button>
    </div>
  </>
}

export function Workspaces() {
  const list = useSpaces((s) => s.list)
  const api = platform.workspace
  if (!api || platform.role !== 'main') return <Empty title="Window workspaces">Use this widget in the main Pharos window on Windows or Mac.</Empty>
  async function save() {
    const boxes = await api!.snapshot()
    if (!boxes.length) { toast('Pop out a widget, page or buddy first.'); return }
    const name = (await nameBox('Name this group of windows'))?.trim()
    if (name) useSpaces.setState((s) => ({ list: [...s.list, { id: uid(), name: name.slice(0, 60), boxes }] }))
  }
  return <div className="desk window-groups">
    <b>Pharos</b>
    <p className="fine">Save the size and position of open Pharos pop-outs on this computer.</p>
    <ul className="plain">{list.map((w) => <li key={w.id}><b>{w.name}</b>
      <Button small onClick={async () => {
        if (!await confirmBox({ title: 'Restore ' + w.name + '?', body: 'Open or move ' + w.boxes.length + ' Pharos windows. Other windows stay where they are.', yes: 'Restore' })) return
        if (!await api.restore(w.boxes)) toast('Could not restore this group. You can have up to six pop-outs at once.', 'bad')
      }}>Restore</Button>
      <Button small onClick={async () => {
        if (await confirmBox({ title: 'Forget ' + w.name + '?', body: 'The windows stay open.', yes: 'Forget', danger: true }))
          useSpaces.setState((s) => ({ list: s.list.filter((x) => x.id !== w.id) }))
      }}>Forget</Button></li>)}</ul>
    <Button small onClick={() => void save()}>Save open windows</Button>
    {(platform.os === 'win32' || platform.os === 'darwin') && <OtherWindows />}
  </div>
}

export function Mixer() {
  const [rows, setRows] = useState<AppSound[] | null>(null)
  const [busy, setBusy] = useState(false)
  const [levels, setLevels] = useState<Record<string, number>>({})
  const api = platform.appSounds
  const mac = platform.os === 'darwin'
  if (!api || (!mac && platform.os !== 'win32') || platform.role !== 'main') return <Empty title="App volume">Use this widget in the main Pharos window on Windows or Mac.</Empty>
  const refresh = async (change?: { id: string; level: number }) => {
    setBusy(true)
    try {
      const result = await api(change)
      if (!result.ok) { toast(result.error, 'bad'); return }
      setRows(result.data)
      setLevels({})
    } catch { toast('Could not reach the mixer.', 'bad') } finally { setBusy(false) }
  }
  return <div className="desk">
    <p className="fine">{mac ? 'Check Music and Spotify while they are playing. Your Mac may ask you to allow control of each player.' : 'Check which apps are playing through the default output.'} Adjust a level, then press Apply.</p>
    {rows && !rows.length && <p className="quiet">Nothing is playing. Start audio and refresh.</p>}
    <ul className="plain">{rows?.map(({ id, name, level }) => <li key={id}>
      <span><b>{name}</b><Slider label={name + ' volume'} min={0} max={100} step={1} value={levels[id] ?? level} set={(v) => setLevels((s) => ({ ...s, [id]: v }))} show={(v) => v + '%'} /></span>
      <Button small disabled={busy || (levels[id] ?? level) === level} onClick={() => void refresh({ id, level: levels[id]! })}>Apply</Button>
    </li>)}</ul>
    <Button small disabled={busy} onClick={() => void refresh()}>{busy ? 'Checking apps…' : rows ? 'Refresh' : 'Show playing apps'}</Button>
  </div>
}
