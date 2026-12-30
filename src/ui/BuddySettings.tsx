import { useEffect, useState } from 'react'
import { BUDDIES } from '../buddies/list'
import { hushed, type Habits } from '../buddies/habits'
import { pick } from '../buddies/lines'
import { NATURAL, OWN, TOTAL, voiceFor } from '../buddies/natural'
import { best, grade, kindOf, theSpeaker, whoSpeaks } from '../buddies/speaker'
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
  const speaker = theSpeaker(), { natural } = speaker
  const [all, setAll] = useState(() => speaker.voices())
  const { has, part, wrong } = natural.state()
  useEffect(() => { setAll(speaker.voices()); return speaker.onVoices(() => setAll(speaker.voices())) }, [speaker])
  useEffect(() => { if (voice.on) void natural.look() }, [voice.on, natural])
  const put = (p: Partial<typeof voice>) => set({ voice: { ...voice, ...p } })
  if (!speaker.can) return <Row title="Speak out loud" hint="This browser has no voices to speak with." />
  const kind = kindOf(voice), by = whoSpeaks(voice, has, all, buddy.id), now = best(all, voice.uri), mb = Math.round(TOTAL / 1e6)
  const listen = (v = voice) => { const p = pick(buddy.id, 'poked', {}, useBuddy.getState().said); if (p) { useBuddy.setState({ said: p.said }); void theSpeaker().speak(p.text, buddy.id, { ...v, on: true }) } }
  const names = (l: boolean) => all.filter((v) => v.localService === l).sort((a, b) => grade(b.name) - grade(a.name) || a.lang.localeCompare(b.lang) || a.name.localeCompare(b.name)).map((v) => <option key={v.voiceURI} value={v.voiceURI}>{v.name} ({v.lang})</option>)
  const speaks = by.by === 'natural' ? `${by.name} speaks for ${name}, made on this device.` : by.by === 'system' ? `${kind === 'natural' ? 'Until the natural voices are here, ' : ''}${by.voice.name} speaks.` : by.why === 'poor' ? `${name} keeps to the speech bubble for now. The only voices on this device are robotic ones.` : `${name} keeps to the speech bubble for now. There is no voice on this device yet.`
  return (
    <>
      <Row title="Speak out loud" hint={`${name} says its lines out loud. Silent during do not disturb and quiet hours.`}><Switch label="Speak out loud" on={voice.on} set={(x) => { put({ on: x, offered: true }); if (!x) speaker.stop() }} /></Row>
      {voice.on && <>
        <Row title="Important only" hint="Read high priority and urgent signals aloud. Keep other lines on screen."><Switch label="Important only" on={!!voice.importantOnly} set={(importantOnly) => { speaker.stop(); put({ importantOnly }) }} /></Row>
        <Row title="Kind of voice" hint={speaks}><Segmented label="Kind of voice" value={kind} set={(k) => { speaker.stop(); put({ kind: k, offered: true }) }} options={[{ id: 'natural', name: 'Natural' }, { id: 'system', name: 'From this device' }]} /></Row>
        {kind === 'natural' ? <>
          {has === 'here' ? <Row title={`${name}'s voice`} hint="Each buddy has its own. A line can take a few seconds to start.">
            <span className="btn-line">
              <select aria-label={`${name}'s voice`} value={voiceFor(buddy.id, voice.own).id} onChange={(e) => { const own = { ...voice.own, [buddy.id]: e.target.value }; put({ own }); listen({ ...voice, own }) }}>
                {NATURAL.map((v) => <option key={v.id} value={v.id}>{v.name}, {v.about}{v.id === OWN[buddy.id].voice ? ` (${name}'s own)` : ''}</option>)}
              </select>
              <Button small onClick={() => listen()}>Listen</Button>
            </span>
          </Row> : <Row title="Get the natural voices" hint={<span role={wrong ? 'alert' : undefined}>{has === 'coming' ? `${Math.floor(part * mb)} of ${mb} MB. Keep Pharos open until it is done.` : wrong ?? `One download of about ${mb} MB, kept on this device. No account, and what ${name} says is never sent anywhere.`}</span>}>
            {has === 'coming' ? <span className="btn-line"><progress aria-label="Download of the natural voices" max={1} value={part} /><Button small onClick={natural.cancel}>Cancel</Button></span>
              : has === 'cannot' ? !natural.weak && <Button small onClick={() => void natural.again()}>Try again</Button>
                : <Button small tone="main" disabled={has === 'asking'} onClick={() => { put({ kind: 'natural', offered: true }); natural.get() }}>{wrong ? 'Try again' : `Download ${mb} MB`}</Button>}
          </Row>}
          {(has === 'here' || has === 'cannot') && <Row title="Room on this device" hint={`The natural voices take about ${mb} MB.`}><Button small onClick={() => void natural.drop().then(natural.look)}>Remove the download</Button></Row>}
        </> : <Row title="Voice" hint={!all.length ? 'No voices have been found here yet.' : now && !now.localService ? 'This one needs the internet: what the buddy says is sent to whoever makes the voice.' : now && !grade(now.name) ? 'This one may sound robotic.' : undefined}>
          <span className="btn-line">
            <select aria-label="Voice" value={now?.voiceURI ?? ''} onChange={(e) => put({ uri: e.target.value || null, kind: 'system' })} disabled={!all.length}>
              {!now && <option value="">None that fits</option>}
              <optgroup label="On this device">{names(true)}</optgroup>
              {all.some((v) => !v.localService) && <optgroup label="Over the internet">{names(false)}</optgroup>}
            </select>
            <Button small onClick={() => listen()} disabled={!now}>Listen</Button>
          </span>
        </Row>}
        <Row title="How loud"><Slider label="How loud the buddy speaks" min={0.1} max={1} step={0.1} value={voice.volume} show={(v) => `${Math.round(v * 100)}%`} set={(volume) => put({ volume })} /></Row>
      </>}
    </>
  )
}
