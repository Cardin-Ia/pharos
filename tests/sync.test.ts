import { expect, it } from 'vitest'
import { decryptFile, encryptFile } from '../src/sync/crypto'

const data = { notes: ['Moon 🌙'] }
const password = 'a long private phrase'

it('round trips with fresh salt and IV', async () => {
  const file = await encryptFile(data, password)
  expect(await decryptFile(file, password)).toEqual(data)
  const other = await encryptFile(data, password)
  for (const [start, end] of [[7, 23], [23, 35]]) {
    expect([...new Uint8Array(await file.slice(start, end).arrayBuffer())]).not.toEqual([...new Uint8Array(await other.slice(start, end).arrayBuffer())])
  }
})
it('rejects an incorrect passphrase', async () => {
  await expect(decryptFile(await encryptFile(data, password), 'wrong')).rejects.toThrow()
})
it('rejects changed version, salt, IV, ciphertext and tag', async () => {
  const file = await encryptFile(data, password)
  for (const index of [6, 7, 23, 35, file.size - 1]) {
    const bytes = new Uint8Array(await file.arrayBuffer())
    bytes[index] ^= 1
    await expect(decryptFile(new Blob([bytes]), password)).rejects.toThrow()
  }
})
