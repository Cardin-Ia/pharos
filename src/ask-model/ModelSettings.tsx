import { useEffect, useRef, useState } from 'react'
import { caps } from '../platform'
import { Button, Row, Switch } from '../ui/kit'
import { remove, testConnection, update, useModel } from './connection'
import { cancelled, reason, type Provider } from './provider'
import './model.css'

const names = { anthropic: 'Anthropic', gemini: 'Google Gemini', custom: 'OpenAI compatible' }

export function ModelSettings() {
  const choice = useModel((s) => s.choice)
  const [provider, setProvider] = useState<Provider>(choice?.provider ?? 'gemini')
  const [base, setBase] = useState(choice?.provider === 'custom' ? choice.base : 'http://localhost:11434/v1')
  const [key, setKey] = useState('')
  const [remember, setRemember] = useState(choice?.remember ?? false)
  const [models, setModels] = useState<string[]>([])
  const [status, say] = useState('')
  const [busy, setBusy] = useState(false)
  const active = useRef<AbortController | null>(null)
  useEffect(() => () => active.current?.abort(), [])
  useEffect(() => useModel.subscribe(({ choice: next }, old) => {
    if (active.current || (next?.slot === old.choice?.slot && next?.base === old.choice?.base)) return
    if (next) {
      setProvider(next.provider)
      if (next.provider === 'custom') setBase(next.base)
    }
    setRemember(!!next?.remember)
    setKey('')
    setModels([])
    say('')
  }), [])
  const change = (patch: Parameters<typeof update>[0]) => {
    try { update(patch) } catch (e) { say(reason(e)) }
  }
  const test = async () => {
    const job = active.current = new AbortController()
    setBusy(true)
    say('Checking the model list…')
    try {
      const list = await testConnection(provider, base.trim(), key, remember, job.signal)
      setModels(list)
      setKey('')
      say(`Found ${list.length} ${list.length === 1 ? 'model' : 'models'}. Chat access and credit are checked when you ask.`)
    } catch (e) { say(job.signal.aborted ? cancelled : reason(e)) }
    finally { active.current = null; setBusy(false) }
  }
  const forget = async () => {
    setBusy(true)
    try {
      await remove()
      setModels([])
      setRemember(false)
      setKey('')
      say('Model disconnected and key removed.')
    } catch { say('The key could not be removed. Check storage and try again.') }
    finally { setBusy(false) }
  }
  return (
    <section className="model-setup" aria-label="Command bar model">
      <h3>Command bar model</h3>
      <Row title="Ask your model" hint="Local answers come first. Only pressing Ask your model sends a question. Your provider may charge for it.">
        <Switch label="Ask your model" on={!!choice?.on} disabled={busy || !choice?.model} set={(on) => change({ on })} />
      </Row>
      <Row wide title={choice ? names[choice.provider] : 'Provider'} hint={choice ? 'Test again to refresh the list or replace your key. Remove to change providers.' : 'Test checks the model list and saves the connection if it works. Then choose a chat model and turn it on.'}>
        {!choice && <select aria-label="Model provider" value={provider} disabled={busy} onChange={(e) => { setProvider(e.target.value as Provider); setKey(''); say('') }}>
          {Object.entries(names).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
        </select>}
        {provider === 'custom' && <>
          <label className="f"><span>API base address</span><input type="url" autoComplete="off" spellCheck={false} readOnly={!!choice} disabled={busy} value={base} onChange={(e) => { setBase(e.target.value); setKey(''); say('') }} /></label>
          <small className="fine">Use a server you trust. Local Ollama needs no key.{!caps.desktop && ' If blocked, allow this site in OLLAMA_ORIGINS.'}</small>
        </>}
        <div className="btn-line secret">
          <input type="password" aria-label="Model key" autoComplete="off" spellCheck={false} disabled={busy} value={key} placeholder={choice?.slot ? 'Saved key. Paste to replace.' : provider === 'custom' ? 'Key if needed' : 'Paste your API key'} onChange={(e) => { setKey(e.target.value); say('') }} />
          {busy ? <Button disabled={!active.current} onClick={() => active.current?.abort()}>Cancel</Button> : <Button tone="main" onClick={test}>Test</Button>}
          {choice && <Button disabled={busy} tone="danger" onClick={forget}>Remove</Button>}
        </div>
        {!caps.secureSecrets && (!choice || key) && <label className="check"><input type="checkbox" checked={remember} disabled={busy} onChange={(e) => setRemember(e.target.checked)} />Remember in this browser without encryption. Leave off on shared devices.</label>}
        <small role="status">{status}</small>
        {choice && <label className="f"><span>Chat model</span><select aria-label="Chat model" value={choice.model} disabled={busy || (!models.length && !choice.model)} onChange={(e) => change({ model: e.target.value })}>
          <option value="" disabled>{models.length ? 'Choose a model' : 'Test to load models'}</option>
          {(models.length ? models : [choice.model]).filter(Boolean).map((m) => <option key={m}>{m}</option>)}
        </select></label>}
      </Row>
      {choice && <Row title="Include my next two weeks" hint="Send only titles and dates of up to 60 upcoming tasks, deadlines and events with each question.">
        <Switch label="Include my next two weeks" on={choice.share} disabled={busy} set={(share) => change({ share })} />
      </Row>}
    </section>
  )
}
