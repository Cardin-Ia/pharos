const pharosSignIn = (location.hash || location.search).slice(1)
history.replaceState(null, '', location.pathname)
if (window.opener && pharosSignIn) {
  const local = new URL(location.href)
  local.hostname = 'localhost'
  window.addEventListener('message', (e) => {
    if (e.source !== window.opener || e.data !== 'pharos:receive') return
    // Spotify requires a literal IP even when Pharos was opened at localhost. Only a code can come back that way.
    const fromLocal = location.hostname === '127.0.0.1' && e.origin === local.origin && !new URLSearchParams(pharosSignIn).has('access_token')
    if (e.origin === location.origin || fromLocal) window.opener.postMessage({ pharosSignIn }, e.origin)
  })
  window.opener.postMessage('pharos:ready', '*')
}
// Started by the desktop app, which waits on this computer at the port in the state. The answer is locked with the key that
// app made for this one sign-in, so nothing else that listens there can read it, and it only leaves after a press.
if (!window.opener) {
  const said = new URLSearchParams(pharosSignIn), state = said.get('state') ?? ''
  const [, port, key] = /^[\w-]{43}\.(\d{4,5})\.([\w-]{87})$/.exec(state) ?? []
  if (port && +port < 65536) {
    const bytes = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0))
    const text = (b) => btoa(String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
    const lock = async () => {
      const curve = { name: 'ECDH', namedCurve: 'P-256' }
      const theirs = await crypto.subtle.importKey('raw', bytes(key), curve, false, [])
      const mine = await crypto.subtle.generateKey(curve, false, ['deriveKey'])
      const shared = await crypto.subtle.deriveKey({ name: 'ECDH', public: theirs }, mine.privateKey, { name: 'AES-GCM', length: 256 }, false, ['encrypt'])
      const iv = crypto.getRandomValues(new Uint8Array(12))
      const plain = new URLSearchParams([...said].filter(([k]) => ['access_token', 'expires_in', 'error'].includes(k)))
      const shut = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: new TextEncoder().encode(state) }, shared, new TextEncoder().encode(plain.toString()))
      const open = new Uint8Array(await crypto.subtle.exportKey('raw', mine.publicKey))
      return text(new Uint8Array([...open, ...iv, ...new Uint8Array(shut)]))
    }
    const line = document.querySelector('p'), press = document.createElement('button')
    line.textContent = 'You are almost done. Press Continue to hand this sign-in to the Pharos app on this computer. If you did not start it there, close this tab.'
    press.textContent = 'Continue to Pharos'
    Object.assign(document.body.style, { font: '16px/1.5 system-ui, sans-serif', maxWidth: '26rem', margin: '18vh auto', padding: '0 1.5rem', background: '#04171c', color: '#e9f4f1' })
    Object.assign(press.style, { font: 'inherit', fontWeight: '600', padding: '.75rem 1.4rem', border: '0', borderRadius: '.9rem', background: '#ffc766', color: '#1d1503', cursor: 'pointer' })
    press.addEventListener('click', async () => {
      press.disabled = true
      try {
        const form = document.createElement('form')
        form.method = 'POST'; form.action = 'http://127.0.0.1:' + port + '/'
        for (const [name, value] of Object.entries({ state, sealed: await lock() })) {
          const i = document.createElement('input')
          i.type = 'hidden'; i.name = name; i.value = value; form.append(i)
        }
        document.body.append(form); form.submit()
      } catch { line.textContent = 'This browser could not finish the sign-in. Go back to Pharos and try again.' }
    })
    document.body.append(press); press.focus()
  }
}
