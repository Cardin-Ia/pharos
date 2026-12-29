import { useEffect, useState } from 'react'
import { BUDDIES } from '../buddies/list'
import { hushed, type Habits } from '../buddies/habits'
import { pick } from '../buddies/lines'
import { choose, theVoice } from '../buddies/voice'
import { clockText } from '../core/when'
import { askBuddy, hush, unhush, useBuddy } from '../store/buddy'
import { useSettings } from '../store/settings'
import { ui } from '../store/ui'
import { Button, Row, Segmented, Slider, Switch, useNow } from './kit'

const LEVELS: { id: Habits['chat']; name: string; hint: string }[] = [
  { id: 'quiet', name: 'Quiet', hint: 'Only what is due, what broke and the end of a focus block.' },
  { id: 'normal', name: 'Normal', hint: 'Also hellos, weather, mail and a word when you finish something.' },
  { id: 'chatty', name: 'Chatty', hint: 'Says something whenever there is something to say.' },
]

/** Everything about how the buddy behaves. `whole` adds the switch to turn it off, for where that is not already above it. */
export function BuddySettings({ whole }: { whole?: boolean }) {
  const { buddy, talk, hushUntil, clock24, set } = useSettings()
  const now = useNow(15_000)
  const still = hushed({ hushUntil }, now)
  const put = (p: Partial<Habits>) => set({ talk: { ...talk, ...p } })
  const who = BUDDIES.find((b) => b.id === buddy.id)!
  return (
    <>
      {whole && <Row title="Buddy" hint="Brings your signals in person. Pick which one under Looks."><span className="btn-line"><Button small onClick={() => ui({ sheet: 'themes' })}>Looks</Button><Switch label="Buddy" on={buddy.on} set={(on) => set({ buddy: { ...buddy, on } })} /></span></Row>}
      {buddy.on && <>
        <Row title="How much it talks" hint={LEVELS.find((l) => l.id === talk.chat)!.hint}><Segmented label="How much it talks" value={talk.chat} set={(chat) => put({ chat })} options={LEVELS.map(({ id, name }) => ({ id, name }))} /></Row>
        <Row title="Hush for now" hint={still ? `${who.name} is quiet until ${clockText(hushUntil!, clock24)}. Signals still come in.` : 'Not a word by itself for a while. Signals still come in.'}>
          {still ? <Button small tone="main" onClick={unhush}>Let {who.name} talk again</Button> : <span className="btn-line"><Button small onClick={() => hush(60)}>1 hour</Button><Button small onClick={() => hush(240)}>4 hours</Button></span>}
        </Row>
        <Row title="Morning briefing and evening wrap-up" hint="Reads you the day from what you have connected and written down. No First light signal comes on top of it."><Switch label="Morning briefing and evening wrap-up" on={talk.brief} set={(brief) => put({ brief })} /></Row>
        <Row title="Hear it now"><Button small onClick={() => { ui({ sheet: 'none' }); askBuddy('brief') }}>Read me my day</Button></Row>
        <Row title="Points at widgets" hint="Goes to the widget it talks about and lights it up."><Switch label="Points at widgets" on={talk.point} set={(point) => put({ point })} /></Row>
        <Row title="Sits on widgets" hint="Now and then, and only where it covers nothing."><Switch label="Sits on widgets" on={talk.sit} set={(sit) => put({ sit })} /></Row>
        <Speaking name={who.name} />
      </>}
    </>
  )
}

function Speaking({ name }: { name: string }) {
  const { buddy, voice, set } = useSettings()
  const [all, setAll] = useState(() => theVoice().voices())
  useEffect(() => { const v = theVoice(); setAll(v.voices()); return v.onVoices(() => setAll(v.voices())) }, [])
  const put = (p: Partial<typeof voice>) => set({ voice: { ...voice, ...p } })
  if (!theVoice().can) return <Row title="Speak out loud" hint="This browser has no voices to speak with." />
  const now = choose(all, voice.uri, 'en')
  const test = () => { const p = pick(buddy.id, 'poked', {}, useBuddy.getState().said); if (p) { useBuddy.setState({ said: p.said }); theVoice().speak(p.text, buddy.id, { ...voice, on: true }) } }
  const names = (l: boolean) => all.filter((v) => v.localService === l).sort((a, b) => a.lang.localeCompare(b.lang) || a.name.localeCompare(b.name)).map((v) => <option key={v.voiceURI} value={v.voiceURI}>{v.name} ({v.lang})</option>)
  return (
    <>
      <Row title="Speak out loud" hint={`${name} says its lines with a voice from this computer. Silent during do not disturb and quiet hours.`}><Switch label="Speak out loud" on={voice.on} set={(x) => { put({ on: x }); if (!x) theVoice().stop() }} /></Row>
      {voice.on && <>
        <Row title="Voice" hint={!all.length ? 'No voices have been found here yet.' : now && !now.localService ? 'This one needs the internet: what the buddy says is sent to whoever makes the voice.' : undefined}>
          <span className="btn-line">
            <select aria-label="Voice" value={now?.voiceURI ?? ''} onChange={(e) => put({ uri: e.target.value || null })} disabled={!all.length}>
              {!now && <option value="">None that fits</option>}
              <optgroup label="On this computer">{names(true)}</optgroup>
              {all.some((v) => !v.localService) && <optgroup label="Over the internet">{names(false)}</optgroup>}
            </select>
            <Button small onClick={test} disabled={!now}>Try it</Button>
          </span>
        </Row>
        <Row title="How loud"><Slider label="How loud the buddy speaks" min={0.1} max={1} step={0.1} value={voice.volume} show={(v) => `${Math.round(v * 100)}%`} set={(volume) => put({ volume })} /></Row>
      </>}
    </>
  )
}
