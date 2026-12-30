import { expect, it } from 'vitest'
import gmail, { REPLIES } from '../src/connect/sources/gmailweb'

it('one Gmail sign-in fills both the mail and the replies widget, without counting a message twice', async () => {
  const asked: string[] = []
  const io = (replies: string) => ({ set: { client: 'x', replies }, now: 0, ask: async ({ url }: { url: string }) => {
    const u = new URL(url), id = /messages\/(\w+)$/.exec(u.pathname)?.[1]
    if (!id && u.pathname.endsWith('/messages')) asked.push(u.searchParams.get('q')!)
    const body = id ? { internalDate: `${{ a: 1, b: 3, c: 2 }[id]}`, snippet: '', labelIds: ['UNREAD'], payload: { headers: [{ name: 'Subject', value: id }] } }
      : u.pathname.endsWith('/profile') ? { emailAddress: 'me@example.com' }
      : { messages: (u.searchParams.get('q')!.startsWith('in:inbox') ? ['a', 'b'] : ['b', 'c']).map((id) => ({ id })) }
    return { ok: true, status: 200, text: JSON.stringify(body), headers: {} }
  } }) as any
  const got = await gmail.load(io(REPLIES))
  expect(got.map((m) => [m.id, m.inbox !== false, !!m.reply])).toEqual([['b', true, true], ['c', false, true], ['a', true, false]])
  // Only what is in the inbox makes a signal.
  expect(gmail.news!(got, {} as any).map((n) => n.id)).toEqual(['b', 'a'])
  expect(asked).toHaveLength(2)
  asked.length = 0
  expect((await gmail.load(io(' '))).map((m) => m.id)).toEqual(['b', 'a']); expect(asked).toHaveLength(1)
})
