/* global VERSION, ENTRY, FIRST, REST */
// Keeps the website working without a connection. The build puts VERSION and the lists of files in front of this:
// ENTRY is the script the page starts with, FIRST is what the first screen needs, REST is everything else. See vite.config.ts and ./index.ts.
// Only files of the app itself are ever kept here. Answers from other sites never pass through.

const ROOT = new URL('./', self.location).href
const NAME = `pharos-app:${ROOT}:`
const MINE = NAME + VERSION
const known = new Set([...FIRST, ...REST].map((f) => new URL(f, ROOT).href))
/** Files with a hash in their name never change, so one from an older version is as good as new. */
const lasting = (url) => url.startsWith(`${ROOT}assets/`)

const olds = async () => (await caches.keys()).filter((k) => k.startsWith(NAME) && k !== MINE)
// Some servers add "Vary: Origin", which would make the same file look like a different one.
const find = async (cache, url) => (await caches.open(cache)).match(url, { ignoreVary: true })
const windows = async () => (await self.clients.matchAll({ type: 'window', includeUncontrolled: true })).filter((c) => c.url.startsWith(ROOT))

/** Gets one file and keeps it. A page in place of a file is what some servers answer when it is gone. */
async function fetchFile(url) {
  const r = await fetch(url, { cache: lasting(url) ? 'default' : 'no-cache', credentials: 'same-origin' })
  if (r.ok && !r.redirected && (url === ROOT || !/^text\/html/.test(r.headers.get('content-type') ?? ''))) {
    const copy = r.clone()
    // A full disk is no reason to hold back a file that did arrive.
    await caches.open(MINE).then((c) => c.put(url, copy)).catch(() => {})
  }
  return r
}

self.addEventListener('install', (e) => e.waitUntil((async () => {
  // The page comes first and alone. While a new version is being put online a server may still hand out the old page,
  // and together the two would not start. Nothing else is on its way yet, so nothing can bring this store back.
  await fetchFile(ROOT)
  const start = await find(MINE, ROOT)
  if (!start || !(await start.text()).includes(ENTRY)) { await caches.delete(MINE); throw new Error('The page is from another version') }
  const cache = await caches.open(MINE)
  for (const old of await olds()) {
    for (const url of known) {
      if (!lasting(url) || await find(MINE, url)) continue
      const had = await find(old, url)
      if (had) await cache.put(url, had)
    }
  }
  await Promise.all(FIRST.map(async (f) => {
    const url = new URL(f, ROOT).href
    if (url === ROOT || (lasting(url) && await find(MINE, url))) return
    await fetchFile(url)
    if (!await find(MINE, url)) throw new Error(`Could not keep ${f}`)
  }))
})()))

/** Old versions go, unless a tab may still be running on one. Then they go the next time there is only one tab. */
async function tidy() {
  const list = await olds()
  if ((await windows()).length > 1) return
  // What a newer version has fetched is not old, and once that one is in charge nothing here is this one's to decide.
  const { installing, waiting } = self.registration
  if ((installing && installing !== self.serviceWorker) || waiting || self.serviceWorker?.state === 'redundant') return
  await Promise.all(list.map((k) => caches.delete(k)))
}
self.addEventListener('activate', (e) => e.waitUntil(tidy().then(() => self.clients.claim())))

/** The rest of the app, one file at a time so that nothing the person does has to wait for it. */
let filling = null
const fill = async () => {
  await tidy()
  for (const f of REST) {
    const url = new URL(f, ROOT).href
    if (!await find(MINE, url)) await fetchFile(url)
  }
}

self.addEventListener('message', (e) => {
  const { type, entry } = e.data ?? {}
  if (type === 'fill') e.waitUntil(filling ??= fill().catch(() => {}).finally(() => { filling = null }))
  // Whether the page that asks already is this version. It is when it came over the network a moment ago.
  if (type === 'same') e.ports[0]?.postMessage(known.has(entry))
  // `alone` is for that page: it takes this version over without a word, but not from under another tab.
  if (type === 'take') e.waitUntil((async () => { if (!e.data.alone || (await windows()).length < 2) await self.skipWaiting() })())
})

/** The newest page when the network answers in time, the one that was kept otherwise. */
async function page(request) {
  const kept = await find(MINE, ROOT)
  const fresh = fetch(request)
  if (!kept) return fresh
  const late = new Promise((ok) => { setTimeout(ok, 3000) })
  const r = await Promise.race([fresh.catch(() => null), late])
  return r && (r.ok || r.type === 'opaqueredirect') ? r : kept
}

async function file(url) {
  const kept = await find(MINE, url)
  if (kept) return kept
  // A tab from before an update may still ask for a file of the version it runs on.
  if (!known.has(url)) for (const old of await olds()) { const had = await find(old, url); if (had) return had }
  return fetchFile(url)
}

self.addEventListener('fetch', (e) => {
  const { request } = e
  const url = new URL(request.url)
  if (request.method !== 'GET' || url.origin !== self.location.origin || request.headers.has('range')) return
  url.search = url.hash = ''
  if (request.mode === 'navigate') {
    if (url.href === ROOT || url.href === `${ROOT}index.html`) e.respondWith(page(request))
  } else if (known.has(url.href) || lasting(url.href)) e.respondWith(file(url.href))
})

self.addEventListener('notificationclick', (e) => {
  e.notification.close()
  e.waitUntil((async () => {
    const open = await windows()
    const c = open.find((x) => x.focused) ?? open.find((x) => x.visibilityState === 'visible') ?? open[0]
    if (!c) { await self.clients.openWindow(`${ROOT}?open=signals`); return }
    c.postMessage({ type: 'signals' })
    await c.focus()
  })())
})
