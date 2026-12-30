import { readFileSync } from 'node:fs'

/** The page of the website, run as it is, with just enough of a document around it. `press` is its one button. */
export function page(address: string) {
  const at = new URL(address), sent: { action: string; body: URLSearchParams }[] = []
  const make = (tag: string): any => {
    const kids: any[] = [], on: Record<string, () => unknown> = {}
    return { tag, kids, on, style: {}, append: (...k: any[]) => kids.push(...k), addEventListener: (n: string, f: () => unknown) => { on[n] = f }, focus() {}, submit(this: any) { sent.push({ action: this.action, body: new URLSearchParams(kids.map((k) => [k.name, k.value])) }) } }
  }
  const body = make('body'), line = make('p')
  new Function('location', 'history', 'window', 'document', readFileSync('public/signin.js', 'utf8'))(at, { replaceState() {} }, { opener: null }, { body, createElement: make, querySelector: () => line })
  return { sent, press: () => body.kids.find((k: any) => k.tag === 'button')?.on.click() }
}
/** Where Google sends the browser back to, with a token for the state it was asked with. */
export const answered = (url: string, token = 'the-token') => 'https://example.org/signin.html#' + new URLSearchParams({ state: new URL(url).searchParams.get('state')!, access_token: token, expires_in: '3600' })
