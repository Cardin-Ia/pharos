import { safeUrl } from '../../core/notify'
import { onOff, text } from '../../core/options'
import { source, Trouble, type Io } from '../types'
import { plain } from '../xml'

export interface Assignment { id: string; title: string; course: string; at?: number; url?: string; done: boolean; late?: boolean; points?: number }
export interface Course { id: string; name: string; code: string; /** As Canvas has it, in percent. Null when the course does not show one. */ score: number | null; grade: string | null; url: string }
export interface CanvasData { courses: Course[]; assignments: Assignment[]; notices: { id: string; title: string; course: string; at: number; url?: string }[] }

export const base = (v: unknown) => { const u = safeUrl(/^https?:/i.test(String(v).trim()) ? String(v).trim() : `https://${String(v).trim()}`); if (!u || !String(v).trim()) throw new Trouble('Type the address of your school\'s Canvas, like canvas.school.edu.'); return new URL(u).origin }
/** Canvas answers in pages and says in a header where the next one is. */
async function pages(io: Io, name: string, url: string): Promise<any[]> {
  const out: any[] = []
  for (let next: string | undefined = url, i = 0; next && i < 8; i++) {
    const a = await io.ask({ url: next, headers: { Authorization: 'Bearer {{token}}', Accept: 'application/json' } })
    if (a.status === 401) throw new Trouble('Canvas did not let Pharos in. Open the connection and sign in again.')
    if (a.status > 299) throw new Trouble(`Canvas answered ${a.status} for your ${name}.`)
    let got: unknown
    try { got = JSON.parse(a.text.replace(/^while\(1\);/, '')) } catch { throw new Trouble('That address answers, but not like Canvas. Check it in your browser.') }
    if (!Array.isArray(got)) throw new Trouble('That address answers, but not like Canvas. Check it in your browser.')
    out.push(...got)
    next = /<([^>]+)>;\s*rel="next"/.exec(a.headers.link ?? '')?.[1]
  }
  return out
}
const time = (v: unknown) => { const t = Date.parse(String(v ?? '')); return Number.isFinite(t) ? t : undefined }
const DAY = 86400e3

