import { startTransition, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import {
  emptyFilters, filtersFromUrl, getStored, imageId, readData, readOptionalData, setStored,
  toggleValue, updateUrl, wishedByStudio, wishKey, writeFilters,
  type Catalog, type Filters, type Library, type Nail, type NailImage,
} from './data';
import { Detail } from './Detail';
import { Feed, type FeedSession, type FeedStart } from './Feed';
import { Gallery, newGalleryOrder, type GalleryHandle, type GalleryListState } from './Gallery';
import type { RatedAction, VisionIndex } from './recommend';
import {
  readSwipeFeedback, releaseSwipeWish, SWIPE_FEEDBACK_KEY, toggleSwipeRating, type SwipeFeedback,
} from './swipe';
import { ModeDock } from './ui';

const WISH_KEY = 'yike-photo-wishes-v2';
const LEGACY_WISH_KEY = 'yike-wishes-v1';
const MOBILE_LAYOUT = '(max-width: 767px)';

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

export function App({ loadHeadingFont }: { loadHeadingFont: () => void }) {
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
  const [galleryOrders, setGalleryOrders] = useState(() => ({ library: newGalleryOrder(), wishes: newGalleryOrder() }));
  const [stageEntering, setStageEntering] = useState(false);
  const feed = useRef<FeedSession>({});
  const gallery = useRef<GalleryHandle | null>(null);
  const feedShuffle = useRef<(() => boolean) | null>(null);
  const rememberedGalleries = useRef<Partial<Record<'library' | 'wishes', { filters: Filters; list?: GalleryListState }>>>({});
  const lastGalleryWish = useRef(false);
  const pendingSwitch = useRef<ViewTransition | undefined>(undefined);
  const returning = useRef(false);
  const feedbackPersisted = useRef(true);
  const loadCatalog = useRef<(() => void) | undefined>(undefined);
  const firstPhotoSettled = useRef(false);

  const detailNail = useMemo(() => {
    if (!route.nailId) return;
    if (data) return data.library.items.find(nail => nail.id === route.nailId);
    const nail = entryBatch?.items.find(item => item.id === route.nailId);
    const image = nail?.images.find(photo => imageId(photo) === route.photoId);
    if (nail && image) return { ...nail, images: [image], wishlisted: wishedByStudio(nail, image) };
  }, [data, entryBatch, route.nailId, route.photoId]);
  const detailImage = detailNail?.images.find(image => imageId(image) === route.photoId) ?? detailNail?.images[0];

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
    const syncLocation = () => {
      pendingSwitch.current?.skipTransition();
      pendingSwitch.current = undefined;
      returning.current = false;
      setStageEntering(false);
      setRoute(readLocation());
    };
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
      loadHeadingFont();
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
  }, [attempt, swipeEntry, loadHeadingFont]);

  useEffect(() => {
    if (!notice) return;
    const timeout = window.setTimeout(() => setNotice(''), 2400);
    return () => window.clearTimeout(timeout);
  }, [notice]);

  const retry = useCallback(() => {
    setError(false);
    setAttempt(value => value + 1);
  }, []);

  const persistWishes = useCallback((next: string[]) => {
    const saved = setStored(WISH_KEY, next);
    setWishes(next);
    if (!saved) setNotice('浏览器暂时无法保存想做记录');
    return saved;
  }, []);

  const persistFeedback = useCallback((next: SwipeFeedback) => {
    feedbackPersisted.current = setStored(SWIPE_FEEDBACK_KEY, next);
    setFeedback(next);
    if (!feedbackPersisted.current) setNotice('浏览器暂时无法保存评价');
  }, []);

  const latestFeedback = useCallback(() => {
    return feedbackPersisted.current ? readSwipeFeedback() ?? feedback : feedback;
  }, [feedback]);

  const rateSwipe = useCallback((key: string, action: RatedAction, dwellMs: number) => {
    const current = latestFeedback();
    if (!current) return;
    const result = toggleSwipeRating(current, key, action, dwellMs, wishes);
    persistFeedback(result.feedback);
    if (result.wishes !== wishes) persistWishes(result.wishes);
    return result.rating;
  }, [latestFeedback, persistFeedback, persistWishes, wishes]);

  const toggleWish = useCallback((nail: Nail, image: NailImage) => {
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
  }, [latestFeedback, persistFeedback, persistWishes, wishes]);

  const rememberList = useCallback(() => {
    const list = gallery.current?.snapshot();
    if (list) history.replaceState(browseState({ ...entry(), list }), '');
  }, []);

  const switchView = useCallback((base: 'feed' | 'gallery', options: { wish?: boolean; start?: FeedStart } = {}) => {
    if (pendingSwitch.current) return;
    loadCatalog.current?.();
    const currentRoute = readLocation();
    if (currentRoute.baseView === 'gallery') {
      if (!currentRoute.nailId) rememberList();
      lastGalleryWish.current = currentRoute.filters.wish;
      rememberedGalleries.current[currentRoute.filters.wish ? 'wishes' : 'library'] = {
        filters: currentRoute.filters, list: entry().list,
      };
    }
    const wish = base === 'gallery' && (options.wish ?? lastGalleryWish.current);
    const restored = base === 'gallery' ? rememberedGalleries.current[wish ? 'wishes' : 'library'] : undefined;
    const filters = restored?.filters ?? { ...emptyFilters(), wish };
    const applySwitch = (animate: boolean) => {
      updateUrl(params => {
        params.set('mode', base);
        params.delete('nail');
        params.delete('photo');
        writeFilters(params, filters);
      }, false, browseState({ list: restored?.list, feedStart: options.start }));
      setStageEntering(animate);
      setRoute(readLocation());
    };
    const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
    // A viewport snapshot on mobile delays Safari's browser chrome color update.
    if (!reduced && !matchMedia(MOBILE_LAYOUT).matches && typeof document.startViewTransition === 'function') {
      const transition = document.startViewTransition(() => {
        if (pendingSwitch.current !== transition) return;
        pendingSwitch.current = undefined;
        flushSync(() => applySwitch(false));
      });
      pendingSwitch.current = transition;
    } else {
      applySwitch(!reduced);
    }
  }, [rememberList]);

  const openWishGallery = useCallback(() => switchView('gallery', { wish: true }), [switchView]);
  const switchGalleryScope = useCallback((wish: boolean) => switchView('gallery', { wish }), [switchView]);
  const shuffleGallery = useCallback((first: string, wish: boolean) => {
    const order = newGalleryOrder(first);
    setGalleryOrders(current => ({ ...current, [wish ? 'wishes' : 'library']: order }));
  }, []);

  const changeFilters = useCallback((filters: Filters) => {
    updateUrl(params => writeFilters(params, filters), true);
    setRoute(readLocation());
  }, []);

  const openDetail = useCallback((nail: Nail, image: NailImage) => {
    loadCatalog.current?.();
    rememberList();
    const photoId = imageId(image);
    updateUrl(params => {
      params.set('nail', nail.id);
      params.set('photo', photoId);
    }, false, browseState({ ...entry(), detailParent: true }));
    setRoute(current => ({ ...current, nailId: nail.id, photoId }));
  }, [rememberList]);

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

  const wished = useMemo(() => new Set(wishes), [wishes]);
  const playing = route.baseView === 'feed';

  return <>
    <div key={!playing && route.filters.wish ? 'wishes' : route.baseView} className={stageEntering ? 'stage-entering' : undefined}>
      {!playing
        ? <Gallery data={data} vision={vision} error={error} onRetry={retry} filters={route.filters} wishes={wished}
            galleryOrder={galleryOrders[route.filters.wish ? 'wishes' : 'library']} list={route.list}
            onOpen={openDetail} onWish={toggleWish} galleryRef={gallery}
            onFilters={changeFilters} onScopeChange={switchGalleryScope} onShuffle={shuffleGallery} />
        : <Feed items={data?.library.items ?? entryBatch?.items} vision={data ? vision : entryBatch?.vision}
            catalogReady={Boolean(data)} entryCard={entryBatch?.firstKey} entryAhead={entryBatch?.ahead}
            entryRevision={data?.library.updatedAt === swipeEntry?.updatedAt ? swipeEntry?.revision : undefined}
            onFirstPhoto={onFirstPhoto} wishes={wishes} feedback={feedback}
            onFeedback={persistFeedback} onRate={rateSwipe}
            session={feed.current} start={route.feedStart} error={error} onRetry={retry} shuffleRef={feedShuffle}
            onOpen={openDetail} onWishGallery={openWishGallery} />}
    </div>

    {detailNail && detailImage && <Detail key={detailNail.id} nail={detailNail} startImage={detailImage} vision={data ? vision : entryBatch?.vision}
      loadingAlbum={!data} onRetryAlbum={!data && error ? retry : undefined}
      isWished={image => wishedByStudio(detailNail, image) || wished.has(wishKey(detailNail, image))}
      onImageChange={image => updateUrl(params => {
        if (params.get('nail') === detailNail.id) params.set('photo', imageId(image));
      }, true)}
      onClose={closeDetail} onWish={image => toggleWish(detailNail, image)}
      onPlay={route.baseView === 'gallery' ? image => {
        updateUrl(params => params.set('photo', imageId(image)), true);
        switchView('feed', { start: { nailId: detailNail.id, imageId: imageId(image), token: Date.now() } });
      } : undefined} />}
    <div className={`mode-dock-scrim${playing ? ' is-feed' : ''}`} aria-hidden="true" />
    <ModeDock playing={playing} onChange={nextPlaying => switchView(nextPlaying ? 'feed' : 'gallery')}
      onShuffle={() => {
        const changed = playing ? feedShuffle.current?.() : gallery.current?.shuffle();
        setNotice(changed ? '' : '当前没有其他图片可换顺序');
        return Boolean(changed);
      }} />
    <div className="toast-region gallery-toast" role="status">{notice && <div className="toast">{notice}</div>}</div>
  </>;
}
