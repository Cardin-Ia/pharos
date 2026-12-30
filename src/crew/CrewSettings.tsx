import { Schedule } from './Hours'
import { favorites } from './rhythm'
import { Undo2 } from 'lucide-react'
import { lazy, Suspense, useState } from 'react'
import { BUDDIES } from '../buddies/list'
import { useDetail } from '../app/theme'
import { canDraw } from '../backgrounds/can'
import { useSettings, type BuddyId } from '../store/settings'
import { Button, cx, Row, Segmented, Switch } from '../ui/kit'
import { accept, decline, undoEntry } from './jobs'
import { playNow, useNowCrew } from './live'
import { SCENES, type Tone } from './scenes'
import { bond, BOND, JOBS, jobOf, matesOf, MOST, putOne, putWays, putWear, roomFor, toggleMate, useCrew, WAYS, wearOf, type JobKind, type Ways, type Wear } from './state'
import { useNow, ago } from '../ui/kit'

const PixelMirror = lazy(() => import('./PixelMirror'))
const Mirror = lazy(() => import('./Mirror'))
const HATS: Record<Wear['hat'], string> = { none: 'No hat', captain: 'Captain', beanie: 'Beanie', crown: 'Crown', wizard: 'Wizard', party: 'Party', santa: 'Winter', flower: 'Flower', helmet: 'Helmet', hood: 'Hood' }
const GLASSES: Record<Wear['glasses'], string> = { none: 'None', round: 'Round', sun: 'Sunglasses', star: 'Stars' }
const NECK: Record<Wear['neck'], string> = { none: 'None', bow: 'Bow tie', scarf: 'Scarf', medal: 'Medal', tag: 'Name tag' }
const TOOLS: Record<Wear['tool'], string> = { none: 'Nothing', laptop: 'Laptop', mug: 'Mug', rod: 'Fishing rod', headphones: 'Headphones', telescope: 'Telescope', clipboard: 'Clipboard', pillow: 'Pillow', belt: 'Toolbox', camera: 'Camera', skateboard: 'Skateboard' }
const Pick = <K extends string>({ label, of, value, set }: { label: string; of: Record<K, string>; value: K; set: (v: K) => void }) => <Row title={label}><select aria-label={label} value={value} onChange={(e) => set(e.target.value as K)}>{(Object.keys(of) as K[]).map((k) => <option key={k} value={k}>{of[k]}</option>)}</select></Row>
const opt = <T extends string>(o: Record<T, string>) => (Object.keys(o) as T[]).map((id) => ({ id, name: o[id] }))

