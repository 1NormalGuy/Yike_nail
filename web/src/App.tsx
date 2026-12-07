import { startTransition, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  emptyFilters, filtersFromUrl, getStored, imageId, readData, readOptionalData, setStored,
  toggleValue, updateUrl, wishedByStudio, wishKey, writeFilters,
  type Catalog, type Filters, type Library, type Nail, type NailImage,
} from './data';
import { Detail } from './Detail';
import { Feed, type FeedSession, type FeedStart } from './Feed';
import { Gallery, newGalleryOrder, type GalleryListState } from './Gallery';
import type { RatedAction, VisionIndex } from './recommend';
import {
  readSwipeFeedback, releaseSwipeWish, SWIPE_FEEDBACK_KEY, toggleSwipeRating, type SwipeFeedback,
} from './swipe';

const WISH_KEY = 'yike-photo-wishes-v2';
const LEGACY_WISH_KEY = 'yike-wishes-v1';

interface BrowseEntry {
  list?: GalleryListState;
  detailParent?: boolean;
  feedStart?: FeedStart;
}

function entry(): BrowseEntry {
  return history.state?.yikeBrowse ?? {};
}

function browseState(state: BrowseEntry) {
  return { ...history.state, yikeBrowse: state };
}

function readLocation() {
  const params = new URLSearchParams(location.search);
  const mode = params.get('mode');
  const gallery = mode === 'gallery' || mode === 'detail';
  return {
    baseView: gallery ? 'gallery' as const : 'feed' as const,
    filters: filtersFromUrl(params),
    nailId: params.get('nail') ?? '',
    photoId: params.get('photo') ?? '',
    ...entry(),
  };
}

function storedWishes(key: string) {
  const stored = getStored<unknown>(key, []);
  return Array.isArray(stored) ? stored.filter((value): value is string => typeof value === 'string') : [];
}

function migrateWishes(items: Nail[]) {
  const previous = storedWishes(LEGACY_WISH_KEY);
  const wishes = storedWishes(WISH_KEY);
  if (!previous.length) return wishes;
  const migrated = new Set<string>();
  const next = new Set(wishes);
  for (const nail of items) {
    if (previous.includes(nail.id) && nail.images[0]) {
      next.add(wishKey(nail, nail.images[0]));
      migrated.add(nail.id);
    }
  }
  if (migrated.size && setStored(WISH_KEY, [...next])) {
    setStored(LEGACY_WISH_KEY, previous.filter(id => !migrated.has(id)));
  }
  return [...next];
}

