type Page = Pick<Document, 'hidden' | 'addEventListener' | 'removeEventListener'>
/** Runs a job now and every so often, for as long as the page can be seen. While it is hidden there is no timer at all, and coming back runs it at once. */
export function whileSeen(ms: number, job: () => void, page: Page = document): () => void {
  let timer: ReturnType<typeof setInterval> | null = null
  const change = () => {
    if (timer) clearInterval(timer)
    timer = null
    if (page.hidden) return
    timer = setInterval(job, ms)
    job()
  }
  page.addEventListener('visibilitychange', change)
  change()
  return () => { if (timer) clearInterval(timer); page.removeEventListener('visibilitychange', change) }
}
