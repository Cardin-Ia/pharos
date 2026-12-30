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
  return <div className="desk">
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
  </div>
}

export function Mixer() {
  const [rows, setRows] = useState<AppSound[] | null>(null)
  const [busy, setBusy] = useState(false)
  const [levels, setLevels] = useState<Record<string, number>>({})
  const api = platform.appSounds
  if (!api || platform.os !== 'win32' || platform.role !== 'main') return <Empty title="App volume">Use this widget in the main Pharos window on Windows. For supported music players, use Now playing.</Empty>
  const refresh = async (change?: { id: string; level: number }) => {
    setBusy(true)
    try {
      const result = await api(change)
      if (!result.ok) { toast(result.error, 'bad'); return }
      setRows(result.data)
      setLevels({})
    } catch { toast('Windows could not reach the mixer.', 'bad') } finally { setBusy(false) }
  }
  return <div className="desk">
    <p className="fine">Check which apps are playing through the default output. Adjust a level, then press Apply.</p>
    {rows && !rows.length && <p className="quiet">Nothing is playing. Start audio and refresh.</p>}
    <ul className="plain">{rows?.map(({ id, name, level }) => <li key={id}>
      <span><b>{name}</b><Slider label={name + ' volume'} min={0} max={100} step={1} value={levels[id] ?? level} set={(v) => setLevels((s) => ({ ...s, [id]: v }))} show={(v) => v + '%'} /></span>
      <Button small disabled={busy || (levels[id] ?? level) === level} onClick={() => void refresh({ id, level: levels[id]! })}>Apply</Button>
    </li>)}</ul>
    <Button small disabled={busy} onClick={() => void refresh()}>{busy ? 'Checking apps…' : rows ? 'Refresh' : 'Show playing apps'}</Button>
  </div>
}
