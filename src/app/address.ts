import { parseWhen } from '../core/capture'
import { useData } from '../store/data'
import { settings } from '../store/settings'
import { toast, ui } from '../store/ui'

/**
 * What the shortcuts of the installed app and a pressed notification ask for: ?open=signals and ?add=task. An address
 * can only ever open something. It never fills anything in or saves anything, because anyone can make a link.
 */
export function followAddress() {
  const u = new URL(location.href)
  const open = u.searchParams.get('open')
  const add = u.searchParams.get('add')
  if (!open && !add) return
  // Gone from the address at once, so that loading the page again does not open it again.
  u.searchParams.delete('open'); u.searchParams.delete('add')
  history.replaceState(history.state, '', u)
  if (!settings().welcomed) return
  if (open === 'signals') ui({ sheet: 'signals' })
  if (add === 'task') {
    ui({ askText: { title: 'New task', value: '', yes: 'Add', max: 200, done: (v) => {
      ui({ askText: null })
      const text = v?.trim()
      if (!text) return
      const w = parseWhen(text)
      useData.getState().addTask(w?.rest || text, w?.rest ? w.at : undefined, !!w && !w.timed)
      toast('Task added', 'good')
    } } })
  }
}
