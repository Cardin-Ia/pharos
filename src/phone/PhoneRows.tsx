import { useSettings } from '../store/settings'
import { ui } from '../store/ui'
import { Row, Segmented, Switch } from '../ui/kit'

/** How Pharos behaves on a small screen. Shown in Settings and under More on the phone itself. */
export function PhoneRows() {
  const s = useSettings()
  return (
    <>
      <Row title="Simple home" hint="On a phone, start with what is next, what to do and a line to ask. Your widget pages stay as they are, one press away."><Switch label="Simple home" on={!!s.phoneHome} set={(phoneHome) => { s.set({ phoneHome }); ui({ home: true }) }} /></Row>
      <Row title="One hand" hint="Brings page names, titles and close buttons down to your thumb, on the side you hold it."><Segmented label="One hand" value={s.hand ?? 'off'} set={(hand) => s.set({ hand })} options={[{ id: 'left', name: 'Left' }, { id: 'off', name: 'Off' }, { id: 'right', name: 'Right' }]} /></Row>
    </>
  )
}
