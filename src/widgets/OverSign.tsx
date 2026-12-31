import { createPortal } from 'react-dom'
import { useOver } from './carry'
import { Sign } from './landing'

/** What a row of another widget would do on the card it is held over. */
export function OverSign() {
  const { card, says, no } = useOver()
  return card ? createPortal(<Sign says={says} no={no} />, card) : null
}
