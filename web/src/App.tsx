import { lazy, startTransition, Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import {
  emptyFilters, filtersFromUrl, getStored, imageId, noteDetailsData, readData, setStored,
  toggleValue, updateUrl, wishedByStudio, wishKey, writeFilters,
  type Catalog, type Filters, type Library, type Nail, type NailImage, type NoteDetails,
} from './data';
import { requestBrowseCatalog, type BrowseCatalog } from './browseCatalog';
import { Detail, type DetailPanel, type DetailTag } from './Detail';
import { Feed, type FeedSession, type FeedStart } from './Feed';
import { Gallery, newGalleryOrder, type GalleryHandle, type GalleryListState } from './Gallery';
import { buildClusterCandidates, TASTE_KEY, type RatedAction, type VisionIndex } from './recommend';
import {
  emptySwipeFeedback, initializeSwipe, readSwipeFeedback, releaseSwipeWish,
  SWIPE_ENTRY_KEY, SWIPE_FEEDBACK_KEY, SWIPE_QUEUE_KEY, toggleSwipeRating, type SwipeFeedback,
} from './swipe';
import { ModeDock, ToolBoundary, ToolLoading } from './ui';
import { syncOfflineWishes } from './offline';
import type { JournalView } from './Journal';
import { deleteJournalRecord, editJournalRecord, JOURNAL_CHANGE, newJournalRecord, readJournal, replaceJournal, saveJournalRecord, type JournalRecord } from './journalStore';
import type { JournalTransfer } from './journalTransfer';
import { WISH_PRIORITY_EVENT, WISH_PRIORITY_KEY, type WishDecisionPanel } from './WishDecisions';

const WISH_KEY = 'yike-photo-wishes-v2';
const LEGACY_WISH_KEY = 'yike-wishes-v1';
const MOBILE_LAYOUT = '(max-width: 767px)';
const Journal = lazy(() => import('./Journal').then(module => ({ default: module.Journal })));

interface Notice { message: string; undo?: () => void; duration?: number }

interface BrowseEntry {
  list?: GalleryListState;
  detailParent?: boolean;
  detailPanel?: DetailPanel;
  feedStart?: FeedStart;
  galleryVisit?: number;
  journal?: JournalView;
  wishDecision?: WishDecisionPanel;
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

function storeBackupSettings(transfer: JournalTransfer) {
  const entries = [
    [WISH_KEY, transfer.wishes], [LEGACY_WISH_KEY, transfer.legacyWishes],
    [WISH_PRIORITY_KEY, transfer.priority], [SWIPE_FEEDBACK_KEY, transfer.feedback],
    [TASTE_KEY, null], [SWIPE_QUEUE_KEY, null], [SWIPE_ENTRY_KEY, null],
  ] as const;
  const previous = entries.map(([key]) => [key, localStorage.getItem(key)] as const);
  function write(key: string, raw: string | null) {
    if (raw === null) localStorage.removeItem(key);
    else localStorage.setItem(key, raw);
  }
  const rollback = () => previous.forEach(([key, value]) => write(key, value));
  try {
    for (const [key, value] of entries) write(key, value === null ? null : JSON.stringify(value));
  } catch (error) {
    rollback();
    throw error;
  }
  return rollback;
}

export function App({ loadHeadingFont, onStartupReady }: { loadHeadingFont: () => void; onStartupReady?: () => void }) {
  const [route, setRoute] = useState(readLocation);
  const [swipeEntry] = useState(() => window.__yikeSwipeEntry);
  const [entryBatch, setEntryBatch] = useState(swipeEntry?.batch);
  const [data, setData] = useState<{ library: Library; catalog: Catalog; revision?: string }>();
  const dataReady = Boolean(data);
  const [vision, setVision] = useState<VisionIndex>();
  const [wishes, setWishes] = useState(() => storedWishes(WISH_KEY));
  const [feedback, setFeedback] = useState(readSwipeFeedback);
  const [notice, setNotice] = useState<Notice>();
  const [toastLeaving, setToastLeaving] = useState(false);
  const [journal, setJournal] = useState<JournalRecord[]>();
  const [notes, setNotes] = useState<Record<string, Record<string, NoteDetails>>>({});
  const [noteError, setNoteError] = useState('');
  const [noteAttempt, setNoteAttempt] = useState(0);
  const [search, setSearch] = useState<{ revision: string; items: Record<string, string> }>();
  const [error, setError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [galleryOrders, setGalleryOrders] = useState(() => ({ library: newGalleryOrder(), wishes: newGalleryOrder() }));
  const [stageEntering, setStageEntering] = useState(false);
  const [stageDir, setStageDir] = useState<'to-feed' | 'to-gallery' | 'to-wishes'>('to-gallery');
  const feed = useRef<FeedSession>({});
  const gallery = useRef<GalleryHandle | null>(null);
  const feedShuffle = useRef<(() => boolean) | null>(null);
  const rememberedGalleries = useRef<Partial<Record<'library' | 'wishes', { filters: Filters; list?: GalleryListState; visit?: number }>>>({});
  const pendingSwitch = useRef<ViewTransition | undefined>(undefined);
  const returning = useRef(false);
  const selectedAfterPanel = useRef<{ nailId: string; photoId: string } | undefined>(undefined);
  const feedbackPersisted = useRef(true);
  const loadCatalog = useRef<(() => void) | undefined>(undefined);
  const firstPhotoSettled = useRef(false);
  const wishState = useRef(wishes);
  const stamping = useRef(new Set<string>());
  const feedbackState = useRef(feedback);
  const noticeRef = useRef<Notice | undefined>(undefined);
  noticeRef.current = notice;
  const announce = useCallback((message: string, undo?: () => void, duration?: number) => {
    const next = { message, undo, duration };
    noticeRef.current = next;
    setNotice(next);
  }, []);
  const dismissNotice = useCallback(() => {
    if (!noticeRef.current) return;
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
      noticeRef.current = undefined;
      setNotice(undefined);
      setToastLeaving(false);
      return;
    }
    setToastLeaving(true);
  }, []);
  const journalOpen = Boolean(route.journal && !route.nailId);
  const photoIndex = useMemo(() => {
    const photos = new Map<string, { nail: Nail; image: NailImage }>();
    if (!data || (!wishes.length && !journalOpen)) return photos;
    const byId = new Map(data.library.items.map(nail => [nail.id, nail]));
    const needed = new Set(wishes);
    if (journalOpen) for (const record of journal ?? []) needed.add(record.key);
    for (const key of needed) {
      try {
        const pair: unknown = JSON.parse(key);
        if (!Array.isArray(pair) || pair.length !== 2) continue;
        const nail = byId.get(pair[0]);
        const image = nail?.images.find(photo => imageId(photo) === pair[1]);
        if (nail && image) photos.set(key, { nail, image });
      } catch { /* An invalid local favorite has no matching photo. */ }
    }
    return photos;
  }, [data, journal, journalOpen, wishes]);

  const detailBase = useMemo(() => {
    if (!route.nailId) return;
    if (data) return data.library.items.find(nail => nail.id === route.nailId);
    const nail = entryBatch?.items.find(item => item.id === route.nailId);
    const image = nail?.images.find(photo => imageId(photo) === route.photoId);
    if (nail && image) return { ...nail, images: [image], wishlisted: wishedByStudio(nail, image) };
  }, [data, entryBatch, route.nailId, route.photoId]);
  const revision = data?.revision;
  const detailPath = detailBase && revision ? noteDetailsData(detailBase.id, revision) : '';
  const detailNotes = notes[detailPath];
  const note = detailBase && detailNotes?.[detailBase.id];
  const detailNail = useMemo(() => detailBase && note ? { ...detailBase, ...note } : detailBase, [detailBase, note]);
  const detailImage = detailNail?.images.find(image => imageId(image) === route.photoId) ?? detailNail?.images[0];

  useEffect(() => {
    if (!dataReady) return;
    let active = true;
    const refresh = () => { void readJournal().then(items => { if (active) setJournal(items); })
      .catch(() => { if (active) setJournal(current => current ?? []); }); };
    const storage = (event: StorageEvent) => { if (event.key === JOURNAL_CHANGE) refresh(); };
    const idle = window.requestIdleCallback?.(refresh, { timeout: 500 });
    const timer = idle === undefined ? window.setTimeout(refresh, 0) : undefined;
    window.addEventListener('storage', storage);
    return () => {
      active = false;
      if (idle !== undefined) window.cancelIdleCallback(idle);
      window.clearTimeout(timer);
      window.removeEventListener('storage', storage);
    };
  }, [dataReady]);

  useEffect(() => {
    if (!detailPath || !revision || detailNotes) return;
    const request = new AbortController();
    void readData<Record<string, NoteDetails>>(detailPath, request.signal, undefined, revision).then(items => {
      setNotes(current => ({ ...current, [detailPath]: items }));
    }).catch(() => { if (!request.signal.aborted) setNoteError(detailPath); });
    return () => request.abort();
  }, [detailPath, revision, detailNotes, noteAttempt]);

  const searching = route.baseView === 'gallery' && Boolean(route.filters.q.trim());
  const noteSearch = search?.revision === revision ? search?.items : undefined;
  useEffect(() => {
    if (!searching || !revision || noteSearch) return;
    const request = new AbortController();
    void readData<Record<string, string>>('nails-search', request.signal, 'low', revision)
      .then(items => setSearch({ revision, items })).catch(() => {});
    return () => request.abort();
  }, [noteSearch, revision, searching]);

  useEffect(() => {
    if (!data || !route.nailId || detailBase) return;
    updateUrl(params => {
      if (params.get('mode') === 'detail') params.set('mode', 'gallery');
      params.delete('nail');
      params.delete('photo');
    }, true, browseState({ ...entry(), detailParent: false }));
    setRoute(readLocation());
    announce('该款式可能已下架或被移除');
  }, [announce, data, detailBase, route.nailId]);

  const onFirstPhoto = useCallback(() => {
    firstPhotoSettled.current = true;
    onStartupReady?.();
    loadCatalog.current?.();
  }, [onStartupReady]);

  useEffect(() => {
    if (error || data?.library.items.length === 0) onStartupReady?.();
  }, [data, error, onStartupReady]);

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
      const photo = selectedAfterPanel.current;
      selectedAfterPanel.current = undefined;
      if (photo) updateUrl(params => {
        if (params.get('nail') === photo.nailId) params.set('photo', photo.photoId);
      }, true);
      setRoute(readLocation());
    };
    const syncStorage = (event: StorageEvent) => {
      if (event.key === WISH_KEY || event.key === null) setWishes(wishState.current = storedWishes(WISH_KEY));
      if (event.key === SWIPE_FEEDBACK_KEY || event.key === null) {
        setFeedback(feedbackState.current = readSwipeFeedback());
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

  useLayoutEffect(() => {
    const media = matchMedia('(prefers-color-scheme: dark)');
    const sync = () => {
      const meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
      if (meta) meta.content = media.matches ? '#181311' : '#FBF6F1';
    };
    sync();
    media.addEventListener?.('change', sync);
    return () => media.removeEventListener?.('change', sync);
  }, []);

  useEffect(() => {
    const request = new AbortController();
    const { signal } = request;
    let catalog: Catalog | undefined;
    let loading = false;
    let started = false;
    let fontIdle: number | undefined;
    let fontTimer: number | undefined;
    const priority = swipeEntry?.batch || swipeEntry?.pending ? 'low' : undefined;
    function applyCatalog({ library, catalog: nextCatalog, revision, vision: index }: BrowseCatalog) {
      if (signal.aborted) return;
      const firstLoad = !catalog;
      catalog = nextCatalog;
      if (firstLoad) {
        fontIdle = window.requestIdleCallback?.(loadHeadingFont, { timeout: 800 });
        if (fontIdle === undefined) fontTimer = window.setTimeout(loadHeadingFont, 0);
      }
      startTransition(() => {
        if (firstLoad) setWishes(wishState.current = migrateWishes(library.items));
        if (firstLoad || index) setVision(index);
        setData(current => current && current.library.updatedAt === library.updatedAt && current.revision === revision
          ? current : { library, catalog: nextCatalog, revision });
        setError(false);
      });
    }
    async function refresh() {
      if (loading || signal.aborted) return;
      loading = true;
      try {
        const { initial, updated } = requestBrowseCatalog({ signal, priority,
          bakedRevision: swipeEntry?.catalogRevision, existingCatalog: catalog });
        applyCatalog(await initial);
        const latest = await updated;
        if (latest) applyCatalog(latest);
      } catch {
        if (!signal.aborted && !catalog) setError(true);
      } finally {
        loading = false;
      }
    }
    const start = () => {
      if (started || signal.aborted) return;
      started = true;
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
      if (fontIdle !== undefined) window.cancelIdleCallback(fontIdle);
      window.clearTimeout(fontTimer);
      window.clearTimeout(deadline);
      window.clearInterval(timer);
      loadCatalog.current = undefined;
    };
  }, [attempt, swipeEntry, loadHeadingFont]);

  useEffect(() => {
    if (!notice) { setToastLeaving(false); return; }
    setToastLeaving(false);
    const timeout = window.setTimeout(dismissNotice, notice.duration ?? 2400);
    return () => window.clearTimeout(timeout);
  }, [dismissNotice, notice]);

  useEffect(() => {
    if (!toastLeaving) return;
    const clearTimer = window.setTimeout(() => {
      noticeRef.current = undefined;
      setNotice(undefined);
      setToastLeaving(false);
    }, 130);
    return () => window.clearTimeout(clearTimer);
  }, [toastLeaving]);

  const retry = useCallback(() => {
    setError(false);
    setAttempt(value => value + 1);
  }, []);

  const persistWishes = useCallback((next: string[]) => {
    const saved = setStored(WISH_KEY, next);
    setWishes(wishState.current = next);
    if (!saved) announce('浏览器暂时无法保存想做记录');
    return saved;
  }, [announce]);

  const persistFeedback = useCallback((next: SwipeFeedback) => {
    feedbackPersisted.current = setStored(SWIPE_FEEDBACK_KEY, next);
    setFeedback(feedbackState.current = next);
    if (!feedbackPersisted.current) announce('浏览器暂时无法保存评价');
  }, [announce]);

  const latestFeedback = useCallback(() => {
    return feedbackPersisted.current ? readSwipeFeedback() ?? feedbackState.current : feedbackState.current;
  }, []);

  const undoChange = useCallback((key: string, before: SwipeFeedback['ratings'][string] | undefined,
    after: SwipeFeedback['ratings'][string] | undefined, wasWished: boolean, isWished: boolean) => {
    const current = latestFeedback();
    const rating = current?.ratings[key];
    const currentWishes = wishState.current;
    if (rating?.timestamp !== after?.timestamp || rating?.action !== after?.action
      || rating?.addedWish !== after?.addedWish || currentWishes.includes(key) !== isWished) return false;
    if (wasWished !== isWished) persistWishes(toggleValue(currentWishes, key));
    if (current && before !== after) {
      const ratings = { ...current.ratings };
      if (before) ratings[key] = before;
      else delete ratings[key];
      persistFeedback({ ...current, ratings });
    }
    return true;
  }, [latestFeedback, persistFeedback, persistWishes]);

  const rateSwipe = useCallback((key: string, action: RatedAction, dwellMs: number) => {
    const current = latestFeedback();
    if (!current) return;
    const before = wishState.current;
    const result = toggleSwipeRating(current, key, action, dwellMs, before);
    persistFeedback(result.feedback);
    if (result.wishes !== before) persistWishes(result.wishes);
    const undo = () => undoChange(key, current.ratings[key], result.feedback.ratings[key],
      before.includes(key), result.wishes.includes(key));
    if (result.rating !== 'dislike' && before.includes(key) && !result.wishes.includes(key)) {
      announce('已移出想做', () => { if (undo()) announce('已恢复想做'); }, 4000);
    }
    return result.rating;
  }, [announce, latestFeedback, persistFeedback, persistWishes, undoChange]);

  const toggleWish = useCallback((nail: Nail, image: NailImage) => {
    const key = wishKey(nail, image);
    const current = latestFeedback();
    const nextFeedback = current && releaseSwipeWish(current, key);
    if (nextFeedback && nextFeedback !== current) persistFeedback(nextFeedback);
    const next = toggleValue(wishState.current, key);
    const added = next.includes(key);
    if (persistWishes(next)) {
      if (added) announce('这张图已加入想做');
      else announce('已移出想做', () => {
        if (undoChange(key, current?.ratings[key], nextFeedback?.ratings[key], true, false)) announce('已恢复想做');
      }, 4000);
    }
  }, [announce, latestFeedback, persistFeedback, persistWishes, undoChange]);

  const saveSceneWish = useCallback((nail: Nail, image: NailImage) => {
    const key = wishKey(nail, image);
    if (!wishState.current.includes(key)) persistWishes([...wishState.current, key]);
  }, [persistWishes]);

  const rememberList = useCallback(() => {
    const list = gallery.current?.snapshot();
    if (list) history.replaceState(browseState({ ...entry(), list }), '');
  }, []);

  const switchView = useCallback((base: 'feed' | 'gallery', options: { wish?: boolean; start?: FeedStart; filters?: Filters } = {}) => {
    if (pendingSwitch.current) return;
    loadCatalog.current?.();
    const currentRoute = readLocation();
    if (currentRoute.baseView === 'gallery') {
      if (!currentRoute.nailId) rememberList();
      rememberedGalleries.current[currentRoute.filters.wish ? 'wishes' : 'library'] = {
        filters: currentRoute.filters, list: entry().list, visit: currentRoute.galleryVisit,
      };
    }
    const wish = base === 'gallery' && options.wish === true;
    const restored = base === 'gallery' ? rememberedGalleries.current[wish ? 'wishes' : 'library'] : undefined;
    const filters = options.filters ?? restored?.filters ?? { ...emptyFilters(), wish };
    const applySwitch = (animate: boolean) => {
      updateUrl(params => {
        params.set('mode', base);
        params.delete('nail');
        params.delete('photo');
        writeFilters(params, filters);
      }, false, browseState({ list: options.filters ? undefined : restored?.list, feedStart: options.start,
        galleryVisit: options.filters ? Date.now() : restored?.visit }));
      setStageDir(base === 'feed' ? 'to-feed' : wish ? 'to-wishes' : 'to-gallery');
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
  const goHome = useCallback(() => {
    if (readLocation().baseView !== 'feed') switchView('feed');
  }, [switchView]);
  const switchGalleryScope = useCallback((wish: boolean) => switchView('gallery', { wish }), [switchView]);
  const browseTag = useCallback(({ label, dimension }: DetailTag) => {
    const filters = emptyFilters();
    if (dimension === 'colors') filters.colors = [label];
    else if (dimension) filters.taxonomy[dimension] = [label];
    else filters.q = label;
    switchView('gallery', { filters });
    announce(`正在查看「${label}」款式`);
  }, [announce, switchView]);
  const shuffleGallery = useCallback((first: string, wish: boolean) => {
    const order = newGalleryOrder(first);
    setGalleryOrders(current => ({ ...current, [wish ? 'wishes' : 'library']: order }));
  }, []);

  const changeFilters = useCallback((filters: Filters) => {
    setGalleryOrders(current => {
      const key = filters.wish ? 'wishes' : 'library';
      return current[key].shuffled ? { ...current, [key]: { ...current[key], shuffled: false } } : current;
    });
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
    }, false, browseState({ ...entry(), detailParent: true, detailPanel: undefined }));
    setRoute(current => ({ ...current, nailId: nail.id, photoId }));
  }, [rememberList]);

  const replaceDetail = useCallback((nail: Nail, image: NailImage) => {
    const photoId = imageId(image);
    updateUrl(params => {
      params.set('nail', nail.id);
      params.set('photo', photoId);
    }, true, browseState({ ...entry(), detailPanel: undefined }));
    setRoute(current => ({ ...current, nailId: nail.id, photoId, detailPanel: undefined }));
  }, []);

  function openLayer(patch: Partial<BrowseEntry>) {
    if (returning.current) return;
    history.pushState(browseState({ ...entry(), ...patch }), '', location.href);
    setRoute(readLocation());
  }

  function closeLayer() {
    if (returning.current) return;
    returning.current = true;
    history.back();
  }

  function changeDetailPanel(panel?: DetailPanel, image?: NailImage) {
    if (returning.current) return;
    if (panel) openLayer({ detailPanel: panel });
    else {
      if (image && detailNail) selectedAfterPanel.current = { nailId: detailNail.id, photoId: imageId(image) };
      closeLayer();
    }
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

  async function updateRecord(record: JournalRecord, write = saveJournalRecord) {
    await write(record);
    setJournal(await readJournal());
    setStored(JOURNAL_CHANGE, Date.now());
  }

  async function stampWish(nail: Nail, image: NailImage) {
    const key = wishKey(nail, image);
    if (stamping.current.has(key) || !wishState.current.includes(key)) return false;
    stamping.current.add(key);
    const record = newJournalRecord(key, nail.title);
    let recordWritten = false;
    try {
      await saveJournalRecord(record);
      recordWritten = true;
      const nextWishes = wishState.current.filter(wish => wish !== key);
      if (!setStored(WISH_KEY, nextWishes)) {
        await deleteJournalRecord(record.id).catch(() => {});
        announce('浏览器暂时无法保存想做记录');
        return false;
      }
      setWishes(wishState.current = nextWishes);
      const current = latestFeedback();
      const next = current && releaseSwipeWish(current, key);
      if (next && next !== current) persistFeedback(next);
      setJournal(await readJournal().catch(() => [record]));
      setStored(JOURNAL_CHANGE, Date.now());
      announce('已盖章，收进已做过手账');
      return true;
    } catch {
      if (recordWritten) await deleteJournalRecord(record.id).catch(() => {});
      announce('盖章失败，请重试');
      return false;
    } finally {
      stamping.current.delete(key);
    }
  }

  async function saveRecord(record: JournalRecord) {
    await updateRecord(record, editJournalRecord);
    announce('已更新手账记录');
    closeLayer();
  }

  async function deleteRecord(id: string) {
    await deleteJournalRecord(id);
    setJournal(records => records?.filter(record => record.id !== id));
    setStored(JOURNAL_CHANGE, Date.now());
    announce('已删除手账记录');
  }

  async function makeBackup() {
    const { exportJournal } = await import('./journalTransfer');
    let saved = latestFeedback();
    if (!saved && data) {
      const { items } = data.library;
      saved = initializeSwipe(items, vision, wishState.current, buildClusterCandidates(items, vision)).feedback;
    }
    return exportJournal({ wishes: wishState.current, legacyWishes: storedWishes(LEGACY_WISH_KEY),
      priority: getStored(WISH_PRIORITY_KEY, null), feedback: saved ?? emptySwipeFeedback(), records: await readJournal() });
  }

  async function restoreBackup(transfer: JournalTransfer) {
    const rollback = storeBackupSettings(transfer);
    try {
      await replaceJournal(transfer.records);
    } catch (error) {
      rollback();
      throw error;
    }
    setJournal(await readJournal());
    setStored(JOURNAL_CHANGE, Date.now());
    feed.current = {};
    setFeedback(feedbackState.current = transfer.feedback);
    feedbackPersisted.current = true;
    setWishes(wishState.current = data ? migrateWishes(data.library.items) : transfer.wishes);
    window.dispatchEvent(new Event(WISH_PRIORITY_EVENT));
    announce('已恢复想做、审美偏好和手账');
    closeLayer();
  }

  const visibleWishes = useMemo(() => data ? wishes.filter(key => photoIndex.has(key)) : wishes, [data, photoIndex, wishes]);
  const wished = useMemo(() => new Set(visibleWishes), [visibleWishes]);
  useEffect(() => {
    if (!data || !journal) return;
    const offlinePhotos = new Set([...wished, ...journal.map(record => record.key)]);
    const sync = () => syncOfflineWishes(data.library.items, offlinePhotos, data.revision);
    sync();
    window.addEventListener('online', sync);
    return () => window.removeEventListener('online', sync);
  }, [data, journal, wished]);
  const playing = route.baseView === 'feed';
  const toast = <div className="toast-region gallery-toast" data-in-browse={!route.nailId && !journalOpen || undefined} role="status">{notice && <div className="toast" data-leaving={toastLeaving || undefined}>
    {notice.message}{notice.undo && <button type="button" className="toast-action" disabled={toastLeaving} onClick={() => {
      if (toastLeaving) return;
      const prev = notice;
      prev.undo?.();
      if (noticeRef.current === prev) dismissNotice();
    }}>撤回</button>}
  </div>}</div>;

  return <>
    <div key={playing ? 'feed' : `${route.filters.wish ? 'wishes' : 'gallery'}-${route.galleryVisit ?? ''}`}
      className={stageEntering ? 'stage-entering' : undefined}
      data-stage-dir={stageEntering ? stageDir : undefined}>
      {!playing
        ? <Gallery data={data} vision={vision} error={error} onRetry={retry} filters={route.filters} wishes={wished}
            noteSearch={noteSearch} onHome={goHome} obscured={Boolean(detailNail && detailImage) || journalOpen}
            onRecordWish={stampWish}
            decisionPanel={route.wishDecision} onDecisionPanel={panel => panel ? openLayer({ wishDecision: panel }) : closeLayer()}
            wishTools={<>
              <button type="button" className="button" data-journal-archive="true" onClick={() => openLayer({ journal: { view: 'archive' } })}>
                已做过手账{journal?.length ? ` · ${journal.length}` : ''}</button>
              <button type="button" className="button" onClick={() => openLayer({ journal: { view: 'transfer' } })}>手账迁移</button>
            </>}
            galleryOrder={galleryOrders[route.filters.wish ? 'wishes' : 'library']} list={route.list}
            onOpen={openDetail} onWish={toggleWish} galleryRef={gallery}
            onFilters={changeFilters} onScopeChange={switchGalleryScope} onShuffle={shuffleGallery} />
        : <Feed items={data?.library.items ?? entryBatch?.items} vision={data ? vision : entryBatch?.vision}
            catalogReady={Boolean(data)} entryCard={entryBatch?.firstKey} entryAhead={entryBatch?.ahead}
            entryRevision={data?.library.updatedAt === swipeEntry?.updatedAt ? swipeEntry?.revision : undefined}
            onFirstPhoto={onFirstPhoto} wishes={visibleWishes} feedback={feedback}
            onFeedback={persistFeedback} onRate={rateSwipe} onSavePhoto={saveSceneWish}
            session={feed.current} start={route.feedStart} error={error} onRetry={retry} shuffleRef={feedShuffle}
            onNotice={announce} onTag={browseTag} onHome={goHome} onOpen={openDetail} onWishGallery={openWishGallery} />}
    </div>

    {detailNail && detailImage && <Detail nail={detailNail} startImage={detailImage} vision={data ? vision : entryBatch?.vision}
      libraryItems={data?.library.items}
      loadingAlbum={!data} onRetryAlbum={!data && error ? retry : undefined}
      loadingNote={Boolean(detailPath && !detailNotes && noteError !== detailPath)}
      panel={route.detailPanel} onPanelChange={changeDetailPanel}
      onRetryNote={detailPath && noteError === detailPath ? () => { setNoteError(''); setNoteAttempt(attempt => attempt + 1); } : undefined}
      notice={toast}
      isWished={image => wished.has(wishKey(detailNail, image))}
      isPhotoWished={(nail, image) => wished.has(wishKey(nail, image))}
      onImageChange={image => updateUrl(params => {
        if (params.get('nail') === detailNail.id) params.set('photo', imageId(image));
      }, true)}
      onTag={browseTag} onClose={closeDetail} onWish={image => toggleWish(detailNail, image)}
      onWishPhoto={toggleWish} onSelectSimilar={replaceDetail}
      onPlay={image => {
        updateUrl(params => params.set('photo', imageId(image)), true);
        switchView('feed', { start: { nailId: detailNail.id, imageId: imageId(image), token: Date.now(), similar: true } });
      }} />}
    {route.journal && journalOpen && <ToolBoundary onClose={closeLayer}>
      <Suspense fallback={<ToolLoading onClose={closeLayer} />}>
        <Journal panel={route.journal} records={journal ?? []} photos={photoIndex}
          notice={toast} onOpen={openDetail} onClose={closeLayer} onSave={saveRecord} onDelete={deleteRecord}
          onExport={makeBackup} onImport={restoreBackup}
          onEdit={record => openLayer({ journal: { view: 'record', id: record.id } })} />
      </Suspense>
    </ToolBoundary>}
    <div className={`mode-dock-scrim${playing ? ' is-feed' : ''}`} aria-hidden="true" />
    <ModeDock playing={playing} wishActive={route.filters.wish} onChange={nextPlaying => switchView(nextPlaying ? 'feed' : 'gallery', { wish: false })}
      onShuffle={() => {
        const changed = playing ? feedShuffle.current?.() : gallery.current?.shuffle();
        if (!changed) announce('当前只有这一款，暂时没法换顺序');
        else if (!playing) announce('已为你重新洗牌');
        return Boolean(changed);
      }} />
    {!(detailNail && detailImage) && !journalOpen && toast}
  </>;
}
