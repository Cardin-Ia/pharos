// @vitest-environment happy-dom
import 'fake-indexeddb/auto'
import { inTab } from '../src/widgets/mailtabs'
import { expect, it } from 'vitest'
import gmail, { REPLIES } from '../src/connect/sources/gmailweb'

it('one Gmail sign-in fills both the mail and the replies widget, without counting a message twice', async () => {
  const asked: string[] = []
  const io = (replies: string) => ({ set: { client: 'x', replies }, now: 0, part: (_: string, job: () => unknown) => job(), ask: async ({ url }: { url: string }) => {
    const u = new URL(url), id = /messages\/(\w+)$/.exec(u.pathname)?.[1]
    if (!id && u.pathname.endsWith('/messages')) asked.push(u.searchParams.get('q')!)
    const body = id ? { internalDate: `${{ a: 1, b: 3, c: 2 }[id]}`, snippet: '', labelIds: ['UNREAD'], payload: { headers: [{ name: 'Subject', value: id }] } }
      : u.pathname.endsWith('/profile') ? { emailAddress: 'me@example.com' }
      : { messages: (u.searchParams.get('q')!.startsWith('in:') ? /sent|drafts/.test(u.searchParams.get('q')!) ? [] : ['a', 'b'] : ['b', 'c']).map((id) => ({ id })) }
    return { ok: true, status: 200, text: JSON.stringify(body), headers: {} }
  } }) as any
  const got = await gmail.load(io(REPLIES))
  expect(got.map((m) => [m.id, m.inbox !== false, !!m.reply])).toEqual([['b', true, true], ['c', false, true], ['a', true, false]])
  // Only what is in the inbox makes a signal.
  expect(gmail.news!(got, {} as any).map((n) => n.id)).toEqual(['b', 'a'])
  expect(asked).toEqual(expect.arrayContaining(['in:sent', 'in:drafts', 'in:inbox', `${REPLIES} -in:sent -in:drafts`])); expect(asked).toHaveLength(5)
  asked.length = 0
  expect((await gmail.load(io(' '))).map((m) => m.id)).toEqual(['b', 'a']); expect(asked).toHaveLength(4)
})
it('keeps sent mail and drafts in tabs of their own, says who they go to, and makes no signal of them', async () => {
  const box: Record<string, string> = { 'in:sent': 's', 'in:drafts': 'd', 'in:inbox': 'i' }
  const io = { set: { client: 'x', replies: '' }, now: 0, had: null, part: (_: string, job: () => unknown) => job(), ask: async ({ url }: { url: string }) => {
    const u = new URL(url), id = /messages\/(\w+)$/.exec(u.pathname)?.[1], q = u.searchParams.get('q') ?? ''
    const body = id ? { internalDate: '1', labelIds: ['UNREAD'], payload: { headers: [{ name: 'From', value: 'Me <me@a.b>' }, { name: 'To', value: '"Lee, Ann" <ann@a.b>, bo@a.b' }] } } : u.pathname.endsWith('/profile') ? {} : box[q] ? { messages: [{ id: box[q] }] } : { resultSizeEstimate: 0 }
    return { ok: true, status: 200, text: JSON.stringify(body), headers: {} }
  } } as any
  const got = await gmail.load(io), of = (t: 'inbox' | 'sent' | 'drafts') => got.filter((m) => inTab(t, m)).map((m) => [m.id, m.who])
  expect([of('inbox'), of('sent'), of('drafts')]).toEqual([[['i', undefined]], [['s', 'Lee, Ann, bo@a.b']], [['d', 'Lee, Ann, bo@a.b']]])
  expect(gmail.news!(got, {} as any)).toEqual([])
})

it('never takes mail somebody sent for an answer', async () => {
  // A made-up mailbox that searches like Gmail does: an application that was sent has the same words in it.
  const has: Record<string, string[]> = { sent: ['SENT'], draft: ['DRAFT'], answer: ['INBOX', 'UNREAD'] }
  const find = (q: string) => Object.keys(has).filter((id) => { const l = has[id]!; return q.includes('-in:sent') ? !l.includes('SENT') && !l.includes('DRAFT') : q.startsWith('in:sent') ? l.includes('SENT') : q.startsWith('in:drafts') ? l.includes('DRAFT') : q.startsWith('in:inbox') ? l.includes('INBOX') : true })
  const io = { set: { client: 'x', replies: REPLIES }, now: 0, had: null, part: (_: string, job: () => unknown) => job(), ask: async ({ url }: { url: string }) => {
    const u = new URL(url), id = /messages\/(\w+)$/.exec(u.pathname)?.[1]
    return { ok: true, status: 200, headers: {}, text: JSON.stringify(id ? { internalDate: '1', labelIds: has[id], payload: { headers: [] } } : u.pathname.endsWith('/profile') ? {} : { messages: find(u.searchParams.get('q')!).map((id) => ({ id })) }) }
  } } as any
  const got = await gmail.load(io), of = (f: (m: (typeof got)[number]) => boolean) => got.filter(f).map((m) => m.id)
  expect([of((m) => inTab('inbox', m)), of((m) => inTab('sent', m)), of((m) => inTab('drafts', m)), of((m) => !!m.reply)]).toEqual([['answer'], ['sent'], ['draft'], ['answer']])
})
