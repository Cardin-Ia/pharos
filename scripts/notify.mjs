// Sends one signal to the Pharos webhook: PHAROS_TOKEN=... npm run notify -- "Build finished" "All green" high
const [title = 'Hello from a script', body, priority = 'normal'] = process.argv.slice(2)
const token = process.env.PHAROS_TOKEN
if (!token) { console.error('Set PHAROS_TOKEN to the token shown in Settings, Desktop.'); process.exit(1) }
const r = await fetch(`http://127.0.0.1:${process.env.PHAROS_PORT ?? 4271}/notify`, {
  method: 'POST', headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' }, body: JSON.stringify({ title, body, priority }),
}).catch(() => null)
console.log(r ? `Pharos answered ${r.status}` : 'Pharos is not listening. Turn on the local webhook in Settings, Desktop.')
process.exit(r?.ok ? 0 : 1)
