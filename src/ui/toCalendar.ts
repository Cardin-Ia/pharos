import { toICal, type Dated, type OutOptions } from '../core/icsout'
import { useData } from '../store/data'
import { toast } from '../store/ui'

const TYPE = 'text/calendar'
const file = (text: string) => new File([text], `pharos-${new Date().toISOString().slice(0, 10)}.ics`, { type: TYPE })

/** On a phone the share sheet leads straight to the calendar. A computer gets a normal download. */
export const sharesFiles = () => {
  if (!matchMedia('(pointer: coarse)').matches || !navigator.canShare) return false
  try { return navigator.canShare({ files: [file('')] }) } catch { return false }
}

function download(f: File) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(f)
  a.download = f.name
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 1000)
  toast('Saved a calendar file. Open it to add it to your calendar.', 'good')
}

/** Hands reminders, deadlines and dated tasks to the person's own calendar. Call it from a click. */
export async function calendarFile(items: Dated, options?: OutOptions) {
  const text = toICal(items, options)
  if (!text.includes('BEGIN:VEVENT')) { toast('There is nothing with a date here that is not done yet.'); return }
  const f = file(text)
  if (!sharesFiles()) { download(f); return }
  // Closing the share sheet is an answer too. Anything else means this phone will not share it after all.
  try { await navigator.share({ files: [f] }) } catch (e) { if ((e as DOMException).name !== 'AbortError') download(f) }
}
/** Everything with a date, with an alarm a day and an hour ahead. */
export const toCalendar = () => { const { reminders, deadlines, tasks } = useData.getState(); return calendarFile({ reminders, deadlines, tasks }, { leads: [1440, 60] }) }
