import { mkdtempSync, rmSync } from 'node:fs'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, it } from 'vitest'
import { createParts } from '../electron/parts'

it('brings the phone deck up later when it could not start', async () => {
  const folder = mkdtempSync(join(tmpdir(), 'pharos-parts-'))
  const parts = createParts({
    data: (n) => join(folder, n), self: () => ({ cpu: 0, mem: 0 }), fetch, incoming() {}, link: { act() {} }, front() {}, icon: '', phoneHost: '127.0.0.1',
    vault: { available: () => true, encrypt: (t) => Buffer.from(t), decrypt: (b) => b.toString() },
  })
  const other = createServer()
  await new Promise<void>((done) => other.listen(0, '127.0.0.1', done))
  const { port } = other.address() as { port: number }
  const settings = { launchAtLogin: false, startHidden: false, nativeNotifications: true, webhook: { enabled: false, port: 4271 }, phone: { enabled: true, port }, site: { enabled: false, port: 4273 } }
  try {
    await expect(parts.serve(settings)).rejects.toThrow('used by another program')
    expect(await parts.phone.info(false)).toBeNull()
    await new Promise((done) => other.close(done))
    expect((await parts.phone.info(false))?.url).toContain(`:${port}`)
    await parts.serve({ ...settings, phone: { enabled: false, port } })
    expect(await parts.phone.info(false)).toBeNull()
  } finally { parts.stop(); rmSync(folder, { recursive: true, force: true }) }
})
