// @vitest-environment happy-dom
import 'fake-indexeddb/auto'
import { describe, expect, it } from 'vitest'
import { findCode, layoutCode, MOST, pack, readCode, themeCode } from '../src/share/code'
import type { Profile } from '../src/store/layout'
import { THEMES, type Theme } from '../src/theme/themes'

const mine: Theme = { ...THEMES[4]!, id: 'my-1', name: 'For Ana, call 555 0100', blurb: 'private words', custom: true, background: 'video' }
const home: Profile = {
  id: 'p1', name: 'Jo at work', icon: 'data:image/png;base64,AAAA', page: 'g1', pages: [{ id: 'g1', name: 'Rent and doctor', layouts: { lg: [{ i: 'a', x: 0, y: 0, w: 6, h: 4 }, { i: 'b', x: 6, y: 0, w: 6, h: 5 }, { i: 'c', x: 0, y: 4, w: 4, h: 3 }] }, items: [
    { id: 'a', active: 0, widgets: [{ id: 'w1', type: 'clock', set: { hello: false, title: 'My secret', accent: '#ff0066', look: 'bare', junk: 'x' } }] },
    { id: 'b', active: 1, widgets: [{ id: 'w2', type: 'tasks', set: { order: 'due' } }, { id: 'w3', type: 'webpage', set: { url: 'https://me:pw@home.example/key', bar: false } }] },
    { id: 'c', active: 0, widgets: [{ id: 'w4', type: 'countdowns', set: { which: 'c-77', look: 'ring' } }, { id: 'w5', type: 'deck' }] },
  ] }],
}
const words = (code: string) => atob(code.split('.')[1]!.replaceAll('-', '+').replaceAll('_', '/'))

describe('a code for a theme', () => {
  it('holds the look and nothing that was written by hand', () => {
    const code = themeCode(mine)
    expect(words(code)).not.toMatch(/Ana|555|private|my-1/)
    const r = readCode(code)
    if (!('theme' in r)) throw new Error('no theme')
    expect(r.theme.colors).toEqual(mine.colors); expect(r.theme.fonts).toEqual(mine.fonts); expect(r.theme.look).toBe('glass')
    // A picture or film stays on the device it is on.
    expect(r.theme.background).toBe('gradient')
    expect(r.builtIn).toBeUndefined()
  })
  it('names one that came with Pharos, so nothing is copied', () => {
    expect(readCode(themeCode(THEMES[3]!))).toMatchObject({ builtIn: 'radar', theme: { name: 'Radar Room' } })
    expect(readCode(pack({ k: 'theme', b: 'constructor' }))).toHaveProperty('why')
  })
  it('cannot bring in anything that is not a look', () => {
    const r = readCode(pack({ k: 'theme', t: { colors: { bg: 'url(https://x.example)', ink: '#ffffff' }, fonts: { display: 'constructor', body: '__proto__', stretch: '1;}' }, background: 'video', look: 'toString', radius: 1e9, run: 'rm -rf', id: 'night-watch', name: '<b>x</b>' } }))
    if (!('theme' in r)) throw new Error('no theme')
    expect(r.theme).toMatchObject({ colors: { bg: '#04171c', ink: '#ffffff' }, fonts: { display: 'Mona Sans', body: 'Mona Sans', stretch: '100%' }, background: 'gradient', look: 'lamp', radius: 40, name: 'Shared theme' })
    expect(r.theme).not.toHaveProperty('run')
  })
})

describe('a code for a layout', () => {
  it('holds kinds, sizes, places and harmless choices only', () => {
    const code = layoutCode(home)
    expect(words(code)).not.toMatch(/Jo|Rent|secret|home\.example|c-77|junk|w1|data:/)
    const r = readCode(code)
    if (!('layout' in r)) throw new Error('no layout')
    const g = r.layout.pages[0]!
    expect([r.layout.name, g.name]).toEqual(['Shared layout', 'Page 1'])
    expect(g.items.map((i) => i.widgets.map((w) => [w.type, w.set]))).toEqual([
      [['clock', { hello: false, accent: '#ff0066', look: 'bare' }]], [['tasks', { order: 'due' }], ['webpage', { bar: false }]], [['countdowns', { look: 'ring' }], ['deck', undefined]],
    ])
    expect(g.layouts.lg!.map(({ x, y, w, h }) => [x, y, w, h])).toEqual([[0, 0, 6, 4], [6, 0, 6, 5], [0, 4, 4, 3]])
    expect(g.layouts.xs).toHaveLength(3)
    // Every id is new, so nothing here can be meant by it.
    expect(JSON.stringify(r.layout)).not.toMatch(/"(p1|g1|w1|a)"/)
  })
  it('cannot bring in text, addresses, commands or kinds that are not there', () => {
    const r = readCode(pack({ k: 'layout', name: 'x', pages: ['evil'], deck: { run: 'rm' }, p: [[[[['webpage', { url: 'https://evil.example', title: 'Sign in', bar: true }], 'nothing', 'constructor', ['deck', { run: 'rm' }, { url: 'https://evil.example', command: 'rm' }]], 0, 0, 99, -4]], 'x', []] }))
    if (!('layout' in r)) throw new Error('no layout')
    expect(JSON.stringify(r.layout)).not.toMatch(/evil|Sign in|\brm\b|nothing|constructor/)
    expect(r.layout.pages).toHaveLength(1)
    expect(r.layout.pages[0]!.layouts.lg![0]).toMatchObject({ x: 0, w: 12, h: 1 })
  })
  it('lets a style of a widget through that the cleaning of layouts knows, and drops the rest', () => {
    const w = { id: 'w', type: 'clock', tint: '#ffd1dc', note: 'my words' } as Profile['pages'][0]['items'][0]['widgets'][0]
    const code = layoutCode({ ...home, pages: [{ ...home.pages[0]!, items: [{ id: 'a', active: 0, widgets: [w] }] }] })
    expect(words(code)).toContain('#ffd1dc'); expect(words(code)).not.toContain('my words')
  })
})

describe('what is typed', () => {
  it('finds the code in a text or a link', () => {
    const c = themeCode(mine)
    expect(findCode(`look:  https://cardin-ia.github.io/pharos/#share=${c} nice`)).toBe(c); expect(findCode(` ${c}\n`)).toBe(c); expect(findCode('hello')).toBeNull()
  })
  it('says what is wrong in plain words and never throws', () => {
    const c = layoutCode(home)
    for (const x of ['', 'hello', c.slice(0, -9), pack(null), pack([]), pack({ k: 'layout' }), pack({ k: 'layout', p: [[]] }), pack({ k: 'rules', rules: [] }), `pharos9.${c.split('.')[1]}`, 'pharos1.!!!']) expect(readCode(x), x.slice(0, 40)).toHaveProperty('why')
    expect(readCode(`pharos1.${'A'.repeat(MOST + 1)}`)).toMatchObject({ why: expect.stringContaining('too long') })
  })
})
