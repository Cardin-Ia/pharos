import { settings } from '../store/settings'
import { TRANSFORMS } from '../core/transforms'
import { platform } from '../platform'
import { getPicture, putPicture } from '../store/pictures'
import { useData } from '../store/data'
import { uid } from '../store/persist'
import { nameBox, toast, ui } from '../store/ui'

/** In a browser this may bring up a question of its own. */
const read = () => (platform.local ? platform.local.clipboard() : navigator.clipboard.readText())
const write = (t: string) => (platform.local ? platform.local.clipboard(t).then(() => {}) : navigator.clipboard.writeText(t))

/** Changes the text on the clipboard and says what came of it. For entries of the command bar. */
export async function runTransform(id: string): Promise<void> {
  if (settings().allow?.clipboardTools === false) { toast('Clipboard text tools are off in Permissions.'); return }
  jobs++
  try { await transform(id) } finally { jobs-- }
}
async function transform(id: string): Promise<void> {
  const t = TRANSFORMS.find((x) => x.id === id)
  if (!t) return
  let text: string
  try { text = await read() } catch { toast(platform.local ? 'Check Clipboard in Settings under Desktop.' : 'The browser did not let Pharos read the clipboard.', 'bad'); return }
  if (!text) { toast('There is no text on the clipboard.'); return }
  const r = t.run(text)
  if ('error' in r) { toast(r.error, 'bad'); return }
  if ('says' in r && id === 'summary') { ui({ output: { title: 'Key sentences', text: r.says || 'No text to show.' } }); return }
  if ('says' in r) { toast(r.says); return }
  try { await write(r.text) } catch { toast('The clipboard could not be changed.', 'bad'); return }
  const back = text
  toast(r.text === text ? 'It already looked like that.' : 'Done. It is on your clipboard.', 'good', r.text === text ? undefined : { label: 'Undo', run: () => void write(back).catch(() => {}) })
}

let busy = false
let jobs = 0
/** Whether one of these is still under way, so that its window stays. */
export const working = () => busy || jobs > 0
/** Takes a picture of the screen, asks what it is about, and keeps both as a task. The picture stays on this device. */
export async function shotTask(): Promise<void> {
  if (busy) return
  if (settings().allow?.taskPictures === false) { toast('Screenshots for tasks are off in Permissions.'); return }
  if (!platform.local) { toast('Pictures of the screen need the desktop app.'); return }
  busy = true
  try {
    const r = await platform.local.shot()
    if (!r.ok) { toast(r.error, 'bad'); return }
    if (platform.role === 'main') platform.win('show')
    const title = await nameBox('What should you do about this?', '', 'Add task')
    if (!title) return
    const id = uid()
    await putPicture(id, new Blob([r.data as BlobPart], { type: 'image/png' }))
    if (!(await getPicture(id))) throw new Error('The picture could not be kept.')
    const d = useData.getState()
    d.editTask(d.addTask(title), { picture: id })
    toast('Added, with the picture.', 'good')
  } catch (e) { toast((e as Error).message, 'bad') } finally { busy = false }
}
