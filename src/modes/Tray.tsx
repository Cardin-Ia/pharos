import { useEffect } from 'react'
import { platform } from '../platform'
import { Panel } from './Parts'

/** What drops from the tray or menu bar icon: the island's controls in a window that closes when you look away. */
export function Tray() {
  const close = () => platform.win('close')
  useEffect(() => {
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape' && !document.querySelector('.menu, dialog[open]')) close() }
    addEventListener('keydown', esc)
    return () => removeEventListener('keydown', esc)
  }, [])
  return <div className="island open tray"><Panel place="tray" close={close} /></div>
}
