import { copyTextToClipboard } from '../platform/copy'
import { useState } from 'react'
import type { MailItem } from '../platform/types'
import { Button, Dialog } from '../ui/kit'
import { platform } from '../platform'

const replies = {
  acknowledge: ['Acknowledge', 'Thanks for your message. I’ve received it and will take a look.'],
  details: ['Ask for details', 'Could you share a little more detail about what you need and when you need it?'],
  time: ['Ask for time', 'Could I have a little more time to look this over? I’ll follow up once I’ve checked the details.'],
  decline: ['Decline', 'Thank you for thinking of me. I’m afraid I can’t take this on at the moment.'],
} as const
export function draftReply(m: Pick<MailItem, 'from' | 'subject'>, intent: keyof typeof replies) {
  const first = m.from.trim().split(/\s+/)[0] ?? ''
  const greeting = /^[\p{L}’-]{1,32}$/u.test(first) ? 'Hi ' + first : 'Hello'
  const subject = m.subject.replace(/^(?:(?:re|fwd):\s*)+/i, '').trim()
  const line = subject && subject !== '(no subject)' ? 'Thanks for getting in touch about “' + subject.slice(0, 100) + '”.' : 'Thanks for getting in touch.'
  return greeting + ',\n\n' + (intent === 'acknowledge' ? line + ' I’ll take a look.' : replies[intent][1])
}
export function Reply({ mail }: { mail: MailItem }) {
  const [text, edit] = useState<string | null>(null)
  const [message, say] = useState('')
  const start = (intent: keyof typeof replies) => { edit(draftReply(mail, intent)); say('') }
  return <>
    <button type="button" className="reply-link" onClick={() => start('acknowledge')}>Draft reply</button>
    {text !== null && <Dialog open title="Draft reply" onClose={() => edit(null)}>
      <div className="routine-list">
        <b>{mail.subject}</b>
        <p className="fine">Choose a starting point. This draft stays here until you close it. Pharos cannot send mail.</p>
        <div className="btn-line" style={{ flexWrap: 'wrap' }}>{(Object.keys(replies) as (keyof typeof replies)[]).map((k) => <Button small key={k} onClick={() => start(k)}>{replies[k][0]}</Button>)}</div>
        <textarea aria-label="Reply" rows={7} value={text} onChange={(e) => { edit(e.target.value); say('') }} />
        <div className="btn-line">
          <Button tone="main" disabled={!text.trim()} onClick={async () => { try { await copyTextToClipboard(text); say('Copied. Paste it into your mail app.') } catch { say('Select the reply and copy it by hand.') } }}>Copy reply</Button>
          <Button onClick={() => platform.openUrl(mail.url)}>Open message</Button>
        </div>
        <p role="status">{message}</p>
      </div>
    </Dialog>}
  </>
}
