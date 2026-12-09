import { createHash } from 'node:crypto';
import { readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import type { Plugin } from 'vite';
import { imageId, type Library, type Nail } from '../src/data';
import { buildClusterCandidates, TASTE_KEY, type VisionIndex } from '../src/recommend';
import { packSwipeBatch, SWIPE_ENTRY_KEY, SWIPE_FEEDBACK_KEY, SWIPE_QUEUE_KEY } from '../src/swipe';
import { catalogRevision } from './catalog-revision';
import { FEED_PREVIEW_VERSION, withFeedPreviews } from './feed-previews';

const ENTRY_SIZE = 32;
const SHARD_COUNT = 128;

function entryShard(id: string) {
  return [...id].reduce((hash, char) => (hash * 31 + char.charCodeAt(0)) >>> 0, 0) % SHARD_COUNT;
}

// Run before the application bundle and start the exact image the feed will display.
const startImage = `
(() => {
  const seed = JSON.parse(document.getElementById('yike-swipe-entry').textContent);
  const entry = window.__yikeSwipeEntry = { revision: seed.revision, updatedAt: seed.updatedAt, catalogRevision: seed.catalogRevision };
  const params = new URLSearchParams(location.search);
  if (params.has('studio') || params.has('nail') || ['gallery', 'detail'].includes(params.get('mode'))) return;
  const read = key => {
    try { return JSON.parse(localStorage.getItem(key) || 'null'); } catch { return null; }
  };
  const queue = read('${SWIPE_QUEUE_KEY}');
  const currentKey = queue?.keys?.[queue.currentIndex];
  const stored = currentKey && read('${SWIPE_ENTRY_KEY}');
  const feedback = read('${SWIPE_FEEDBACK_KEY}');
  if (!feedback && (read('${TASTE_KEY}') || read('yike-photo-wishes-v2')?.length || read('yike-wishes-v1')?.length)) return;
  const open = batch => {
    if (!Array.isArray(batch?.items)) return;
    const cards = batch.items.flatMap(note => note.images.map(image => ({
      key: JSON.stringify([note.id, image.imageId || image.src]), image,
    })));
    const selected = currentKey ? cards.find(card => card.key === currentKey) : cards[Math.floor(Math.random() * cards.length)];
    if (!selected) return;
    const { src, feedSrc, imageId } = selected.image;
    const path = feedSrc || src;
    if (!/^media\\/(?:nails|feed\\/[\\w-]+)\\/[\\w-]+\\/[\\w.-]+\\.webp$/.test(path)) return;
    const link = document.createElement('link');
    link.rel = 'preload';
    link.as = 'image';
    link.setAttribute('fetchpriority', 'high');
    link.href = './' + path + (imageId ? '?v=' + encodeURIComponent(imageId) : '');
    document.head.append(link);
    return entry.batch = { items: batch.items, vision: batch.vision, firstKey: selected.key,
      ahead: Array.isArray(batch.ahead) ? batch.ahead : undefined };
  };
  if (!currentKey) { open(seed); return; }
  if (stored?.revision === seed.revision && open(stored)) return;
  if (open(seed)) return;
  let nailId;
  try { [nailId] = JSON.parse(currentKey); } catch { return; }
  if (typeof nailId !== 'string') return;
  const shard = [...nailId].reduce((hash, char) => (hash * 31 + char.charCodeAt(0)) >>> 0, 0) % ${SHARD_COUNT};
  entry.pending = fetch('./data/swipe-entry/' + seed.revision + '/' + shard + '.json', { cache: 'force-cache' })
    .then(response => response.ok ? response.json() : undefined)
    .then(batch => {
      if (!batch) return;
      const notes = new Map(seed.items.map(note => [note.id, note]));
      for (const note of batch.items) notes.set(note.id, note);
      const vision = batch.vision && { ...batch.vision, items: { ...seed.vision?.items, ...batch.vision.items } };
      return open({ items: [...notes.values()], vision });
    }).catch(() => undefined);
})();
`;

export function swipeEntry(): Plugin {
  let publicDir: string;
  let publicBuild: boolean;
  let signature = '';
  let markup = '';
  const shards = new Map<string, string>();

  function loadEntry() {
    const libraryPath = join(publicDir, 'data/nails.json');
    const visionPath = join(publicDir, 'data/vision.json');
    const taxonomyPath = join(publicDir, 'data/taxonomy.json');
    const sources = publicBuild ? [libraryPath, visionPath, taxonomyPath] : [libraryPath, visionPath];
    const versions = sources.map(path => {
      const info = statSync(path, { throwIfNoEntry: false });
      return info && `${info.mtimeMs}:${info.size}`;
    });
    const nextSignature = versions.join('|');
    if (nextSignature === signature) return markup;
    signature = nextSignature;
    shards.clear();
    if (!versions[0]) return markup = '';

    const catalogText = readFileSync(libraryPath, 'utf8');
    const visionText = versions[1] ? readFileSync(visionPath, 'utf8') : '';
    const original = JSON.parse(catalogText) as Library;
    const library = publicBuild ? withFeedPreviews(original, publicDir) : original;
    const vision = visionText ? JSON.parse(visionText) as VisionIndex : undefined;
    const candidates = buildClusterCandidates(library.items, vision).flatMap(card => {
      if (!card.image.src.startsWith('media/nails/') || card.image.src.split('/').includes('..')) return [];
      const file = statSync(join(publicDir, card.image.src), { throwIfNoEntry: false });
      return file?.isFile() ? [{ card, size: file.size }] : [];
    }).sort((a, b) => a.size - b.size);
    const seen = new Set<string>();
    const selected = [];
    for (const { card } of candidates) {
      if (seen.has(card.nail.id)) continue;
      seen.add(card.nail.id);
      selected.push(card);
      if (selected.length === ENTRY_SIZE) break;
    }
    const revision = createHash('sha256').update(publicBuild ? FEED_PREVIEW_VERSION : '')
      .update(catalogText).update(visionText).digest('hex').slice(0, 16);
    const groups = new Map<number, Nail[]>();
    for (const note of library.items) {
      const bucket = entryShard(note.id);
      let notes = groups.get(bucket);
      if (!notes) groups.set(bucket, notes = []);
      notes.push({ ...note, noteText: '', authorName: '', sourceUrl: '' });
    }
    for (const [bucket, items] of groups) {
      const labels: VisionIndex['items'] = {};
      for (const item of items) for (const image of item.images) {
        const id = imageId(image);
        if (vision?.items[id]) labels[id] = vision.items[id];
      }
      shards.set(`data/swipe-entry/${revision}/${bucket}.json`, JSON.stringify({
        items, vision: vision && { ...vision, items: labels },
      }));
    }
    const payload = JSON.stringify({
      revision, updatedAt: library.updatedAt,
      catalogRevision: versions[2] ? catalogRevision(catalogText, readFileSync(taxonomyPath, 'utf8'), visionText) : undefined,
      ...packSwipeBatch(selected, vision),
    }).replace(/</g, '\\u003c');
    markup = `<script id="yike-swipe-entry" type="application/json">${payload}</script><script>${startImage}</script>`;
    return markup;
  }

  return {
    name: 'yike-swipe-entry',
    configResolved(config) {
      publicDir = config.publicDir;
      publicBuild = config.command === 'build' && config.mode !== 'studio';
    },
    transformIndexHtml: { order: 'post', handler: html => html.replace('<!-- swipe-entry -->', () => loadEntry()) },
    configureServer(server) {
      server.middlewares.use((request, response, next) => {
        const path = request.url?.split('?')[0].slice(1);
        if (!path?.startsWith('data/swipe-entry/')) return next();
        loadEntry();
        const body = shards.get(path);
        if (!body) return next();
        response.setHeader('Content-Type', 'application/json; charset=utf-8');
        response.end(body);
      });
    },
    generateBundle() {
      loadEntry();
      for (const [fileName, source] of shards) this.emitFile({ type: 'asset', fileName, source });
    },
  };
}
