import { text } from '../../core/options'
import type { MailItem } from '../../platform/types'
import { refuse } from '../gate'
import { bearer } from '../signin'
import { odd, source, Trouble } from '../types'

const messages = 'https://gmail.googleapis.com/gmail/v1/users/me/messages'
const profile = 'https://gmail.googleapis.com/gmail/v1/users/me/profile'
const scope = 'https://www.googleapis.com/auth/gmail.readonly'
const plain = (s = '') => s.replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&')

export default source<MailItem[]>({
  id: 'gmailweb', name: 'Gmail', group: 'Friends', icon: 'mail', web: true, many: true,
  about: 'Unread and important messages in your inbox. Read only. Connect each account once, like personal and school.',
  steps: [
    { text: 'Create or select a project in Google Cloud. Search for Gmail API and click Enable.', url: 'https://console.cloud.google.com/apis/library/gmail.googleapis.com' },
    { text: 'In Google Auth platform, open Branding. Click Get Started if shown. Fill in App Information, choose External under Audience, complete Contact Information and Finish, then click Create.', url: 'https://console.cloud.google.com/auth/branding' },
    { text: 'In Audience, under Test users, click Add users. Add every email address you want to connect and click Save. In Data Access, click Add or Remove Scopes, select gmail.readonly and click Save.' },
  ],
  note: 'Pharos reads only message details. It cannot change or send mail. For another account, connect Gmail again and pick that account. The same Client ID works. A school or workplace may have to allow it. Not tried with a real account.',
  fields: { client: text('Client ID', 256) }, needs: ['client'],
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
    const list = await get(messages + '?' + new URLSearchParams({ q: 'in:inbox {is:unread is:important}', maxResults: '10' }))
    if (!Array.isArray(list?.messages) && list?.resultSizeEstimate !== 0) throw odd('Gmail')
    // Whose mailbox it is, so that a message opens in the right account. Without it everything else still works.
    const to: string = list.messages?.length ? await get(profile).then((p) => (/^[^\s@]+@[^\s@]+$/.test(p?.emailAddress) ? p.emailAddress : ''), () => '') : ''
    const result: MailItem[] = []
    const ids = list.messages ?? []
    for (let i = 0; i < ids.length; i += 3) {
      result.push(...await Promise.all(ids.slice(i, i + 3).map(async ({ id }: { id: string }) => {
        if (typeof id !== 'string' || !/^[\w-]+$/.test(id)) throw odd('Gmail')
        const m = await get(messages + '/' + id + '?format=metadata&metadataHeaders=From&metadataHeaders=Subject')
        if (!Number.isFinite(+m.internalDate) || !Array.isArray(m.payload?.headers)) throw odd('Gmail')
        const header = (name: string): string => m.payload.headers.find((h: any) => h.name.toLowerCase() === name)?.value ?? ''
        return {
          id, from: header('from').replace(/\s*<[^>]*>$/, '').replace(/^"|"$/g, ''), subject: header('subject') || '(no subject)',
          snippet: plain(m.snippet), at: +m.internalDate, unread: !!m.labelIds?.includes('UNREAD'), url: 'https://mail.google.com/mail/' + (to && '?' + new URLSearchParams({ authuser: to })) + '#all/' + id, ...(to && { to }),
        }
      })))
    }
    return result
  },
  found: (d) => `Loaded ${d.length} message${d.length === 1 ? '' : 's'}, ${d.filter((m) => m.unread).length} unread`,
  news: (d) => d.filter((m) => m.unread).map((m) => ({ id: m.id, title: m.subject, body: m.from, url: m.url })),
  demo: (now) => [{ id: 'demo', from: 'Sailing club', subject: 'Saturday on the water', snippet: 'Meet at the pier.', at: now - 120_000, unread: true, url: 'https://mail.google.com/' }],
})
