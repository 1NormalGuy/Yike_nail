const shell = 'yike-shell-__SHELL_REVISION__';
const data = 'yike-browse-data';
const wishlist = 'yike-wishlist-media';
const feedMedia = 'yike-feed-previews';
const feedCacheLimit = 240;
const files = __SHELL_FILES__;
const scripts = __SHELL_SCRIPTS__;
const optional = __OPTIONAL_FILES__;
const scope = new URL(self.registration.scope);

async function installShell() {
  const url = new URL(scope);
  url.searchParams.set('shell', shell);
  const cache = await caches.open(shell);
  const [response] = await Promise.all([fetch(url, { cache: 'reload' }), cache.addAll(files)]);
  if (!response.ok) throw new Error('Cannot download the latest shell');
  const markup = await response.clone().text();
  if (!scripts.every(script => markup.includes(`src="${script}"`))) throw new Error('Shell and assets are from different releases');
  await cache.put(scope.href, response);
  await self.skipWaiting();
}

self.addEventListener('install', event => {
  event.waitUntil(installShell());
});

self.addEventListener('message', event => {
  if (event.data !== 'warm-tools') return;
  event.waitUntil(caches.open(shell).then(async cache => {
    for (const file of optional) {
      try {
        if (!await cache.match(file, { ignoreVary: true })) await cache.add(new Request(new URL(file, scope), { priority: 'low' }));
      } catch { /* An offline tool can be cached on the next online visit. */ }
    }
  }));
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

function serveFeedPreview(event) {
  const { request } = event;
  const cachePromise = caches.open(feedMedia).catch(() => undefined);
  let downloaded;
  const response = cachePromise.then(async cache => {
    const hit = await cache?.match(request, { ignoreVary: true }).catch(() => undefined);
    if (hit) return hit;
    try {
      const fresh = await fetch(request);
      if (cache && fresh.ok) downloaded = fresh.clone();
      return fresh;
    } catch {
      const originalUrl = request.url.replace(/\/media\/feed\/[^/]+\//, '/media/nails/');
      const saved = await cached(wishlist, originalUrl).catch(() => undefined);
      if (saved) return saved;
      return Response.error();
    }
  });
  event.respondWith(response);
  event.waitUntil(response.then(async () => {
    if (!downloaded) return;
    const cache = await cachePromise;
    await cache.put(request, downloaded);
    const entries = await cache.keys();
    await Promise.all(entries.slice(0, Math.max(0, entries.length - feedCacheLimit)).map(key => cache.delete(key)));
  }).catch(() => {}));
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
  } else if (path.startsWith('media/feed/')) {
    serveFeedPreview(event);
  } else if (path.startsWith('media/nails/')) {
    event.respondWith(cached(wishlist, request).then(hit => hit || fetch(request)));
  }
});
