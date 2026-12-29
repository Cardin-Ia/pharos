import { parseWhen } from '../core/capture'
import { type Copy, freshOf, readCopy, withCopy } from '../phone/copy'
import { useData } from '../store/data'
import { findCode } from '../share/find'
import { settings, useSettings } from '../store/settings'
import { confirmBox, toast, ui } from '../store/ui'

async function takeCopy(hash: string) {
  history.replaceState(history.state, '', location.pathname + location.search)
  const all = await readCopy(hash)
  const count = (x: Copy) => x.tasks.length + x.deadlines.length + x.reminders.length + x.notes.length
  if (!all || !count(all)) { toast('That copy could not be read.', 'bad'); return }
  const c = freshOf(useData.getState(), all)
  const [n, had] = [count(c), count(all) - count(c)]
  if (!n) { toast(had === 1 ? 'What is in that copy is already here. Nothing was added.' : `All ${had} things in that copy are already here. Nothing was added.`); return }
  const titles = [...c.deadlines, ...c.tasks, ...c.reminders].map((x) => x.title).concat(c.notes.map((x) => x.text.split('\n')[0]!))
  if (!(await confirmBox({ title: `Add ${n === 1 ? 'this' : `these ${n}`} to Pharos on this device?`, body: `They came with the address you opened. What you have here stays as it is.${had ? ` ${had} more ${had === 1 ? 'is' : 'are'} here already.` : ''}`, code: titles.join('\n'), yes: 'Add' }))) return
  const added = count(freshOf(useData.getState(), c))
  useData.setState((d) => withCopy(d, c))
  toast(added ? `Added ${added}.` : 'All of it was here already.', 'good')
}

/** A link with a theme or a layout in it, like #share=pharos1.abc. It opens the preview, and that asks before anything changes. */
export function followShared() {
  const code = location.hash.startsWith('#share=') ? findCode(location.hash) : null
  if (!code) return
  history.replaceState(history.state, '', location.pathname + location.search)
  const show = () => ui({ sheet: 'share', shared: code })
  if (settings().welcomed) { show(); return }
  // The setup comes first, and then this.
  const off = useSettings.subscribe((s) => { if (s.welcomed) { off(); show() } })
}
if (typeof window !== 'undefined') addEventListener('hashchange', followShared)

/**
 * What the shortcuts of the installed app and a pressed notification ask for: ?open=signals and ?add=task. An address
 * can only ever open something. It never fills anything in or saves anything, because anyone can make a link. The one
 * exception is a copy from another device, which shows what is in it and waits for a yes.
 */
export function followAddress() {
  if (location.hash.startsWith('#copy=')) void takeCopy(location.hash)
  followShared()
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
