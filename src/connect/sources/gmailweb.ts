import { text } from '../../core/options'
import type { MailBox, MailItem } from '../../platform/types'
import { refuse } from '../gate'
import { bearer } from '../signin'
import { odd, source, Trouble } from '../types'

const messages = 'https://gmail.googleapis.com/gmail/v1/users/me/messages'
const profile = 'https://gmail.googleapis.com/gmail/v1/users/me/profile'
const scope = 'https://www.googleapis.com/auth/gmail.readonly'
const plain = (s = '') => s.replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&')

/** What was written by the person is no mail to wait for, unless the search says where to look by itself. */
export const waitsFor = (q: string) => (/\b(in|from|label):/i.test(q) ? q : `${q} -in:sent -in:drafts`)
/** The names of who it goes to, or the address of whoever has none. */
export const people = (s: string) => (s.match(/(?:"[^"]*"|[^,"])+/g) ?? []).map((x) => x.trim().replace(/\s*<([^>]*)>$/, (_, a, at) => (at ? '' : a)).replace(/^"|"$/g, '')).filter(Boolean).slice(0, 3).join(', ').slice(0, 120)
/** What the Inbox widget looks for, unless somebody writes a search of their own. */
export const REPLIES = 'newer_than:30d (internship OR intern OR application OR interview OR recruiter) -category:promotions'

export default source<MailItem[]>({
  id: 'gmailweb', name: 'Gmail', group: 'Friends', icon: 'mail', web: true, many: true,
  about: 'Your inbox, sent mail and drafts, and mail you are waiting for. Read only. Connect each account once, like personal and school.',
  steps: [
    { text: 'Create or select a project in Google Cloud. Search for Gmail API and click Enable.', url: 'https://console.cloud.google.com/apis/library/gmail.googleapis.com' },
    { text: 'In Google Auth platform, open Branding. Click Get Started if shown. Fill in App Information, choose External under Audience, complete Contact Information and Finish, then click Create.', url: 'https://console.cloud.google.com/auth/branding' },
    { text: 'In Audience, under Test users, click Add users. Add every email address you want to connect and click Save. In Data Access, click Add or Remove Scopes, select gmail.readonly and click Save.' },
  ],
  note: 'Works in a browser and in the desktop app. A browser gets no lasting sign-in from Google without a server of ours in between, and Pharos has none, so on the website Google asks again after about an hour. Pharos reads only message details. It cannot change or send mail. For another account, connect Gmail again and pick that account. The same Client ID works. A school or workplace may have to allow it. Not tried with a real account.',
  fields: { client: text('Client ID', 256), replies: { ...text('Inbox widget looks for', 300, undefined, 'A Gmail search. Leave it empty to skip it.'), first: REPLIES } }, needs: ['client'],
  signIn: {
    authorize: 'https://accounts.google.com/o/oauth2/v2/auth', token: 'https://oauth2.googleapis.com/token', client: 'client',
    hosts: ['gmail.googleapis.com'], scopes: [scope], web: 'token', more: { prompt: 'select_account consent' },
  },
  every: 180_000,
  async load(io) {
    const get = async (url: string) => {
      const a = await io.ask({ url, headers: bearer })
      if (a.status === 401) throw new Trouble('Sign in to Gmail again.')
      if (a.status === 403) throw new Trouble('Check that Gmail API is enabled and you allowed read access to Gmail.')
      if (a.status !== 200) throw refuse('Gmail', a, io.now)
      return JSON.parse(a.text)
    }
    const had = new Map(((io.had as MailItem[] | null) ?? []).map((m) => [m.id, m]))
    const search = async (q: string): Promise<string[]> => {
      const list = await get(messages + '?' + new URLSearchParams({ q, maxResults: '10' }))
      if (!Array.isArray(list?.messages) && list?.resultSizeEstimate !== 0) throw odd('Gmail')
      return (list.messages ?? []).map((m: any) => { if (typeof m?.id !== 'string' || !/^[\w-]+$/.test(m.id)) throw odd('Gmail'); return m.id })
    }
    const look = String(io.set.replies ?? '').trim()
    const inbox = await search('in:inbox {is:unread is:important}'), replies = look ? await search(waitsFor(look)) : []
    // What is only there to be looked at must not keep the mail that waits from coming in.
    const peek = (name: string, box: MailBox) => io.part(name, () => search(`in:${box}`), [...had.values()].filter((m) => m.box === box).map((m) => m.id))
    const recent = await peek('The rest of the inbox', 'inbox'), sent = await peek('Sent mail', 'sent'), drafts = await peek('Drafts', 'drafts')
    const main = new Set([...inbox, ...replies]), ids = [...new Set([...main, ...recent, ...sent, ...drafts])]
    // Whose mailbox it is, so that a message opens in the right account. Without it everything else still works.
    const to: string = ids.length ? await get(profile).then((p) => (/^[^\s@]+@[^\s@]+$/.test(p?.emailAddress) ? p.emailAddress : ''), () => '') : ''
    const result: MailItem[] = []
    for (let i = 0; i < ids.length; i += 3) {
      result.push(...await Promise.all(ids.slice(i, i + 3).map(async (id) => {
        const box: MailBox | undefined = main.has(id) ? undefined : drafts.includes(id) ? 'drafts' : sent.includes(id) ? 'sent' : 'inbox'
        // Mail that was sent never changes, so it is asked for once.
        const old = had.get(id)
        if (box === 'sent' && old?.box === 'sent') return old
        const m = await get(messages + '/' + id + '?format=metadata&metadataHeaders=From&metadataHeaders=To&metadataHeaders=Subject')
        if (!Number.isFinite(+m.internalDate) || !Array.isArray(m.payload?.headers)) throw odd('Gmail')
        const header = (name: string): string => m.payload.headers.find((h: any) => h.name.toLowerCase() === name)?.value ?? ''
        return {
          id, from: header('from').replace(/\s*<[^>]*>$/, '').replace(/^"|"$/g, ''), subject: header('subject') || '(no subject)',
          snippet: plain(m.snippet), at: +m.internalDate, unread: !!m.labelIds?.includes('UNREAD'), url: 'https://mail.google.com/mail/' + (to && '?' + new URLSearchParams({ authuser: to })) + (box === 'drafts' ? '#drafts' : '#all/' + id), ...(to && { to }), ...(box && { box }), ...((box === 'sent' || box === 'drafts') && { who: people(header('to')) }), ...(replies.includes(id) && { reply: true }), ...(!inbox.includes(id) && { inbox: false }),
        }
      })))
    }
    return result.sort((a, b) => b.at - a.at)
  },
  found: (d) => { const n = d.filter((m) => m.box !== 'sent' && m.box !== 'drafts'); return `Loaded ${n.length} message${n.length === 1 ? '' : 's'}, ${n.filter((m) => m.unread).length} unread` },
  news: (d) => d.filter((m) => m.unread && m.inbox !== false && !m.box).map((m) => ({ id: m.id, title: m.subject, body: m.from, url: m.url })),
  demo: (now) => [{ id: 'demo', from: 'Sailing club', subject: 'Saturday on the water', snippet: 'Meet at the pier.', at: now - 120_000, unread: true, url: 'https://mail.google.com/' }],
})
