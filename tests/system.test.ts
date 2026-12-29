import { describe, expect, it } from 'vitest'
import { busiest, createRunning, createTraffic, macMemory, memoryUsed, readRunning, seconds, TRAFFIC } from '../electron/system'

const LINUX = `Inter-|   Receive  |  Transmit
 face |bytes    packets errs drop fifo frame compressed multicast|bytes    packets errs drop fifo colls carrier compressed
    lo: 999 1 0 0 0 0 0 0 999 1 0 0 0 0 0 0
  eth0: 1000 5 0 0 0 0 0 0 300 4 0 0 0 0 0 0
 wlan0:500 5 0 0 0 0 0 0 50 4 0 0 0 0 0 0
docker0: 7 5 0 0 0 0 0 0 7 4 0 0 0 0 0 0`
const MAC = `Name       Mtu   Network       Address            Ipkts Ierrs     Ibytes    Opkts Oerrs     Obytes  Coll
lo0        16384 <Link#1>                          100     0       9999      100     0       9999     0
en0        1500  <Link#6>    aa:bb:cc:dd:ee:ff     200     0       4000      150     0       2500     0
en0        1500  10.0.0        10.0.0.5            200     -       4000      150     -       2500     -
en5        1500  <Link#7>                            1     0         10        1     0          5     0
utun3      1380  <Link#9>                          200     0       4000      150     0       2500     0`
const WINDOWS = 'Schnittstellenstatistik\r\n\r\n                           Empfangen            Gesendet\r\n\r\nBytes                    3921473902       110472917\r\nUnicastpakete               2901121          812121\r\n'

describe('network speed', () => {
  it('counts the real cards once, on every system and in any language', () => {
    expect(TRAFFIC.linux!(LINUX)).toEqual({ down: 1500, up: 350 })
    expect(TRAFFIC.darwin!(MAC)).toEqual({ down: 4010, up: 2505 })
    expect(TRAFFIC.win32!(WINDOWS)).toEqual({ down: 3921473902, up: 110472917 })
    for (const f of Object.values(TRAFFIC)) expect(f('')).toBeNull()
  })
  it('is a difference over time, and says nothing where there is nothing to say', async () => {
    let at = 0; let down = 1000
    const t = createTraffic('win32', async () => `Bytes ${down} 10\n`, () => at)
    expect(await t()).toBeNull()
    at = 2000; down = 5000; expect(await t()).toEqual({ down: 2000, up: 0 })
    at = 2500; down = 9999; expect(await t()).toEqual({ down: 2000, up: 0 })
    // It started again from nothing.
    at = 5000; down = 10; expect(await t()).toBeNull()
    at = 6000 + 1000; down = 2010; expect(await t()).toEqual({ down: 1000, up: 0 })
  })
  it('stops asking a computer that does not answer', async () => {
    let asked = 0; let at = 0
    const t = createTraffic('win32', async () => { asked++; throw new Error('no') }, () => (at += 5000))
    for (let i = 0; i < 6; i++) expect(await t()).toBeNull()
    expect(asked).toBe(3)
  })
})
describe('memory on a Mac', () => {
  const out = 'Mach Virtual Memory Statistics: (page size of 16384 bytes)\nPages free:      1000.\nPages wired down:    3000.\nPages purgeable:    500.\nAnonymous pages:   10000.\nPages occupied by compressor:   2000.\n'
  it('is what Activity Monitor calls used', async () => {
    expect(macMemory(out)).toBe((10000 - 500 + 3000 + 2000) * 16384); expect(macMemory('')).toBeNull()
    expect(await memoryUsed(7, 'darwin', async () => { throw new Error('no') })).toBe(7); expect(await memoryUsed(7, 'win32', async () => out)).toBe(7)
  })
})
describe('what is running', () => {
  it('reads the clocks of every system', () => { expect([seconds('1-02:03:04'), seconds('02:03:04'), seconds('3:04.56'), seconds('12.5')]).toEqual([93784, 7384, 184.56, 12.5]) })
  it('puts the processes of a program together, and measures between two looks', () => {
    const a = readRunning('  10 0:01.00 1000 Browser\n  11 0:02.00 2000 Browser Helper (Renderer)\n  12 0:09.00 100 Old\n nonsense\n', false)
    const b = readRunning('  10 0:02.00 1000 Browser\n  11 0:03.00 2000 Browser Helper (Renderer)\n  12 0:50.00 100 New\n', false)
    const list = busiest(a, b, 1, 4)
    expect(list.find((x) => x.name === 'Browser')).toEqual({ name: 'Browser', cpu: 0.5, mem: 3000 * 1024, count: 2 })
    // The number of a process is given out again, so another name is another program.
    expect(list.find((x) => x.name === 'New')!.cpu).toBe(0)
  })
  it('looks twice the first time, once after that, and once for two who ask together', async () => {
    let looks = 0; let at = 0
    const r = createRunning(2, 'win32', async () => { looks++; at += 100; return `4 ${looks}.5 1048576 editor.exe\r\n` }, async (ms) => { at += ms }, () => at)
    const [x, y] = await Promise.all([r(), r()])
    expect(looks).toBe(2); expect(x).toBe(y); expect(x).toMatchObject({ ok: true, data: [{ name: 'editor', mem: 1048576, count: 1 }] })
    await r(); expect(looks).toBe(3)
    expect((await createRunning(2, 'linux', async () => '')()).ok).toBe(false)
  })
  it('works on this computer', async () => {
    const r = await createRunning(2)()
    if (!r.ok) throw new Error(r.error)
    expect(r.data.length).toBeGreaterThan(0)
    // Two real looks at everything that runs. A Windows machine that just started takes its time.
  }, 30_000)
})