export default source<CanvasData>({
  id: 'canvas', name: 'Canvas', about: 'Assignments, grades and announcements from your courses.', group: 'School', icon: 'graduation-cap',
  web: 'Canvas does not let other websites read it. In a browser, export your Canvas calendar instead: open Canvas, Calendar, Calendar Feed, save the file, and add it under Calendar link below. The desktop app reads everything.',
  steps: [{ text: 'Sign in to Canvas in your browser and open Account, Settings.' }, { text: 'Under Approved Integrations, press "New Access Token". Some schools have turned this off, and then only the calendar file works.' }, { text: 'Name it Pharos, copy the token, and paste it here.' }],
  fields: { host: text('Address of your Canvas', 120, 'canvas.school.edu'), grades: onOff('Signal when a grade changes', true) },
  needs: ['host'],
  keys: { token: { name: 'Access token', hint: 'It can do what you can do in Canvas. Pharos only ever reads.' } },
  hosts: (set) => [new URL(base(set.host)).host],
  every: 10 * 60e3,
  async load(io) {
    const at = base(io.set.host)
    const from = new Date(io.now - 14 * DAY).toISOString()
    const raw = await pages(io, 'courses', `${at}/api/v1/courses?enrollment_state=active&include[]=total_scores&per_page=50`)
    const courses = raw.filter((c) => c?.id && c.name).map((c): Course => {
      const e = (c.enrollments ?? []).find((x: any) => x.type === 'student')
      return { id: String(c.id), name: plain(String(c.name), 80), code: plain(String(c.course_code ?? c.name), 40), score: typeof e?.computed_current_score === 'number' ? e.computed_current_score : null, grade: typeof e?.computed_current_grade === 'string' ? e.computed_current_grade : null, url: `${at}/courses/${c.id}` }
    })
    const codes = new Map(courses.map((c) => [c.id, c.code]))
    const plan = await pages(io, 'assignments', `${at}/api/v1/planner/items?start_date=${from}&per_page=100`)
    const read = async (): Promise<CanvasData['notices']> => (await pages(io, 'announcements', `${at}/api/v1/announcements?${courses.slice(0, 40).map((c) => `context_codes[]=course_${c.id}`).join('&')}&start_date=${from}&per_page=30`)).map((x) => ({ id: String(x.id), title: plain(String(x.title), 140), course: codes.get(String(x.context_code ?? '').replace('course_', '')) ?? '', at: time(x.posted_at) ?? 0, ...(safeUrl(x.html_url) && { url: safeUrl(x.html_url) }) })).sort((a, b) => b.at - a.at)
    const notices = courses.length ? await io.part('Announcements', read, (io.had as CanvasData | null)?.notices ?? []) : []
    const link = (v: unknown) => { try { return safeUrl(new URL(String(v), at).href) } catch { return undefined } }
    return {
      courses,
      assignments: plan.filter((x) => /assignment|quiz|discussion_topic|sub_assignment/.test(x?.plannable_type ?? '') && (x.plannable?.due_at || x.plannable_type !== 'discussion_topic')).map((x): Assignment => ({
        id: `${x.plannable_type}:${x.plannable_id}`, title: plain(String(x.plannable?.title ?? x.plannable?.name ?? 'Assignment'), 140), course: codes.get(String(x.course_id)) ?? plain(String(x.context_name ?? ''), 40), at: time(x.plannable?.due_at ?? x.plannable_date),
        ...(x.html_url && link(x.html_url) && { url: link(x.html_url) }), done: !!(x.submissions?.submitted || x.submissions?.graded || x.planner_override?.marked_complete), ...(x.submissions?.missing && { late: true }), ...(typeof x.plannable?.points_possible === 'number' && { points: x.plannable.points_possible }),
      })).sort((a, b) => (a.at ?? Infinity) - (b.at ?? Infinity)),
      notices,
    }
  },
  found: (d) => `Found ${d.courses.length} course${d.courses.length === 1 ? '' : 's'} and ${d.assignments.length} assignment${d.assignments.length === 1 ? '' : 's'}`,
  news: (d, set) => [
    ...d.notices.map((n) => ({ id: `a${n.id}`, title: n.title, body: `Announcement in ${n.course}`, url: n.url })),
    ...d.assignments.filter((a) => a.at).map((a) => ({ id: `w${a.id}`, title: `New: ${a.title}`, body: a.course, url: a.url })),
    ...(set.grades ? d.courses.filter((c) => c.score !== null).map((c) => ({ id: `g${c.id}:${c.score}`, of: `g${c.id}:`, title: `${c.code} is now at ${c.score}%`, body: 'Your grade changed in Canvas', url: `${c.url}/grades` })) : []),
  ],
  dates: (d) => d.assignments.flatMap((a) => (a.at ? [{ id: a.id, title: a.title, at: a.at, of: a.course, url: a.url, done: a.done }] : [])),
  facts: (d) => {
    const late = d.assignments.filter((a) => a.late && !a.done)
    return late.length ? [{ id: 'late', weight: 7, text: `${late.length} assignment${late.length === 1 ? ' is' : 's are'} marked missing in Canvas.`, url: late[0]!.url }] : []
  },
  demo: (now) => {
    const c = (id: string, code: string, name: string, score: number, grade: string): Course => ({ id, code, name, score, grade, url: 'https://example.com' })
    const a = (id: string, title: string, course: string, h: number, points: number, done = false): Assignment => ({ id, title, course, at: now + h * 3600e3, points, done, url: 'https://example.com' })
    return {
      courses: [c('1', 'CS 61B', 'Data Structures', 92.4, 'A-'), c('2', 'MATH 54', 'Linear Algebra', 88.1, 'B+'), c('3', 'ENGLISH R1A', 'Reading and Composition', 94, 'A')],
      assignments: [a('1', 'Project 2: Gitlet', 'CS 61B', 27, 40), a('2', 'Problem set 9', 'MATH 54', 51, 20), a('3', 'Essay draft', 'ENGLISH R1A', 98, 15), a('4', 'Lab 11', 'CS 61B', -20, 5, true)],
      notices: [{ id: '1', title: 'Office hours move to Soda 283 this week', course: 'CS 61B', at: now - 5 * 3600e3 }],
    }
  },
})
