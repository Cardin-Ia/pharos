// @vitest-environment happy-dom
import { expect, it } from 'vitest'
import { linesOf } from '../src/widgets/landing'

it('makes one task of each line, without the marks of a list', () => {
  expect(linesOf('- milk\r\n* [ ] bread\n\n2. call home friday 6pm\n[x] eggs\n3.5 kg flour\n-5 degrees')).toEqual(['milk', 'bread', 'call home friday 6pm', 'eggs', '3.5 kg flour', '-5 degrees'])
})
