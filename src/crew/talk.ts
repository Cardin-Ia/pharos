import { answerAgenda, answerDone, answerDue, answerFocus, answerStreak, answerWeather, parseAsk } from '../core/ask'
import { parseCapture } from '../core/capture'
import { schedule } from '../ask-model/AskModel'
import { ask as askModel, useModel } from '../ask-model/connection'
import { search, snippet } from '../core/find'
import { reckon } from '../core/sums'
import { dueWordsAt } from '../core/when'
import { tick } from '../today/do'
import { alsoDated } from '../engine/everyday'
import { findRoutine, runRoutine } from '../engine/routines'
import { useData } from '../store/data'
import { useLive } from '../store/live'
import { useNotifs } from '../store/notifs'
import { settings, type BuddyId } from '../store/settings'
import { BUDDIES } from '../buddies/list'
import { describe, saveCapture } from '../ui/save'
import { propose, splitTask, think } from './jobs'
import { recall } from './rhythm'
import { SCENES } from './scenes'
import { playNow } from './live'
import { crew, jobOf, note, type JobKind } from './state'

/** What somebody answers when you write to them. First what Pharos knows by itself, and only then a model, if you connected one. */
export interface Answer { text: string; entry?: string; save?: () => void; /** What the yes says, when nothing is written down. */ yes?: string }
const WANTS: [RegExp, JobKind][] = [[/\b(plan|organi[sz]e|sort out)\b.*\b(day|today|afternoon|evening|schedule)\b/i, 'day'], [/\b(late|overdue|tidy|clean up)\b/i, 'tasks'], [/\bdeadlines?\b/i, 'deadlines'], [/\bbreak\b/i, 'breaks'], [/\b(signals?|notifications?|catch me up|what did i miss)\b/i, 'signals'], [/\b(builds?|ci|broken)\b/i, 'builds'], [/\b(budget|spend(ing)?|tokens?|cost)\b/i, 'money'], [/\bhabits?\b/i, 'habits'], [/\b(song|music|playing)\b/i, 'music']]
const PLAY: [RegExp, Parameters<typeof playNow>[0]][] = [[/\bdance\b/i, 'dance'], [/\bparty\b/i, 'party'], [/\brace\b/i, 'race'], [/\b(play )?(catch|ball)\b/i, 'catch'], [/\btag\b/i, 'tag'], [/\bfight\b/i, 'fight'], [/\bfish(ing)?\b/i, 'fish'], [/\b(nap|sleep)\b/i, 'nap'], [/\bprank\b/i, 'prank'], [/\bwork together\b/i, 'work']]
export function doJob(who: BuddyId, job: JobKind): Answer { const i = think(job, Date.now(), true)!; return { text: i.text, entry: i.offer && propose(who, job, i) || undefined } }

/** Where something is that was written down here, in plain lines. */
function findKept(q: string, now: number): string {
  const d = useData.getState(), at = (t: number, allDay?: boolean) => dueWordsAt(t, now, { h24: settings().clock24, allDay })
  const lines = [
    ...search(q, d.tasks, (t) => t.title, 3).map((t) => `Task: ${t.title}${t.done ? ', done' : t.due ? `, ${at(t.due, t.dueDay)}` : ''}`),
    ...search(q, d.deadlines, (x) => x.title, 3).map((x) => `Deadline: ${x.title}, ${x.doneAt ? 'handed in' : at(x.at)}`),
    ...search(q, d.reminders.filter((r) => !r.firedAt), (r) => r.title, 2).map((r) => `Reminder: ${r.title}, ${at(r.at)}`),
    ...search(q, d.notes, (n) => n.text, 3).map((n) => `Note: ${snippet(n.text, q)}`),
    ...search(q, useLive.getState().calendar.data?.events.filter((e) => e.end > now) ?? [], (e) => e.title, 2).map((e) => `Calendar: ${e.title}, ${at(e.start, e.allDay)}`),
  ].slice(0, 6)
  return lines.length ? lines.join('\n') : `Nothing with “${q}” in your tasks, dates, reminders, notes or calendar.`
}

