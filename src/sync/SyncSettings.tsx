import { useEffect, useState } from 'react'
import { autoWrite, exportSync, folderPicker, importSync } from './index'

export function SyncSettings() {
  const [password, setPassword] = useState('')
  const [folder, setFolder] = useState<FileSystemDirectoryHandle>()
  const [status, report] = useState('')
  const [busy, setBusy] = useState(false)
  const pick = folderPicker()
  useEffect(() => {
    if (folder) return autoWrite(folder, password, report)
  }, [folder, password])
  async function run(job: () => Promise<void>) {
    setBusy(true)
    report('')
    try { await job() }
    catch { report('Could not finish. Check the file, passphrase and storage permissions.') }
    finally { setBusy(false) }
  }
  return <section>
    <h3>Encrypted sync</h3>
    <p>Merge personal lists and focus history. Newer notes and completed items win. Other conflicts keep the local copy. Deletions stay local.</p>
    <label>Passphrase <input type="password" autoComplete="off" disabled={busy || !!folder}
      value={password} onChange={e => setPassword(e.target.value)} /></label>
    <fieldset disabled={busy || !password.trim() || !!folder}>
      <button type="button" onClick={() => run(async () => {
        const a = document.createElement('a')
        a.href = URL.createObjectURL(await exportSync(password))
        a.download = 'pharos.sync'
        a.click()
        setTimeout(() => URL.revokeObjectURL(a.href), 30000)
      })}>Export encrypted file</button>
      <label>Merge file <input type="file" accept=".sync" onChange={e => {
        const file = e.target.files?.[0]
        e.target.value = ''
        if (file) void run(async () => { await importSync(file, password); report('Merged with a recovery backup.') })
      }} /></label>
      {pick && <button type="button" onClick={() => run(async () => {
        const dir = await pick({ mode: 'readwrite' })
        if (confirm('Write pharos.sync now and after changes while these settings are open? This overwrites any existing file.')) setFolder(dir)
      })}>Choose automatic save folder</button>}
    </fieldset>
    {folder && <button type="button" onClick={() => { setFolder(undefined); report('Stopped.') }}>Stop automatic saves</button>}
    <output>{status}</output>
  </section>
}