export function CrewSettings() {
  const s = useCrew(), main = useSettings((x) => x.buddy.id), on = useSettings((x) => x.buddy.on), ways: Ways = { ...WAYS, ...s.ways }
  const mates = matesOf(s, main), here = useNowCrew((x) => x.here), now = useNow(30_000)
  const { depth, low } = useDetail('buddyDetail')
  const [pick, setPick] = useState<BuddyId>(mates[0] ?? main)
  const who = BUDDIES.find((b) => b.id === pick)!, one = s.one[pick], wear = wearOf(s, pick), job = jobOf(s, pick), name = one?.nick || who.name
  const seen = new Set(s.seen)
  return (
    <div className="crew-set">
      <Row title="Crew" hint={`Up to ${MOST - 1} more who walk about with your buddy. On this screen ${roomFor(innerWidth)} fit at once.${on ? '' : ' Turn the buddy on first.'}`}><Switch label="Crew" on={ways.on} set={(x) => putWays({ on: x })} /></Row>
      <div className="crew-pick" role="group" aria-label="Who is in the crew">{BUDDIES.filter((b) => b.id !== main).map((b) => { const inn = s.mates.includes(b.id), full = !inn && mates.length >= MOST - 1; return <button key={b.id} type="button" aria-pressed={inn} disabled={full} className={cx(inn && 'in')} onClick={() => { toggleMate(b.id); if (!inn) setPick(b.id) }}><img src={`./buddies/${b.id}.webp`} alt="" loading="lazy" width={56} height={80} /><b>{s.one[b.id]?.nick || b.name}</b></button> })}</div>
      {ways.on && <>
        <Row title="How much they move"><Segmented label="How much they move" value={ways.movement} set={(movement) => putWays({ movement })} options={opt({ still: 'Still', relaxed: 'Relaxed', active: 'Active', energetic: 'Energetic' })} /></Row>
        <Row title="Between themselves" hint="Games, chats and little scenes. Reduced motion turns these off."><Segmented label="How often they do something together" value={ways.social} set={(social) => putWays({ social })} options={opt({ off: 'Off', rare: 'Rare', normal: 'Normal', frequent: 'Often' })} /></Row>
        <Row title="Mischief"><Segmented label="Mischief" value={ways.mischief} set={(mischief) => putWays({ mischief })} options={opt({ off: 'Off', mild: 'Mild', chaotic: 'Chaos' })} /></Row>
        <Row title="Talking" hint="Silent keeps every word away, also between themselves."><Segmented label="Talking" value={ways.chatter === 'silent' ? 'silent' : 'normal'} set={(chatter) => putWays({ chatter })} options={opt({ silent: 'Silent', normal: 'Bubbles' })} /></Row>
        <Row title="Helping" hint={{ manual: 'Only when you ask.', reactive: 'Answers and does its job when you ask. Shows a mark when something waits.', proactive: 'Speaks up when it notices something. It never changes anything without your yes.' }[ways.help]}><Segmented label="Helping" value={ways.help} set={(help) => putWays({ help })} options={opt({ manual: 'When asked', reactive: 'Now and then', proactive: 'Speaks up' })} /></Row>
        <Row title="While you focus"><Segmented label="While you focus" value={ways.focus} set={(focus) => putWays({ focus })} options={opt({ work: 'Work along', sleep: 'Sleep', hide: 'Hide' })} /></Row>
        <Row title="Dress for the season" hint="A hat on a few days of the year, for whoever has none picked."><Switch label="Dress for the season" on={ways.season} set={(season) => putWays({ season })} /></Row>
        <h3>Dress and train</h3>
        <div className="crew-tabs" role="group" aria-label="Who to change">{[main, ...mates].map((m) => <button key={m} type="button" aria-pressed={m === pick} onClick={() => setPick(m)}>{s.one[m]?.nick || BUDDIES.find((b) => b.id === m)!.name}</button>)}</div>
        <div className="crew-one">
          <div className="crew-mirror" style={{ '--buddy': who.color } as React.CSSProperties}><Suspense fallback={<img src={`./buddies/${pick}.webp`} alt="" />}>{depth === '3d' && !low && canDraw() ? <Mirror key={pick} id={pick} /> : <PixelMirror key={pick} id={pick} />}</Suspense></div>
          <div>
            <Row title="Nickname"><input value={one?.nick ?? ''} maxLength={20} placeholder={who.name} aria-label={`Nickname for ${who.name}`} onChange={(e) => putOne(pick, { nick: e.target.value || undefined })} /></Row>
            {pick !== main && <><Row title="Job" hint={job ? JOBS[job].about : 'Just here for the company.'}><select aria-label={`Job for ${name}`} value={job ?? ''} onChange={(e) => putOne(pick, { job: (e.target.value || null) as JobKind | null })}><option value="">No job</option>{(Object.keys(JOBS) as JobKind[]).map((k) => <option key={k} value={k}>{JOBS[k].name}</option>)}</select></Row>
            {pick !== main && job && <Schedule key={pick} id={pick} />}
            <Row title="Favorite activity"><select aria-label="Favorite activity" value={one?.favorite ?? favorites[pick]} onChange={(e) => putOne(pick, { favorite: e.target.value as Tone })}>
              {(Object.keys(SCENES) as Tone[]).filter((t) => t !== 'party').map((t) => <option key={t} value={t}>{SCENES[t].name}</option>)}
            </select></Row>
            <Pick label={`Movement of ${name}`} of={{ '': 'Like the others', still: 'Still', relaxed: 'Relaxed', active: 'Active', energetic: 'Energetic' }} value={one?.movement ?? ''} set={(v) => putOne(pick, { movement: v || undefined })} /></>}
            <Row title="Outfit" hint={seen.size < 3 ? 'Discover three different scenes to unlock the regatta shirt.' : 'Regatta shirt unlocked.'}>
              <select aria-label="Outfit" value={wear.outfit ?? 'none'} onChange={(e) => putWear(pick, { outfit: e.target.value as Wear['outfit'] })}>
                <option value="none">Original</option><option value="hoodie">Hoodie</option><option value="raincoat">Raincoat</option><option value="pajamas">Pajamas</option><option value="regatta" disabled={seen.size < 3}>Regatta shirt</option>
              </select>
            </Row>
            <Row title="Backpack"><Switch label="Backpack" on={!!wear.backpack} set={(backpack) => putWear(pick, { backpack })} /></Row>
            <Pick label="Hat" of={HATS} value={wear.hat} set={(hat) => putWear(pick, { hat })} />
            <Pick label="Glasses" of={GLASSES} value={wear.glasses} set={(glasses) => putWear(pick, { glasses })} />
            <Pick label="Around the neck" of={NECK} value={wear.neck} set={(neck) => putWear(pick, { neck })} />
            <Pick label="Brings along" of={TOOLS} value={wear.tool} set={(tool) => putWear(pick, { tool })} />
          </div>
        </div>
        {mates.length > 1 && <><h3>How they get on</h3><ul className="crew-bonds">{mates.flatMap((a, i) => mates.slice(i + 1).map((b) => ({ a, b, ...bond(s, a, b) }))).sort((x, y) => y.times - x.times).slice(0, 8).map((x) => <li key={x.a + x.b}><span className="duo" aria-hidden><img src={`./buddies/${x.a}.webp`} alt="" /><img src={`./buddies/${x.b}.webp`} alt="" /></span><b>{BUDDIES.find((q) => q.id === x.a)!.name} and {BUDDIES.find((q) => q.id === x.b)!.name}</b><small>{BOND[x.kind]}{x.times ? `, ${x.times} ${x.times === 1 ? 'thing' : 'things'} together` : ''}</small></li>)}</ul></>}
        <h3>Scenes seen: {seen.size} of {Object.keys(SCENES).length}</h3>
        <ul className="crew-scenes">{(Object.keys(SCENES) as Tone[]).map((t) => <li key={t} className={cx(!seen.has(t) && 'new')}><b>{seen.has(t) ? SCENES[t].name : 'Not seen yet'}</b><small>{seen.has(t) ? SCENES[t].about : 'It will happen.'}</small>{seen.has(t) && here.length > 1 && <Button small onClick={() => playNow(t)}>Again</Button>}</li>)}</ul>
        {s.log.length > 0 && <><h3>What they did</h3><CrewLog most={12} now={now} /></>}
      </>}
    </div>
  )
}
const STATE = { offer: 'Waits for you', done: 'Done', undone: 'Put back', no: 'Not wanted', failed: 'Did not work' }
export function CrewLog({ most, now }: { most: number; now: number }) {
  const log = useCrew((x) => x.log), one = useCrew((x) => x.one)
  const known = log.filter((e) => BUDDIES.some((b) => b.id === e.who)), list = [...known.filter((e) => e.state === 'offer'), ...known.filter((e) => e.state !== 'offer')].slice(0, most)
  return <ul className="crew-log">{list.map((e) => <li key={e.id} data-state={e.state}><img src={`./buddies/${e.who}.webp`} alt="" /><span><b>{e.text}</b>{e.state === 'offer' && e.detail && <small className="pre">{e.detail}</small>}<small>{one[e.who]?.nick || BUDDIES.find((b) => b.id === e.who)?.name}, {STATE[e.state].toLowerCase()}, {ago(e.at, now)}{e.why ? `. ${e.why}` : ''}</small></span>
    {(e.state === 'offer' || (e.state === 'failed' && e.plan)) && <span className="btn-line"><Button small tone="main" onClick={() => accept(e.id)}>{e.state === 'failed' ? 'Try again' : 'Yes'}</Button><Button small onClick={() => decline(e.id)}>No</Button></span>}
    {e.state === 'done' && e.undo && <Button small aria-label={`Undo: ${e.text}`} onClick={() => undoEntry(e.id)}><Undo2 size={13} /> Undo</Button>}</li>)}</ul>
}
