// @vitest-environment happy-dom
import 'fake-indexeddb/auto'
import { expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { useSettings } from '../src/store/settings'
import { useLayout } from '../src/store/layout'
import { useLinks } from '../src/store/links'
import { ready } from '../src/store/persist'

it('opens 3.1.0 settings, pages and calendar without setup', async () => {
  const docs = JSON.parse(readFileSync('tests/fixtures/upgrade.json', 'utf8'))
  await new Promise<void>((resolve, reject) => {
    const open = indexedDB.open('pharos:state', 1)
    open.onupgradeneeded = () => open.result.createObjectStore('stores')
    open.onsuccess = () => {
      const tx = open.result.transaction('stores', 'readwrite')
      for (const [name, doc] of Object.entries(docs)) tx.objectStore('stores').put(doc, name)
      tx.oncomplete = () => { open.result.close(); resolve() }
      tx.onerror = () => reject(tx.error)
    }
  })
  await ready()
  expect(useSettings.getState()).toMatchObject(docs.settings.state)
  expect(useLayout.getState()).toMatchObject(docs.layout.state)
  expect(useLinks.getState().links).toEqual(docs.links.state.links)
})
