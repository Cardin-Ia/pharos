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
