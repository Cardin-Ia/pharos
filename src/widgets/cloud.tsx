import { copyTextToClipboard } from '../platform/copy'
import { Copy, Upload } from 'lucide-react'
import { cloudId, CLOUD_REQUEST, type CloudUse } from '../core/tokens/cloud'
import { readLogs } from '../engine/logs'
import { useBulk } from '../store/data'
import { toast } from '../store/ui'
import { Button, compact, pickFile } from '../ui/kit'

const idOf = async (f: File) => cloudId((await f.slice(0, 400).text()).split('\n')[0]!)

/** Puts the usage files among these on top of what is counted, and gives back all the others. */
export async function takeCloud(files: File[]): Promise<File[]> {
  const ids = await Promise.all(files.map(idOf))
  const got: CloudUse[] = []
  for (const [i, f] of files.entries()) {
    if (!ids[i]) continue
    const r = await readLogs([f], () => {})
    if (r?.replies) got.push({ id: ids[i]!, at: Date.now(), replies: r.replies, buckets: r.buckets })
    else toast(`${f.name} holds no usage.`, 'bad')
  }
  if (got.length) {
    useBulk.setState((s) => ({ cloud: [...(s.cloud ?? []).filter((c) => !got.some((g) => g.id === c.id)), ...new Map(got.map((g) => [g.id, g])).values()] }))
    const n = got.reduce((a, g) => a + g.replies, 0)
    toast(`Added ${n.toLocaleString()} ${n === 1 ? 'reply' : 'replies'} from ${got.length === 1 ? 'a cloud session' : `${got.length} cloud sessions`}.`, 'good')
  }
  return files.filter((_, i) => !ids[i])
}

export function CloudSessions() {
  const list = useBulk((s) => s.cloud) ?? []
  const copy = async () => {
    try { await copyTextToClipboard(CLOUD_REQUEST); toast('Copied. Paste it into your cloud session.', 'good') } catch { toast('Your browser did not allow copying.', 'bad') }
  }
  const add = async () => {
    const files = await pickFile('.jsonl', true)
    if (!files.length) return
    const rest = await takeCloud(files)
    if (rest.length) toast(`${rest.map((f) => f.name).join(', ')} ${rest.length === 1 ? 'is' : 'are'} no usage file from a cloud session.`, 'bad')
  }
  return (
    <section className="official cloud-use"><h3>Cloud sessions</h3>
      <p>Claude Code sessions in the cloud keep their log there, so each one has to hand it over. Copy the request, paste it into the session, and add the file it gives you. The file holds token counts, models and times, no messages or code.</p>
      <p className="btn-line"><Button small onClick={() => void copy()}><Copy size={14} /> Copy the request</Button><Button small onClick={() => void add()}><Upload size={14} /> Add usage files</Button></p>
      {list.length > 0 && <ul className="plain">{list.map((c) => { const t = c.buckets.reduce((n, b) => n + b.input + b.output + b.cacheRead + b.cacheWriteShort + b.cacheWriteLong, 0); const days = c.buckets.map((b) => b.day).sort(); return (
        <li key={c.id}><span><b>{days[0] === days.at(-1) ? days[0] : `${days[0]} to ${days.at(-1)}`}</b><small>{compact(t)} tokens over {c.replies.toLocaleString()} {c.replies === 1 ? 'reply' : 'replies'}, added {new Date(c.at).toLocaleDateString()}</small></span><Button small onClick={() => useBulk.setState((s) => ({ cloud: (s.cloud ?? []).filter((x) => x.id !== c.id) }))}>Remove</Button></li>) })}</ul>}
      <p className="fine">A newer file from the same session takes the place of the older one. A session you also continued on this computer may count twice.</p>
    </section>
  )
}
