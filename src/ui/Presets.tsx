import { saved, uid } from '../store/persist'
import { confirmBox, nameBox } from '../store/ui'
import type { WidgetRef } from '../store/layout'
import type { Settings, Value, Options } from '../core/options'
import { Button } from './kit'
interface Preset { id: string; name: string; type: string; values: Settings }
const usePresets = saved<{ items: Preset[] }>('widgetPresets', () => ({ items: [] }), {
  version: 2, migrate: old => ({ items: old.items.map((p: Preset) => p.type === 'kanban'
    ? { ...p, type: 'ownboard', values: { ...p.values, from: 'shared' } } : p) }),
})

export function Presets({ w, options, apply }: { options: Options; w: WidgetRef; apply: (p: Record<string, Value | undefined>) => void }) {
  const keep = (key: string) => {
    const o = Object.hasOwn(options, key) && options[key]
    return !!o && o.kind !== 'text' && (o.kind !== 'pick' || (typeof o.options !== 'function' && !o.keep))
  }
  const presets = usePresets((s) => s.items).filter((p) => p.type === w.type)
  return <details className="widget-presets">
    <summary>Saved settings</summary>
    <p className="fine">Reuse these settings on another widget of this kind. Text, photos and connections stay as they are.</p>
    {presets.map((p) => <div className="btn-line" key={p.id}>
      <Button small onClick={async () => {
        if (!await confirmBox({ title: 'Apply ' + p.name + '?', body: 'Replace the current widget settings. You can undo this.', yes: 'Apply' })) return
        apply({ ...Object.fromEntries(Object.keys(w.set ?? {}).filter(keep).map((k) => [k, undefined])), ...Object.fromEntries(Object.entries(p.values).filter(([k]) => keep(k))) })
      }}>{p.name}</Button>
      <Button small onClick={async () => {
        if (await confirmBox({ title: 'Delete ' + p.name + '?', body: 'Widgets keep their current settings.', yes: 'Delete', danger: true }))
          usePresets.setState((s) => ({ items: s.items.filter((i) => i.id !== p.id) }))
      }}>Delete</Button>
    </div>)}
    <Button small onClick={async () => {
      const name = await nameBox('Save widget settings', '', 'Save')
      if (!name?.trim()) return
      const values = Object.fromEntries(Object.entries(w.set ?? {}).filter(([k]) => keep(k)))
      usePresets.setState((s) => ({ items: [...s.items, { id: uid(), type: w.type, name: name.trim(), values }] }))
    }}>Save as preset</Button>
  </details>
}
