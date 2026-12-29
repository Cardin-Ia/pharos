import { Share2 } from 'lucide-react'
import { ui } from '../store/ui'
import { Button } from '../ui/kit'

/** For the bottom of the list of themes. */
export const ShareTheme = () => (
  <div className="btn-line share-line">
    <Button small onClick={() => ui({ sheet: 'share', settingsTab: 'theme', shared: '' })}><Share2 size={14} /> Share this theme</Button>
    <button type="button" className="link" onClick={() => ui({ sheet: 'share', settingsTab: 'code', shared: '' })}>Use a code</button>
  </div>
)