export function App() {
  const [route, setRoute] = useState(readLocation);
  const [swipeEntry] = useState(() => window.__yikeSwipeEntry);
  const [entryBatch, setEntryBatch] = useState(swipeEntry?.batch);
  const [data, setData] = useState<{ library: Library; catalog: Catalog }>();
  const [vision, setVision] = useState<VisionIndex>();
  const [wishes, setWishes] = useState(() => storedWishes(WISH_KEY));
  const [feedback, setFeedback] = useState(readSwipeFeedback);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [galleryOrder] = useState(newGalleryOrder);
  const feed = useRef<FeedSession>({});
  const rememberedGallery = useRef<{ filters: Filters; list?: GalleryListState } | undefined>(undefined);
  const returning = useRef(false);
  const feedbackPersisted = useRef(true);
  const loadCatalog = useRef<(() => void) | undefined>(undefined);
  const firstPhotoSettled = useRef(false);

  const onFirstPhoto = useCallback(() => {
    firstPhotoSettled.current = true;
    loadCatalog.current?.();
  }, []);

  useEffect(() => {
    if (!swipeEntry?.pending) return;
    let active = true;
    void swipeEntry.pending.then(batch => {
      if (!active) return;
      if (batch) setEntryBatch(batch);
      else loadCatalog.current?.();
    });
    return () => { active = false; };
  }, [swipeEntry]);

  useEffect(() => {
    const syncLocation = () => { returning.current = false; setRoute(readLocation()); };
    const syncStorage = (event: StorageEvent) => {
      if (event.key === WISH_KEY || event.key === null) setWishes(storedWishes(WISH_KEY));
      if (event.key === SWIPE_FEEDBACK_KEY || event.key === null) {
        setFeedback(readSwipeFeedback());
        feedbackPersisted.current = true;
      }
    };
    const restoration = history.scrollRestoration;
    history.scrollRestoration = 'manual';
    window.addEventListener('popstate', syncLocation);
    window.addEventListener('storage', syncStorage);
    return () => {
      history.scrollRestoration = restoration;
      window.removeEventListener('popstate', syncLocation);
      window.removeEventListener('storage', syncStorage);
    };
  }, []);

  useLayoutEffect(() => {
    if (route.baseView === 'feed') window.scrollTo({ top: 0, behavior: 'instant' });
  }, [route.baseView]);

  useEffect(() => {
    const request = new AbortController();
    const { signal } = request;
    let catalog: Catalog | undefined;
    let loading = false;
    let started = false;
    const priority = swipeEntry?.batch || swipeEntry?.pending ? 'low' : undefined;
    async function refresh() {
      if (loading || signal.aborted) return;
      loading = true;
      try {
        const [library, nextCatalog, index] = await Promise.all([
          readData<Library>('nails', signal, priority),
          catalog ?? readData<Catalog>('taxonomy', signal, priority),
          catalog ? undefined : readOptionalData<VisionIndex>('vision', signal, priority).catch(() => undefined),
        ]);
        if (signal.aborted) return;
        const firstLoad = !catalog;
        catalog = nextCatalog;
        startTransition(() => {
          if (firstLoad) {
            setWishes(migrateWishes(library.items));
            setVision(index);
          }
          setData(current => current?.library.updatedAt === library.updatedAt ? current : { library, catalog: nextCatalog });
          setError(false);
        });
      } catch {
        if (!signal.aborted && !catalog) setError(true);
      } finally {
        loading = false;
      }
    }
    const start = () => {
      if (started || signal.aborted) return;
      started = true;
      void import('@fontsource/noto-serif-sc/600.css').catch(() => {});
      void refresh();
    };
    loadCatalog.current = start;
    const waitForImage = (swipeEntry?.batch || swipeEntry?.pending) && !firstPhotoSettled.current && attempt === 0;
    const deadline = waitForImage ? window.setTimeout(start, 900) : undefined;
    if (!waitForImage) start();
    const timer = __STUDIO__ ? window.setInterval(() => {
      if (!document.hidden && started) void refresh();
    }, 5000) : undefined;
    return () => {
      request.abort();
      window.clearTimeout(deadline);
      window.clearInterval(timer);
      loadCatalog.current = undefined;
    };
  }, [attempt, swipeEntry]);

  useEffect(() => {
    if (!notice) return;
    const timeout = window.setTimeout(() => setNotice(''), 2400);
    return () => window.clearTimeout(timeout);
  }, [notice]);

  function retry() {
    setError(false);
    setAttempt(value => value + 1);
  }

  function persistWishes(next: string[]) {
    const saved = setStored(WISH_KEY, next);
    setWishes(next);
    if (!saved) setNotice('浏览器暂时无法保存想做记录');
    return saved;
  }

  function persistFeedback(next: SwipeFeedback) {
    feedbackPersisted.current = setStored(SWIPE_FEEDBACK_KEY, next);
    setFeedback(next);
    if (!feedbackPersisted.current) setNotice('浏览器暂时无法保存评价');
  }

  function latestFeedback() {
    return feedbackPersisted.current ? readSwipeFeedback() ?? feedback : feedback;
  }

  function rateSwipe(key: string, action: RatedAction, dwellMs: number) {
    const current = latestFeedback();
    if (!current) return;
    const result = toggleSwipeRating(current, key, action, dwellMs, wishes);
    persistFeedback(result.feedback);
    if (result.wishes !== wishes) persistWishes(result.wishes);
    return result.rating;
  }

  function toggleWish(nail: Nail, image: NailImage) {
    if (wishedByStudio(nail, image)) {
      setNotice('馆主已将这张图加入想做');
      return;
    }
    const key = wishKey(nail, image);
    const current = latestFeedback();
    if (current) {
      const next = releaseSwipeWish(current, key);
      if (next !== current) persistFeedback(next);
    }
    const next = toggleValue(wishes, key);
    if (persistWishes(next)) setNotice(next.includes(key) ? '这张图已加入想做' : '已取消这张图的想做');
  }

  function switchView(base: 'feed' | 'gallery', options: { wish?: boolean; start?: FeedStart } = {}) {
    loadCatalog.current?.();
    if (route.baseView === 'gallery') rememberedGallery.current = { filters: route.filters, list: entry().list };
    const restored = base === 'gallery' && !options.wish ? rememberedGallery.current : undefined;
    const filters = restored?.filters ?? { ...emptyFilters(), wish: Boolean(options.wish) };
    updateUrl(params => {
      params.set('mode', base);
      params.delete('nail');
      params.delete('photo');
      writeFilters(params, filters);
    }, false, browseState({ list: restored?.list, feedStart: options.start }));
    setRoute(readLocation());
  }

  function openDetail(nail: Nail, image: NailImage) {
    loadCatalog.current?.();
    updateUrl(params => {
      params.set('nail', nail.id);
      params.set('photo', imageId(image));
    }, false, browseState({ ...entry(), detailParent: true }));
    setRoute(readLocation());
  }

  function closeDetail() {
    if (returning.current) return;
    if (entry().detailParent) {
      returning.current = true;
      history.back();
    } else {
      updateUrl(params => {
        if (params.get('mode') === 'detail') params.set('mode', 'gallery');
        params.delete('nail');
        params.delete('photo');
      }, true, browseState({ ...entry(), detailParent: false }));
      setRoute(readLocation());
    }
  }

  const detailNail = data?.library.items.find(nail => nail.id === route.nailId);
  const detailImage = detailNail?.images.find(image => imageId(image) === route.photoId) ?? detailNail?.images[0];
  const wished = useMemo(() => new Set(wishes), [wishes]);

  return <>
    {route.baseView === 'gallery'
      ? <Gallery data={data} error={error} onRetry={retry} filters={route.filters} wishes={wished}
          galleryOrder={galleryOrder} list={route.list} onOpen={openDetail} onWish={toggleWish}
          onRememberList={list => history.replaceState(browseState({ ...entry(), list }), '')}
          onFilters={filters => {
            updateUrl(params => writeFilters(params, filters), true);
            setRoute(readLocation());
          }}
          onFeed={() => switchView('feed')} />
      : <Feed items={data?.library.items ?? entryBatch?.items} vision={data ? vision : entryBatch?.vision}
          catalogReady={Boolean(data)} entryCard={entryBatch?.firstKey} entryAhead={entryBatch?.ahead}
          entryRevision={data?.library.updatedAt === swipeEntry?.updatedAt ? swipeEntry?.revision : undefined}
          onFirstPhoto={onFirstPhoto} wishes={wishes} feedback={feedback}
          onFeedback={persistFeedback} onRate={rateSwipe}
          session={feed.current} start={route.feedStart} error={error} onRetry={retry}
          onOpen={openDetail} onGallery={() => switchView('gallery')} onWishGallery={() => switchView('gallery', { wish: true })} />}

    {detailNail && detailImage && <Detail key={detailNail.id} nail={detailNail} startImage={detailImage}
      isWished={image => wishedByStudio(detailNail, image) || wished.has(wishKey(detailNail, image))}
      onImageChange={image => updateUrl(params => params.set('photo', imageId(image)), true)}
      onClose={closeDetail} onWish={image => toggleWish(detailNail, image)}
      onPlay={route.baseView === 'gallery' ? image => {
        updateUrl(params => params.set('photo', imageId(image)), true);
        switchView('feed', { start: { nailId: detailNail.id, imageId: imageId(image), token: Date.now() } });
      } : undefined} />}
    <div className="toast-region gallery-toast" role="status">{notice && <div className="toast">{notice}</div>}</div>
  </>;
}
