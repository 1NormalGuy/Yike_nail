import { asset, dataAsset, noteDetailsData, photoAsset, wishKey, type Nail } from './data';

const enabled = import.meta.env.PROD && !__STUDIO__ && 'serviceWorker' in navigator && 'caches' in window;
const dataCache = 'yike-browse-data';
const mediaCache = 'yike-wishlist-media';

export function registerOffline() {
  if (enabled) void navigator.serviceWorker.register(asset('sw.js')).catch(() => {});
}

async function warm(cache: Cache, url: string) {
  if (await cache.match(url)) return;
  const response = await fetch(url, { cache: 'force-cache' });
  if (response.ok) await cache.put(url, response);
}

let pending = Promise.resolve();
let toolsWarmed = false;

export function syncOfflineWishes(items: Nail[], wishes: ReadonlySet<string>, revision?: string) {
  if (!enabled) return;
  const media = new Set<string>();
  const details = new Set<string>();
  for (const nail of items) {
    for (const image of nail.images) {
      if (!wishes.has(wishKey(nail, image))) continue;
      media.add(new URL(photoAsset(image), location.href).href);
      if (revision) details.add(dataAsset(noteDetailsData(nail.id, revision), revision));
    }
  }
  pending = pending.then(async () => {
    const [photos, notes] = await Promise.all([caches.open(mediaCache), caches.open(dataCache)]);
    const obsolete = (await photos.keys()).filter(request => !media.has(request.url));
    await Promise.allSettled([
      ...obsolete.map(request => photos.delete(request)),
      ...Array.from(media, url => warm(photos, url)),
      ...Array.from(details, url => warm(notes, url)),
    ]);
    if (media.size && !toolsWarmed) {
      toolsWarmed = true;
      void navigator.serviceWorker.ready.then(registration => registration.active?.postMessage('warm-tools')).catch(() => {});
    }
  }).catch(() => {});
}
