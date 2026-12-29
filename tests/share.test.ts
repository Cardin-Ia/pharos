// @vitest-environment happy-dom
import 'fake-indexeddb/auto'
import { describe, expect, it } from 'vitest'
import { findCode, layoutCode, leftOut, MOST, pack, readCode, themeCode } from '../src/share/code'
import { page, type Profile } from '../src/store/layout'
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

describe('all of a big layout', () => {
  const big = (pages: Profile['pages']): Profile => ({ ...home, pages, page: pages[0]!.id })
  const read = (p: Profile) => { const r = readCode(layoutCode(p)); if (!('layout' in r)) throw new Error(r && 'why' in r ? r.why : ''); return r.layout }
  it('comes out of its code again', () => {
    const p = big([...Array.from({ length: 13 }, (_, i) => page(`P${i}`, [['clock', 0, i, 4, 4]])), page('Stack', [[Array.from({ length: 12 }, () => 'notes'), 0, 0, 6, 60]]), page('Many', Array.from({ length: 90 }, (_, i) => ['tasks', (i % 3) * 4, 4 * Math.floor(i / 3), 4, 4] as [string, number, number, number, number]))])
    const l = read(p)
    expect(l.pages.map((g) => [g.items.length, g.items[0]!.widgets.length])).toEqual(p.pages.map((g) => [g.items.length, g.items[0]!.widgets.length]))
    expect(l.pages.map((g) => g.layouts.lg!.map(({ x, y, w, h }) => [x, y, w, h]))).toEqual(p.pages.map((g) => g.layouts.lg!.map(({ x, y, w, h }) => [x, y, w, h]))); expect(leftOut(p, l)).toBe('')
  })
  it('fits in however long it gets, up to the limit', () => {
    const p = big(Array.from({ length: 40 }, () => page('P', Array.from({ length: 100 }, (_, i) => ['clock', 0, i * 4, 4, 4] as [string, number, number, number, number]))))
    expect(read(p).pages.flatMap((g) => g.items)).toHaveLength(4000)
  })
  it('keeps what shows only on a phone or on a wide screen, and one that has no place yet', () => {
    const g = page('P', [['clock', 0, 0, 4, 4], ['tasks', 4, 0, 4, 4], ['notes', 0, 4, 4, 4]])
    g.items[0]!.on = 'phone'; g.items[1]!.on = 'wide'; g.layouts.lg = g.layouts.lg!.slice(0, 2)
    const l = read(big([g])).pages[0]!
    expect(l.items.map((x) => [x.widgets[0]!.type, x.on])).toEqual([['clock', 'phone'], ['tasks', 'wide'], ['notes', undefined]]); expect(l.layouts.lg![2]).toMatchObject({ x: 0, y: 4 })
  })
  it('is said to be less when it is', () => {
    const p = big([page('P', [['clock', 0, 0, 4, 4]]), page('Empty', []), page('Empty', [])]); expect(leftOut(p, read(p))).toBe('2 empty pages are left out.')
  })
  it('opens from a code made before', () => {
    const old = 'pharos1.' + Buffer.from(JSON.stringify({ k: 'layout', p: [[[['clock', ['tasks', { order: 'due' }]], 0, 0, 6, 4], [[['notes', {}, { tint: 2 }]], 6, 0, 6, 4]]] })).toString('base64url')
    const r = readCode(old); expect('layout' in r && r.layout.pages[0]!.items.map((x) => x.widgets.map((w) => w.type))).toEqual([['clock', 'tasks'], ['notes']])
  })
  it('is refused as a whole when anything in it is of the wrong kind', () => {
    const box = (...b: unknown[]) => pack({ k: 'layout', p: [[[['clock'], 0, 0, 4, 4], b]] })
    for (const x of [box([{ toString: 0 }], 0, 0, 4, 4), box([[{ toString: 0 }, {}]], 0, 0, 4, 4), box([['clock', 'x']], 0, 0, 4, 4), box([['clock', {}, []]], 0, 0, 4, 4), box([7], 0, 0, 4, 4), box('clock', 0, 0, 4, 4), box(['clock'], '0', 0, 4, 4), box(['clock'], 0, null, 4, 4), box(['clock'], 0, 0, 4), box(['clock'], 0, 0, 4, 4, {}), pack({ k: 'layout', p: [[null]] }), pack({ k: 'layout', p: { length: 1 } }), pack({ k: 'theme', t: { fonts: 3, colors: [], background: { toString: 0 } } })]) expect(() => readCode(x)).not.toThrow()
    expect(readCode(box([{ toString: 0 }], 0, 0, 4, 4))).toEqual({ why: expect.stringContaining('did not put there') }); expect(readCode(box(['clock'], '0', 0, 4, 4))).toHaveProperty('why'); expect(readCode(box(['clock'], 0, 0, 4, 4))).toHaveProperty('layout')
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
