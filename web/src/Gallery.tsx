import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { ChevronDown, Heart, Images, PanelsTopLeft, Play, Search, SlidersHorizontal, X } from 'lucide-react';
import {
  dimensions, emptyFilters, filtersFromUrl, getStored, imageId, matchesNail, readData,
  setStored, toggleValue, updateUrl, wishedByStudio, wishKey, wordCount, writeFilters,
  type Catalog, type Dimension, type Filters, type Library, type Nail, type NailImage,
} from './data';
import { Brand, EmptyArt, ModeDock, Palette, Photo, SourceLink, TagOptions, WishButton } from './ui';
import { Detail } from './Detail';
import { Feed } from './Feed';

const WISH_KEY = 'yike-photo-wishes-v2';
const LEGACY_WISH_KEY = 'yike-wishes-v1';
const FIRST_CARD_KEY = 'yike-gallery-first-card';
const FIRST_NOTE_KEY = 'yike-feed-first-note';
const PAGE_SIZE = 30;

type GalleryView = 'gallery' | 'detail' | 'feed';

interface GalleryEntry {
  parent?: 'gallery' | 'detail';
  gallerySteps?: number;
  list?: { scroll: number; limit: number; expanded: boolean };
}

function galleryEntry(): GalleryEntry {
  return history.state?.yikeGallery ?? {};
}

function galleryState(entry: GalleryEntry) {
  return { ...history.state, yikeGallery: entry };
}

function newGalleryOrder() {
  const order = { seed: Math.floor(Math.random() * 0x1_0000_0000), previousCard: '', previousNote: '' };
  try {
    order.previousCard = sessionStorage.getItem(FIRST_CARD_KEY) ?? '';
    order.previousNote = sessionStorage.getItem(FIRST_NOTE_KEY) ?? '';
  } catch {
    // The seeded order also works when session storage is unavailable.
  }
  return order;
}

function shuffleRank(key: string, seed: number, previousFirst: string) {
  if (key === previousFirst) return Number.MAX_SAFE_INTEGER;
  let hash = seed;
  for (let index = 0; index < key.length; index++) {
    hash = Math.imul(hash ^ key.charCodeAt(index), 0x01000193);
  }
  return Math.imul(hash ^ (hash >>> 16), 0x85ebca6b) >>> 0;
}

