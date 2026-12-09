import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';

const root = fileURLToPath(new URL('../', import.meta.url));
const server = await createServer({
  root, configFile: false, appType: 'custom', optimizeDeps: { noDiscovery: true, include: [] },
  server: { middlewareMode: true, hmr: false, watch: null },
});
const storage = new Map();
Object.defineProperty(globalThis, 'localStorage', {
  configurable: true,
  value: { getItem: key => storage.get(key) ?? null, setItem: (key, value) => storage.set(key, value) },
});
try {
  const engine = await server.ssrLoadModule('/src/recommend.ts');
  const swipe = await server.ssrLoadModule('/src/swipe.ts');
  const search = await server.ssrLoadModule('/src/gallerySearch.ts');
  const { emptyFilters, wishKey } = await server.ssrLoadModule('/src/data.ts');
  const images = ['front', 'side', 'another', 'poster', 'new'].map((imageId, index) => ({
    imageId, src: `media/nail/${index}.webp`, dominantColor: '#f4ddcc', width: 600, height: 800,
  }));
  const nail = {
    id: 'collection', images, title: '秋冬美甲', noteText: '', customTags: [], palette: ['#f4ddcc'],
    taxonomy: { shapes: ['短圆甲'], styles: ['极简纯色'], moods: ['秋冬氛围'] },
  };
  const bare = { s: 0, pc: 1, sc: 0, cd: 1, tr: 1, ct: 2, lf: [0], nl: 2, ns: 0, cx: 1, cr: [0], vb: [0], cap: '奶白短圆甲' };
  const vision = { version: 1, model: 'fixture', vocab: engine.VISION_VOCAB, items: {
    front: { ...bare, cid: 0, rep: false },
    side: { ...bare, cid: 0, rep: true },
    another: { ...bare, pc: 11, nl: 4, ns: 6, cx: 4, cr: [16], cid: 1, rep: true },
    poster: { ...bare, s: 3, cid: -1, rep: false },
  } };
  const candidates = engine.buildClusterCandidates([nail], vision);
  assert.deepEqual(candidates.map(card => card.image.imageId), ['side', 'another', 'new']);
  assert.deepEqual(candidates[0].allImageIds, ['front', 'side']);
  assert.equal(candidates[2].clusterKey, 'collection::img::new');
  assert.equal(engine.buildClusterCandidates([nail]).length, 5);
  assert.equal(engine.buildClusterCandidates([{ ...nail, images: [images[3]] }], vision).length, 0);

  const seededOnce = engine.initTasteEngine([nail], vision, [wishKey(nail, images[0])], candidates);
  const seededTwice = engine.initTasteEngine([nail], vision, [wishKey(nail, images[0]), wishKey(nail, images[1])], candidates);
  assert.equal(seededOnce.seededFromWishes, true);
  assert.deepEqual(seededOnce.posteriors, seededTwice.posteriors);

  const profile = engine.emptyTasteProfile();
  const initial = structuredClone(profile);
  const { wishes } = engine.commitSwipe(profile, candidates[0], 'like', 3000, []);
  assert.deepEqual(wishes, [wishKey(nail, images[1])]);
  assert.deepEqual(profile.consumedClusters, ['collection::0']);
  assert.equal(engine.pickNextCluster(candidates, profile, ['collection::img::new']).clusterKey, 'collection::1');
  const liked = structuredClone(profile);
  engine.commitSwipe(profile, candidates[1], 'dislike', 700, wishes);
  assert.equal(profile.recentNegatives.length, 1);
  assert.equal(engine.pickNextCluster(candidates, profile).clusterKey, 'collection::img::new');
  assert.deepEqual(engine.undoSwipe(profile, wishes), { clusterKey: 'collection::1', wishes });
  assert.deepEqual(profile, liked);
  engine.commitSwipe(profile, candidates[2], 'skip', 550, wishes);
  assert.deepEqual(profile.posteriors, liked.posteriors);
  assert.equal(profile.effectiveSteps, liked.effectiveSteps);
  engine.undoSwipe(profile, wishes);
  assert.deepEqual(profile, liked);
  assert.deepEqual(engine.undoSwipe(profile, wishes), { clusterKey: 'collection::0', wishes: [] });
  assert.deepEqual(profile, initial);
  engine.commitSwipe(profile, candidates[0], 'like', 500, wishes);
  assert.deepEqual(engine.undoSwipe(profile, wishes).wishes, wishes);

  const photos = swipe.indexPhotos(candidates, vision);
  const first = wishKey(nail, images[1]);
  const second = wishKey(nail, images[2]);
  const clean = swipe.emptySwipeFeedback();
  const firstLike = swipe.toggleSwipeRating(clean, first, 'like', 3000, [], 1000);
  assert.deepEqual(firstLike.wishes, [first]);
  assert.equal(swipe.ratingFor(firstLike.feedback, first), 'like');
  const secondDislike = swipe.toggleSwipeRating(firstLike.feedback, second, 'dislike', 600, firstLike.wishes, 2000);
  const canceled = swipe.toggleSwipeRating(secondDislike.feedback, first, 'like', 3000, secondDislike.wishes, 3000);
  assert.equal(canceled.rating, 'neutral');
  assert.deepEqual(canceled.wishes, []);
  assert.equal(swipe.ratingFor(canceled.feedback, second), 'dislike');
  const onlyDislike = swipe.toggleSwipeRating(clean, second, 'dislike', 600, [], 2000);
  assert.deepEqual(swipe.tasteFromFeedback(canceled.feedback, photos), swipe.tasteFromFeedback(onlyDislike.feedback, photos));
  const changed = swipe.toggleSwipeRating(canceled.feedback, second, 'like', 1800, [], 4000);
  assert.equal(swipe.tasteFromFeedback(changed.feedback, photos).recentNegatives.length, 0);
  assert.equal(swipe.tasteFromFeedback(changed.feedback, photos).effectiveSteps, 1);
  assert.deepEqual(changed.wishes, [second]);

  const manuallyWished = swipe.toggleSwipeRating(clean, first, 'like', 1000, [first]);
  assert.deepEqual(swipe.toggleSwipeRating(manuallyWished.feedback, first, 'dislike', 1000, [first]).wishes, [first]);
  const released = swipe.releaseSwipeWish(firstLike.feedback, first);
  assert.deepEqual(swipe.toggleSwipeRating(released, first, 'like', 1000, [first]).wishes, [first]);
  const changedFromLike = swipe.toggleSwipeRating(firstLike.feedback, first, 'dislike', 1000, [first]);
  assert.deepEqual(changedFromLike.wishes, []);
  const canceledDislike = swipe.toggleSwipeRating(changedFromLike.feedback, first, 'dislike', 1000, []);
  assert.deepEqual(swipe.tasteFromFeedback(canceledDislike.feedback, photos), initial);

  const legacy = engine.emptyTasteProfile();
  engine.commitSwipe(legacy, candidates[0], 'like', 1500, []);
  engine.commitSwipe(legacy, candidates[1], 'skip', 1500, [first]);
  engine.saveTasteProfile(legacy);
  const migrated = swipe.initializeSwipe([nail], vision, [first], candidates);
  assert.deepEqual(migrated.queue.keys, [first, second]);
  assert.equal(migrated.queue.currentIndex, 1);
  assert.equal(swipe.ratingFor(migrated.feedback, second), 'neutral');
  assert.deepEqual(swipe.tasteFromFeedback(migrated.feedback, photos).posteriors, legacy.posteriors);
  assert.deepEqual(swipe.reconcileSwipeQueue(migrated.queue, new Map([[second, candidates[1]]])).keys, [second]);
  assert.equal(swipe.reconcileSwipeQueue(migrated.queue, new Map([[second, candidates[1]]])).currentIndex, 0);

  assert.deepEqual(search.tokenizeNailQuery('果冻腮红').map(group => group[0]), ['果冻', '腮红']);
  assert.deepEqual(search.tokenizeNailQuery('冰透蝴蝶结').map(group => group[0]), ['冰透', '蝴蝶结']);
  assert.deepEqual(search.tokenizeNailQuery('奶茶猫眼').map(group => group[0]), ['奶茶', '猫眼']);
  assert.deepEqual(search.tokenizeNailQuery('白法式').map(group => group[0]), ['白', '法式']);
  assert.deepEqual(search.tokenizeNailQuery('琥珀法式').map(group => group[0]), ['琥珀', '法式']);
  const index = search.buildGalleryIndex([nail], vision);
  assert.equal(search.galleryMatches(index, emptyFilters(), new Set()).length, 1);
  assert.equal(search.galleryMatches(index, { ...emptyFilters(), expand: true }, new Set()).length, 3);
  const reasonProfile = engine.emptyTasteProfile();
  for (let round = 0; round < 4; round++) engine.commitSwipe(reasonProfile, candidates[0], 'like', 1800, []);
  const reason = engine.explainCardMatch(candidates[0], reasonProfile, engine.VISION_VOCAB);
  assert.ok(reason?.startsWith('契合偏爱 · '), reason);
  console.log('Recommendation, domain search, and swipe checks passed: clustering, replay, rating changes, wish ownership and migration.');
} finally {
  delete globalThis.localStorage;
  await server.close();
}
