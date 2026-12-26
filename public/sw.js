const VERSION = 'petlife-shell-v1'
const STATIC = `${VERSION}:static`
const RUNTIME = `${VERSION}:runtime`
self.addEventListener('install', event => {
  event.waitUntil(caches.open(STATIC).then(cache => cache.addAll(['/', '/index.html', '/favicon.svg', '/manifest.webmanifest'])).then(() => self.skipWaiting()))
})
self.addEventListener('activate', event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(key => !key.startsWith(VERSION)).map(key => caches.delete(key)))).then(() => self.clients.claim()))
})
function cacheResponse(cacheName, request, response) {
  if (!response || !response.ok || response.type === 'opaque') return response
  const copy = response.clone()
  caches.open(cacheName).then(cache => cache.put(request, copy)).catch(() => {})
  return response
}
self.addEventListener('fetch', event => {
  const request = event.request
  const url = new URL(request.url)
  if (request.method !== 'GET' || url.origin !== self.location.origin || url.pathname.startsWith('/api/') || url.pathname.startsWith('/uploads/')) return
  if (request.mode === 'navigate') {
    event.respondWith(fetch(request).then(response => cacheResponse(STATIC, request, response)).catch(() => caches.match('/index.html')))
    return
  }
  if (!url.pathname.startsWith('/assets/') && !url.pathname.startsWith('/images/')) return
  event.respondWith(caches.match(request).then(cached => cached || fetch(request).then(response => cacheResponse(RUNTIME, request, response))))
})