function migrateWishes(items: Nail[]) {
  const previous = getStored<string[]>(LEGACY_WISH_KEY, []);
  const wishes = getStored<string[]>(WISH_KEY, []);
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

function NailCard({ nail, image, wished, onWish, onOpen, eager, showSource }: {
  nail: Nail; image: NailImage; wished: boolean; onWish: () => void; onOpen: () => void; eager: boolean; showSource: boolean;
}) {
  const content = useRef<HTMLDivElement>(null);
  const [height, setHeight] = useState(0);
  useLayoutEffect(() => {
    const element = content.current;
    if (!element) return;
    const measure = () => setHeight(Math.ceil(element.getBoundingClientRect().height));
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  const tags = [nail.taxonomy.styles[0], nail.taxonomy.shapes[0] || nail.taxonomy.moods[0]]
    .filter(Boolean);
  const position = nail.images.indexOf(image) + 1;
  return <article className="masonry-item" style={{ '--card-height': height } as CSSProperties}>
    <div className="nail-card" ref={content}>
      <div className="card-visual">
        <Photo key={image.src} image={image} alt={nail.title} eager={eager} />
        {nail.sourceType === 'video_cover' ? <span className="image-count"><Play size={12} /> 视频封面</span>
          : nail.images.length > 1 && <span className="image-count mono"><Images size={13} /> {position}/{nail.images.length}</span>}
        <WishButton wished={wished} locked={wishedByStudio(nail, image)} className="card-heart" onClick={onWish} />
        {showSource && <SourceLink href={nail.sourceUrl} className="card-source" iconOnly />}
      </div>
      <div className="card-caption">
        <h2><button type="button" className="card-open" aria-label={showSource ? `${nail.title}，第 ${position} 张` : undefined}
          onClick={onOpen}>{nail.title}</button></h2>
        <div className="card-meta">
          <div className="card-tags">{tags.map(tag => <span key={tag}>{tag}</span>)}</div>
          <Palette colors={nail.palette} />
        </div>
      </div>
    </div>
  </article>;
}

function Skeleton() {
  return <div className="loading-gallery" role="status" aria-label="正在载入美甲">
    {Array.from({ length: 5 }, (_, index) => <div className="skeleton-card" key={index} />)}
  </div>;
}

function readLocation() {
  const params = new URLSearchParams(location.search);
  const startId = params.get('nail') ?? '';
  const mode = params.get('mode');
  const view: GalleryView = mode === 'feed' ? 'feed' : mode === 'detail' && startId ? 'detail' : 'gallery';
  return { filters: filtersFromUrl(params), view, startId, startImage: params.get('photo') ?? '' };
}

export function Gallery() {
  const [locationState, setLocationState] = useState(readLocation);
  const { filters, view, startId, startImage } = locationState;
  const playing = view === 'feed';
  const [galleryOrder] = useState(newGalleryOrder);
  const [data, setData] = useState<{ library: Library; catalog: Catalog }>();
  const [error, setError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [expanded, setExpanded] = useState(false);
  const [wishes, setWishes] = useState(() => getStored<string[]>(WISH_KEY, []));
  const [notice, setNotice] = useState('');
  const [limit, setLimit] = useState(PAGE_SIZE);
  const sentinel = useRef<HTMLDivElement>(null);
  const filterToggle = useRef<HTMLButtonElement>(null);
  const returning = useRef(false);
  const restoreScroll = useRef<number | undefined>(undefined);
  const focusFilters = useRef(false);

  function syncLocation() {
    returning.current = false;
    const next = readLocation();
    setLocationState(next);
    if (next.view !== 'gallery') return;
    const list = galleryEntry().list;
    setLimit(list?.limit ?? PAGE_SIZE);
    setExpanded(focusFilters.current || Boolean(list?.expanded));
    restoreScroll.current = list?.scroll;
  }

  useEffect(() => {
    const syncStorage = (event: StorageEvent) => {
      if (event.key === WISH_KEY) setWishes(getStored<string[]>(WISH_KEY, []));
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
    if (locationState.view !== 'gallery' || !data || (restoreScroll.current === undefined && !focusFilters.current)) return;
    const frame = window.requestAnimationFrame(() => {
      if (restoreScroll.current !== undefined) {
        window.scrollTo({ top: restoreScroll.current, behavior: 'instant' });
        restoreScroll.current = undefined;
      }
      if (focusFilters.current) {
        focusFilters.current = false;
        filterToggle.current?.focus();
      }
    });
    return () => window.cancelAnimationFrame(frame);
  }, [locationState, data, limit]);

  useEffect(() => {
    const request = new AbortController();
    const { signal } = request;
    let catalog: Catalog | undefined;
    let loading = false;
    async function refresh() {
      if (loading || signal.aborted) return;
      loading = true;
      try {
        const [library, nextCatalog] = await Promise.all([
          readData<Library>('nails', signal), catalog ?? readData<Catalog>('taxonomy', signal),
        ]);
        if (signal.aborted) return;
        if (!catalog) setWishes(migrateWishes(library.items));
        catalog = nextCatalog;
        setData(current => current?.library.updatedAt === library.updatedAt ? current : { library, catalog: nextCatalog });
        setError(false);
      } catch {
        if (!signal.aborted && !catalog) setError(true);
      } finally {
        loading = false;
      }
    }
    void refresh();
    const timer = __STUDIO__ ? window.setInterval(() => {
      if (!document.hidden) void refresh();
    }, 5000) : undefined;
    return () => {
      request.abort();
      window.clearInterval(timer);
    };
  }, [attempt]);

  const items = data?.library.items;
  const detailNail = view === 'detail' ? items?.find(nail => nail.id === startId) : undefined;
  const detailImage = detailNail?.images.find(image => imageId(image) === startImage) ?? detailNail?.images[0];
  const savedWishes = useMemo(() => new Set(wishes), [wishes]);
  const wished = (nail: Nail, image: NailImage) => wishedByStudio(nail, image) || savedWishes.has(wishKey(nail, image));
  const results = useMemo(() => (items ?? []).filter(nail => matchesNail(nail, filters))
    .map(nail => ({ nail, images: filters.wish
      ? nail.images.filter(image => wishedByStudio(nail, image) || savedWishes.has(wishKey(nail, image)))
      : nail.images }))
    .filter(entry => entry.images.length), [items, filters, savedWishes]);
  const cards = useMemo(() => results.flatMap(({ nail, images }) =>
    (filters.wish ? images : images.slice(0, 1)).map(image => {
      const key = wishKey(nail, image);
      const rank = shuffleRank(key, galleryOrder.seed, galleryOrder.previousCard);
      return { nail, image, key, rank };
    })).sort((first, second) => first.rank - second.rank), [results, filters.wish, galleryOrder]);
  const feedEntries = useMemo(() => results.map(entry => {
    const id = entry.nail.id;
    const rank = id === startId ? -1 : shuffleRank(id, galleryOrder.seed, galleryOrder.previousNote);
    return { entry, rank };
  }).sort((first, second) => first.rank - second.rank).map(({ entry }) => entry), [results, galleryOrder, startId]);

  const firstCard = cards[0]?.key;
  const firstNote = feedEntries[0]?.nail.id;
  useEffect(() => {
    if (playing && startId) return;
    const first = playing ? firstNote : firstCard;
    if (!first) return;
    try {
      sessionStorage.setItem(playing ? FIRST_NOTE_KEY : FIRST_CARD_KEY, first);
    } catch {
      // Browsing does not depend on saving the previous first item.
    }
  }, [firstCard, firstNote, playing, startId]);

  useEffect(() => {
    const tail = sentinel.current;
    if (!tail || !('IntersectionObserver' in window)) return;
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) setLimit(count => count + PAGE_SIZE);
    }, { rootMargin: '160px' });
    observer.observe(tail);
    return () => observer.disconnect();
  }, [limit, cards.length]);

  useEffect(() => {
    if (!notice) return;
    const timeout = window.setTimeout(() => setNotice(''), 2400);
    return () => window.clearTimeout(timeout);
  }, [notice]);

  function apply(next: Filters) {
    updateUrl(params => writeFilters(params, next), true);
    setLocationState(readLocation());
    setLimit(PAGE_SIZE);
  }

  function openView(next: 'detail' | 'feed', id = '', photo = '', includeUnwished = false) {
    if (returning.current || view === 'feed' || view === next) return;
    if (view === 'gallery') {
      history.replaceState(galleryState({ list: { scroll: window.scrollY, limit, expanded } }), '');
    }
    const previousSteps = galleryEntry().gallerySteps;
    const gallerySteps = view === 'gallery' ? 1 : previousSteps ? previousSteps + 1 : undefined;
    updateUrl(params => {
      params.set('mode', next);
      if (id) params.set('nail', id);
      else params.delete('nail');
      if (photo) params.set('photo', photo);
      else params.delete('photo');
      if (includeUnwished) params.delete('wish');
    }, false, galleryState({ parent: view, gallerySteps }));
    setLocationState(readLocation());
  }

  function rememberDetailPhoto(image: NailImage) {
    if (readLocation().view === 'detail') updateUrl(params => params.set('photo', imageId(image)), true);
  }

  function returnToGallery(showFilters = false) {
    if (returning.current) return;
    focusFilters.current = showFilters;
    const steps = galleryEntry().gallerySteps;
    if (steps) {
      returning.current = true;
      history.go(-steps);
      return;
    }
    updateUrl(params => {
      params.delete('mode');
      params.delete('nail');
      params.delete('photo');
    }, true, galleryState({}));
    syncLocation();
  }

  function returnToParent() {
    if (returning.current) return;
    if (galleryEntry().parent) {
      returning.current = true;
      history.back();
    } else returnToGallery();
  }

  useEffect(() => {
    if (view === 'detail' && data && !detailImage) returnToGallery();
  }, [view, data, detailImage]);

  function changeTag(key: Dimension, tag: string) {
    const values = filters.taxonomy[key];
    const next = toggleValue(values, tag);
    apply({ ...filters, taxonomy: { ...filters.taxonomy, [key]: next } });
  }

  function toggleWish(nail: Nail, image: NailImage) {
    if (wishedByStudio(nail, image)) {
      setNotice('馆主已将这张图加入想做');
      return;
    }
    const key = wishKey(nail, image);
    const next = toggleValue(wishes, key);
    const saved = setStored(WISH_KEY, next);
    setWishes(next);
    setNotice(saved ? (next.includes(key) ? '这张图已加入想做' : '已取消这张图的想做') : '浏览器暂时无法保存想做记录');
  }

  const selected = dimensions.flatMap(key => filters.taxonomy[key].map(tag => ({ key, tag })));
  const filterCount = selected.length;
  const hasFilters = selected.length > 0 || Boolean(filters.q || filters.wish);
  const unit = filters.wish ? '张图片' : '款美甲';

  return <>
    <a className="skip-link" href="#gallery-content">跳到美甲列表</a>
    <header className="site-header">
      <div className="header-inner">
        <div className="brand-group"><Brand />
          {data && <span className="header-count mono">{wordCount(data.library.items.length)} 款收录</span>}
        </div>
        <div className="header-actions">
          <label className="search-box"><Search size={17} /><input value={filters.q} type="search"
            placeholder="搜索美甲" aria-label="搜索款式、笔记或标签"
            onChange={event => apply({ ...filters, q: event.target.value })} /></label>
          <button type="button" className="button wish-filter" aria-label="想做" aria-pressed={filters.wish}
            onClick={() => apply({ ...filters, wish: !filters.wish })}>
            <Heart size={17} fill={filters.wish ? 'currentColor' : 'none'} /> <span>想做</span>
          </button>
          {__STUDIO__ && <a className="icon-button studio-entry" href="?studio=collect" aria-label="进入管理台"
            title="进入管理台"><PanelsTopLeft size={19} /></a>}
        </div>
      </div>
    </header>

    <main id="gallery-content" className="gallery-shell">
      <div className="gallery-heading">
        <h1>美甲灵感库</h1>
        {data?.library.items.length ? <span className="gallery-count"><span className="mono">{wordCount(cards.length)}</span> {unit}</span> : null}
      </div>

      {data && <>
        <section className="filters" aria-label="筛选美甲">
          <div className="filter-main">
            <button type="button" className="button more-filters" ref={filterToggle} aria-expanded={expanded}
              aria-controls="more-filters" aria-label={filterCount ? `筛选，已选 ${filterCount} 项` : '筛选'}
              onClick={() => setExpanded(!expanded)}>
              <SlidersHorizontal size={16} /> <span>筛选{filterCount ? ` · ${filterCount}` : ''}</span>
              <ChevronDown className={expanded ? 'chevron-expanded' : ''} size={14} />
            </button>
          </div>
          <div id="more-filters" hidden={!expanded} className="more-filter-panel">
            <TagOptions catalog={data.catalog} values={filters.taxonomy} onChange={taxonomy => apply({ ...filters, taxonomy })} />
          </div>
          {hasFilters && <div className="selected-filters">
            {selected.map(({ key, tag }) => <button type="button" key={`${key}-${tag}`} className="pill active-pill"
              aria-label={`移除 ${tag}`} onClick={() => changeTag(key, tag)}>{tag}<X size={14} /></button>)}
            {filters.wish && <button type="button" className="pill active-pill" aria-label="移除想做筛选"
              onClick={() => apply({ ...filters, wish: false })}>想做<X size={14} /></button>}
            {filters.q && <button type="button" className="pill active-pill query-pill" aria-label="清空搜索"
              onClick={() => apply({ ...filters, q: '' })}><span>{filters.q}</span><X size={14} /></button>}
            <button type="button" className="text-button" onClick={() => apply(emptyFilters())}>清空</button>
            <span className="selected-count mono" role="status">{wordCount(cards.length)} {unit}</span>
          </div>}
        </section>

        {cards.length > 0 ? <>
          <div className="masonry" aria-label="美甲款式">
            {cards.slice(0, limit).map(({ nail, image, key }, index) => <NailCard key={key}
              nail={nail} image={image} wished={wished(nail, image)} showSource={filters.wish}
              onWish={() => toggleWish(nail, image)} onOpen={() => openView('detail', nail.id, imageId(image))} eager={index < 5} />)}
          </div>
          {limit < cards.length && <div ref={sentinel} className="load-more">
            <button type="button" className="button" onClick={() => setLimit(limit + PAGE_SIZE)}>加载更多</button>
          </div>}
        </> : <div className="empty">
          <EmptyArt />
          <h2>{items?.length ? (filters.wish ? '当前筛选下没有想做的图片' : '当前筛选下没有美甲') : '还没有收录美甲'}</h2>
          {items?.length ? <button type="button" className="button" onClick={() => apply(emptyFilters())}>清空筛选</button> : null}
        </div>}
      </>}

      {!data && (error ? <div className="empty">
        <EmptyArt /><h2>加载失败</h2><button type="button" className="button"
          onClick={() => { setError(false); setAttempt(attempt + 1); }}>重试</button>
      </div> : <Skeleton />)}
    </main>

    <ModeDock playing={false} onChange={() => openView('feed')} />
    {detailNail && detailImage && <Detail key={detailNail.id} nail={detailNail} startImage={detailImage}
      isWished={image => wished(detailNail, image)} onImageChange={rememberDetailPhoto}
      onClose={returnToParent} onWish={image => toggleWish(detailNail, image)}
      onPlay={image => {
        rememberDetailPhoto(image);
        openView('feed', detailNail.id, imageId(image), filters.wish && !wished(detailNail, image));
      }} />}
    {playing && data && <Feed key={`${startId}:${startImage}`} entries={feedEntries} startId={startId} startImage={startImage} wishes={savedWishes}
      notice={notice} onWish={toggleWish} onClose={returnToParent} onGallery={() => returnToGallery()} onFilter={() => returnToGallery(true)} />}
    {!playing && <div className="toast-region gallery-toast" role="status">{notice && <div className="toast">{notice}</div>}</div>}
  </>;
}
