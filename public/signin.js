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
// Started by the desktop app, which waits on this computer at the port in the state. Only there, and never in an address.
if (!window.opener) {
  const said = new URLSearchParams(pharosSignIn), port = /^[\w-]{43}\.(\d{4,5})$/.exec(said.get('state') ?? '')?.[1]
  if (port && +port < 65536) {
    const form = document.createElement('form')
    form.method = 'POST'; form.action = 'http://127.0.0.1:' + port + '/'
    for (const name of ['state', 'access_token', 'expires_in', 'error']) if (said.has(name)) {
      const i = document.createElement('input')
      i.type = 'hidden'; i.name = name; i.value = said.get(name); form.append(i)
    }
    document.body.append(form); form.submit()
  }
}