export async function answer(who: BuddyId, q: string, signal: AbortSignal): Promise<Answer> {
  const text = q.trim(), now = Date.now(), s = settings(), kept = useData.getState(), live = useLive.getState()
  if (/^(hi|hello|hey|yo|good (morning|evening|afternoon))\b/i.test(text) && text.length < 24) return { text: BUDDIES.find((b) => b.id === who)!.hello }
  if (/^(how (are you|do you feel)|what (did (you|we) do( last)?|do you (remember|like))|what.s your favorite activity)[?!.]*$/i.test(text)) {
    const state = crew(), memory = state.one[who]?.memory
    const { mood, favorite, last } = recall(state, who, now)
    const activity = memory ? 'Our last activity was “' + SCENES[memory.tone].name + '”.' : ''
    const update = last ? (last.state === 'offer' ? 'Waiting for your decision. ' : 'Last update. ') + last.text : ''
    return { text: [`I feel ${mood.toLowerCase()}. My favorite activity is “${SCENES[favorite].name}”.`, activity, update].filter(Boolean).join(' ') }
  }
  const cut = /^(?:break|cut|split)\s+(?:down\s+|up\s+)?(.+?)(?:\s+(?:down|up|into (?:steps|parts|pieces)))?$/i.exec(text)
  if (cut) {
    const t = kept.tasks.find((x) => !x.done && x.title.toLowerCase().includes(cut[1]!.toLowerCase()))
    if (!t) return { text: `I cannot find an open task called “${cut[1]}”.` }
    const parts = splitTask(t.title)
    return { text: `I would do “${t.title.slice(0, 40)}” in ${parts.length} steps.`, entry: note({ who, job: 'tasks', text: `Cut “${t.title.slice(0, 40)}” into ${parts.length}`, detail: parts.join('\n'), state: 'offer', plan: { do: 'split', task: t.id, parts } }) }
  }
  const routine = findRoutine(text.replace(/^(everyone|everybody|all)[,\s]+/i, ''))
  if (routine) return { text: `Start “${routine.name}”?`, save: () => void runRoutine(routine.id), yes: 'Start it' }
  const ask = parseAsk(text)
  if (ask) {
    const facts = { tasks: kept.tasks, deadlines: [...kept.deadlines, ...alsoDated()], focusLog: kept.focusLog, h24: s.clock24, events: live.calendar.data?.events ?? null }
    if (ask.kind === 'weather' && !live.weather.data) return { text: 'I do not know the weather yet. Pick your town in Settings.' }
    const r = ask.kind === 'weather' ? answerWeather(ask, live.weather.data as Parameters<typeof answerWeather>[1], { place: s.place?.name ?? '', celsius: s.celsius, h24: s.clock24 }) : ask.kind === 'due' ? answerDue(ask, facts, now) : ask.kind === 'agenda' ? answerAgenda(ask, facts, now, live.calendar) : ask.kind === 'done' ? answerDone(ask, kept) : ask.kind === 'streak' ? answerStreak(kept, now) : answerFocus(ask, facts)
    return { text: [r.title, ...r.lines].join('\n') }
  }
  const cap = parseCapture(text)
  if (cap?.kind === 'timer' && kept.timer) return { text: 'A timer is already on. Stop that one first.' }
  if (cap && cap.kind !== 'before') return { text: `${describe(cap)}?`, save: () => saveCapture(cap) }
  const sum = reckon(text.replace(/^(?:what(?:.s| is)|how much is|calculate|convert)\s+/i, '').replace(/[?.\s]+$/, ''))
  if (sum) return { text: `${sum.about}\n${sum.text}` }
  const ticked = /^(?:tick off|check off|(?:i am |i'm )?done with|i finished|mark)\s+(.+?)(?:\s+(?:as )?done)?[.!]*$/i.exec(text)
  if (ticked) {
    const t = search(ticked[1]!, kept.tasks.filter((x) => !x.done), (x) => x.title, 1)[0]
    if (!t) return { text: `I cannot find an open task called “${ticked[1]}”.` }
    return { text: `Tick off “${t.title}”?`, yes: 'Tick it off', save: () => { if (!useData.getState().tasks.find((x) => x.id === t.id)?.done) tick(t.id) } }
  }
  const look = /^(?:find|search(?: for)?|look for|where (?:is|are|did i (?:put|write)))\s+(?:my |the |a )?(.+?)[?.!]*$/i.exec(text)
  if (look) return { text: findKept(look[1]!, now) }
  const want = WANTS.find(([r]) => r.test(text))
  if (want) return doJob(who, want[1])
  const game = PLAY.find(([r]) => r.test(text))
  if (game) { playNow(game[1], who); return { text: 'On it!' } }
  const model = useModel.getState().choice
  if (model?.on && model.model && !navigator.onLine) return { text: 'That one needs your model, and there is no connection right now. Your tasks, dates, notes, sums and timers work without it.' }
  if (model?.on && model.model) {
    const b = BUDDIES.find((x) => x.id === who)!
    const r = await askModel(model, `Answer in one or two short sentences, in the voice of ${b.name}, ${b.what}: ${b.about} ${text}`.slice(0, 1900), schedule, signal)
    // It may suggest something to write down. That still waits for a yes.
    return r.kind === 'text' ? { text: r.text } : { text: `${describe(r)}?`, save: () => saveCapture(r) }
  }
  const job = jobOf(crew(), who)
  return { text: `I did not get that. Try “plan my day”, “what is due”, “remind me at 5 to stretch” or “let us race”.${job === 'signals' ? ` You have ${useNotifs.getState().list.filter((n) => !n.read && !n.dismissedAt).length} new signals, by the way.` : ''}` }
}
