import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, expect, test } from 'vitest'
import { onQuality, quality } from '../src/store/quality'
import { useSettings } from '../src/store/settings'

afterEach(() => useSettings.setState({ batterySaver: false, performance: 'auto' }))

test('the battery saver is off at first, wins from the other settings, and gives them back', () => {
  expect(quality()).toMatchObject({ name: 'full', low: false, wait: 0, still: false })
  useSettings.setState({ performance: 'high' })
  let told = 0
  const off = onQuality(() => { told++ })
  useSettings.setState({ batterySaver: true })
  expect(quality()).toMatchObject({ name: 'saver', low: true, wait: 50, dots: 1, still: true, trips: false })
  useSettings.setState({ clock24: true })
  useSettings.setState({ batterySaver: false })
  expect(quality()).toMatchObject({ name: 'full', dots: 2 })
  expect(told).toBe(2); off()
})

const files = readdirSync('src', { recursive: true, encoding: 'utf8' }).filter((f) => /\.tsx?$/.test(f)).map((f) => ({ f: f.replaceAll('\\', '/'), text: readFileSync(join('src', f), 'utf8') }))
/** These follow a finger, wait for a drawing or put the focus somewhere. None of them goes on by itself. */
const SHORT = ['buddies/Buddy.tsx', 'ui/Grid.tsx', 'app/theme.ts', 'popout/pops.ts', 'today/Today.tsx', 'widgets/more/views/bits.tsx', 'widgets/more/views/jobs.tsx']
test('nothing draws around the quality setting', () => {
  const loops = files.filter((x) => /requestAnimationFrame\(|useAnimationFrame|setAnimationLoop/.test(x.text)).map((x) => x.f)
  expect(loops.filter((f) => !SHORT.includes(f)).sort(), 'Draw with pace() or useFrames(). They follow the quality setting.').toEqual(['backgrounds/pace.ts', 'widgets/more/views/life-bits.tsx'])
  for (const x of files) for (const [tag] of x.text.matchAll(/<Canvas\s[^>]*/g)) expect(tag, `${x.f}: a 3D canvas gets its pictures from pace()`).toContain('frameloop="never"')
  const reads = files.filter((x) => /batterySaver|\.lowPower\b|\.performance\b/.test(x.text)).map((x) => x.f).sort()
  expect(reads, 'Read quality() or useQuality().').toEqual(['store/quality.ts', 'store/settings.ts', 'theme/themes.ts', 'ui/Settings.tsx'])
})
