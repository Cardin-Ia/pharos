// @vitest-environment happy-dom
import 'fake-indexeddb/auto'
import { expect, it } from 'vitest'
import { ready, settled } from '../src/store/persist'
import { useData } from '../src/store/data'
import { exportSync, importSync, snapshot } from '../src/sync'

it('redacts credentials and merges without duplicating or dropping local tasks', async () => {
  await ready()
  useData.getState().addTask('Read')
  useData.getState().addNote('token=private_value')
  await settled()
  expect(snapshot()).not.toContain('private_value')
  const file = await exportSync('passphrase')
  useData.setState({ tasks: [] })
  useData.getState().addTask('Write')
  await settled()
  await importSync(file, 'passphrase')
  await importSync(file, 'passphrase')
  expect(useData.getState().tasks.map(t => t.title)).toEqual(['Write', 'Read'])
})
