/** Writes down what is said, with what the browser has for that. It only listens after a press, and nothing is sent off before the person does it. */
interface Rec { lang: string; interimResults: boolean; onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null; onend: (() => void) | null; onerror: ((e: { error: string }) => void) | null; start(): void; stop(): void; abort(): void }
const w = window as unknown as Record<string, (new () => Rec) | undefined>
const Make = w.SpeechRecognition ?? w.webkitSpeechRecognition
/** The desktop app has the name of it, and nobody who listens. */
export const canListen = !!Make && !/electron/i.test(navigator.userAgent)
export function listen(heard: (text: string) => void, end: (why?: string) => void): () => void {
  const r = new Make!()
  let why: string | undefined
  r.lang = navigator.language; r.interimResults = true
  r.onresult = (e) => heard(Array.from(e.results, (x) => x[0]!.transcript).join(' ').slice(0, 400))
  r.onerror = (e) => { if (e.error !== 'aborted' && e.error !== 'no-speech') why = e.error === 'not-allowed' ? 'The microphone is not allowed for this page.' : 'I could not hear you. Type it instead.' }
  r.onend = () => end(why)
  try { r.start() } catch { end('I could not hear you. Type it instead.') }
  return () => r.stop()
}
