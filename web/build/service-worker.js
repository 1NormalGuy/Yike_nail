const shell = 'yike-shell-__SHELL_REVISION__';
const data = 'yike-browse-data';
const wishlist = 'yike-wishlist-media';
const files = __SHELL_FILES__;
const scope = new URL(self.registration.scope);

self.addEventListener('install', event => {
  event.waitUntil(caches.open(shell).then(cache => cache.addAll(files)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(keys
    .filter(key => key.startsWith('yike-shell-') && key !== shell)
    .map(key => caches.delete(key)))).then(() => self.clients.claim()));
});

async function fetchAndCache(request, cacheName, key = request) {
  const response = await fetch(request);
  if (response.ok) {
    const cache = await caches.open(cacheName);
    await cache.put(key, response.clone()).catch(() => {});
  }
  return response;
}

function cached(cacheName, request, options) {
  return caches.open(cacheName).then(cache => cache.match(request, options));
}

self.addEventListener('fetch', event => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== scope.origin || !url.pathname.startsWith(scope.pathname)) return;
  const path = url.pathname.slice(scope.pathname.length);

  if (request.mode === 'navigate' && !url.searchParams.has('studio') && (!path || path === 'index.html')) {
    // A successful deployment supplies a new worker and an atomically precached shell.
    event.respondWith(cached(shell, scope.href).then(hit => hit || fetch(request)));
  } else if (path.startsWith('assets/')) {
    event.respondWith(cached(shell, request, { ignoreVary: true }).then(hit => hit || fetchAndCache(request, shell)));
  } else if (path === 'data/meta.json') {
    event.respondWith(fetchAndCache(request, data).then(response => response.ok ? response :
      cached(data, request).then(hit => hit || response)).catch(async () => await cached(data, request) || Response.error()));
  } else if (path.startsWith('data/') && path.endsWith('.json')) {
    event.respondWith(cached(data, request).then(hit => {
      if (hit && (url.searchParams.has('v') || path.split('/').length > 2)) return hit;
      return fetchAndCache(request, data).catch(() => hit || Response.error());
    }));
  } else if (path.startsWith('media/nails/')) {
    event.respondWith(cached(wishlist, request).then(hit => hit || fetch(request)));
  }
});
