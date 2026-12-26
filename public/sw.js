// The Vue entry and its lazy routes change with each build. The offline screen
// is self-contained so it also works on the first reload, before any JS is cached.
const CACHE = 'petlife-shell-v2:offline'
const OFFLINE = '/offline.html'

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE)
    await cache.add(new Request(OFFLINE, { cache: 'reload' }))
    await self.skipWaiting()
  })())
})

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    for (const name of await caches.keys()) {
      if (/^petlife-shell-v\d+:(static|runtime|offline)$/.test(name) && name !== CACHE) {
        await caches.delete(name)
      }
    }
    await self.clients.claim()
  })())
})

self.addEventListener('fetch', event => {
  const { request } = event
  // Only the two entry paths host our hash router. Never cache visited URLs,
  // uploads or API responses. The HTTP cache handles versioned assets.
  if (request.method !== 'GET' || request.mode !== 'navigate') return
  const url = new URL(request.url)
  if (url.origin !== self.location.origin || !['/', '/index.html'].includes(url.pathname)) return
  event.respondWith((async () => {
    try {
      const response = await fetch(request)
      if (response.status < 500) return response
      return await caches.match(OFFLINE, { cacheName: CACHE }) || response
    } catch (error) {
      const offline = await caches.match(OFFLINE, { cacheName: CACHE })
      if (offline) return offline
      throw error
    }
  })())
})
