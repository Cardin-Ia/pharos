const utf8 = new TextEncoder()
// V1 fixes the KDF parameters, AES-256-GCM and a 128-bit authentication tag.
const magic = utf8.encode('PHAROS\x01')
const headerSize = magic.length + 16 + 12

async function parameters(header: Uint8Array<ArrayBuffer>, password: string) {
  if (!password.trim()) throw new Error('Enter a passphrase.')
  const material = await crypto.subtle.importKey('raw', utf8.encode(password), 'PBKDF2', false, ['deriveKey'])
  const key = await crypto.subtle.deriveKey({
    name: 'PBKDF2', hash: 'SHA-256', iterations: 600000, salt: header.slice(magic.length, -12),
  }, material, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt'])
  return { key, algorithm: { name: 'AES-GCM', iv: header.slice(-12), additionalData: header } }
}

export async function encryptFile(data: unknown, password: string) {
  const header = crypto.getRandomValues(new Uint8Array(headerSize))
  header.set(magic)
  const { key, algorithm } = await parameters(header, password)
  const body = await crypto.subtle.encrypt(algorithm, key, utf8.encode(JSON.stringify(data)))
  return new Blob([header, body], { type: 'application/octet-stream' })
}

export async function decryptFile(file: Blob, password: string): Promise<unknown> {
  const header = new Uint8Array(await file.slice(0, headerSize).arrayBuffer())
  if (file.size < headerSize + 16 || !magic.every((b, i) => header[i] === b)) throw new Error('Unsupported sync file.')
  const { key, algorithm } = await parameters(header, password)
  const clear = await crypto.subtle.decrypt(algorithm, key, await file.slice(headerSize).arrayBuffer())
  return JSON.parse(new TextDecoder().decode(clear))
}
