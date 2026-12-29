import { playSound } from '../core/sound'
import { useSettings } from '../store/settings'
import { Row, Switch } from '../ui/kit'
import { GROUPS, type Group } from './cues'

const SAMPLE: Record<Group, string> = { signals: 'lamp', done: 'tick', focus: 'wave', deck: 'key', panels: 'open' }
/** Which sounds there are. Switching one on plays it. */
export function SoundRows() {
  const s = useSettings()
  if (!s.sound.on) return null
  const put = (k: Group | 'sea', on: boolean) => { s.set({ sounds: { ...s.sounds, [k]: on } }); if (on && k !== 'sea') playSound(SAMPLE[k], s.sound.volume) }
  return (
    <>
      <Row title="What makes a sound" wide><div className="chips sound-groups" role="group" aria-label="What makes a sound">{(Object.keys(GROUPS) as Group[]).map((g) => <button key={g} type="button" className="btn small" aria-pressed={s.sounds[g]} onClick={() => put(g, !s.sounds[g])}>{GROUPS[g]}</button>)}</div></Row>
      <Row title="Quiet sea while you focus" hint="Comes up when a focus block starts, and goes when it ends, is paused, or Pharos is hidden."><Switch label="Quiet sea while you focus" on={s.sounds.sea} set={(on) => put('sea', on)} /></Row>
    </>
  )
}
