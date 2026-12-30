import { useEffect, useRef, useState } from 'react'
import { confirmBox } from '../store/ui'
import { Button, Row } from '../ui/kit'
import { autoWrite, exportSync, folderPicker, importSync } from './index'

export function SyncSettings() {
  const [password, setPassword] = useState('')
  const [folder, setFolder] = useState<FileSystemDirectoryHandle>()
  const [status, report] = useState('')
  const [busy, setBusy] = useState(false)
  const pick = folderPicker()
  const file = useRef<HTMLInputElement>(null)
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
  const save = () => run(async () => {
    const a = document.createElement('a')
    a.href = URL.createObjectURL(await exportSync(password))
    a.download = 'pharos.sync'
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 30000)
  })
  const choose = () => run(async () => {
    const dir = await pick!({ mode: 'readwrite' })
    if (await confirmBox({ title: `Write to ${dir.name}?`, body: 'A file called pharos.sync is written there now, and again after changes while this page of Settings is open. One that is already there is replaced.', yes: 'Write it' })) setFolder(dir)
  })
  const ready = !busy && !folder && password.trim().length >= 8
  return (
    <Row title="Encrypted sync" wide hint="Carries your lists, notes and focus history to another device in a file only your passphrase opens. Put it in Drive, OneDrive or iCloud, then merge it on the other device. Nothing is deleted by a merge. A lost passphrase cannot be brought back.">
      <label className="f"><span>Passphrase, at least 8 characters</span><input type="password" autoComplete="new-password" disabled={busy || !!folder} value={password} onChange={(e) => setPassword(e.target.value)} /></label>
      <span className="btn-line">
        <Button small disabled={!ready} onClick={() => void save()}>Save encrypted file</Button>
        <Button small disabled={!ready} onClick={() => file.current?.click()}>Merge a file</Button>
        {folder ? <Button small onClick={() => { setFolder(undefined); report('Stopped.') }}>Stop saving to {folder.name}</Button> : pick && <Button small disabled={!ready} onClick={() => void choose()}>Keep a folder up to date</Button>}
        <input ref={file} type="file" accept=".sync" hidden aria-label="Merge file" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void run(async () => { await importSync(f, password); report('Merged. A backup of what was here before is under Backups.') }) }} />
      </span>
      <output className="fine">{status}</output>
    </Row>
  )
}
