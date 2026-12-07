import { memo, useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type Ref } from 'react';
import { Images, PanelsTopLeft, Play, Search, SlidersHorizontal, X } from 'lucide-react';
import {
  dimensions, emptyFilters, emptyTaxonomy, imageId, matchesNail, toggleValue, wishedByStudio, wishKey, wordCount,
  type Catalog, type Dimension, type Filters, type Library, type Nail, type NailImage, type Taxonomy,
} from './data';
import type { VisionIndex } from './recommend';
import { Brand, CloseButton, Dialog, EmptyArt, HeaderWish, Palette, Photo, SourceLink, TagOptions, WishButton } from './ui';

const FIRST_CARD_KEY = 'yike-gallery-first-card';
const PAGE_SIZE = 30;

export interface GalleryListState {
  scroll: number;
  limit: number;
}

export interface GalleryHandle {
  snapshot: () => GalleryListState;
  shuffle: () => boolean;
}

export function newGalleryOrder(previousCard?: string) {
  const order = { seed: Math.floor(Math.random() * 0x1_0000_0000), previousCard: previousCard ?? '' };
  if (previousCard !== undefined) return order;
  try {
    order.previousCard = sessionStorage.getItem(FIRST_CARD_KEY) ?? '';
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

function photoSearchTerms(nail: Nail, image: NailImage, vision?: VisionIndex) {
  const photo = vision?.items[imageId(image)];
  const terms = nail.siteTags ?? [];
  if (!vision || !photo) return terms;
  const { vocab } = vision;
  return [...terms, photo.cap, vocab.colors[photo.pc], photo.sc > 0 ? vocab.colors[photo.sc] : '', vocab.shape[photo.ns],
    ...photo.lf.map(tag => vocab.luster[tag]), ...photo.cr.map(tag => vocab.craft[tag]), ...photo.vb.map(tag => vocab.vibe[tag])];
}

function previewPalette(nail: Nail, image: NailImage, vision?: VisionIndex) {
  const record = vision?.items[imageId(image)];
  const labels = [...dimensions.flatMap(key => nail.taxonomy[key]), ...nail.customTags, ...(nail.siteTags ?? [])];
  if (record && vision) {
    labels.push(vision.vocab.colors[record.pc], vision.vocab.colors[record.sc], ...record.vb.map(tag => vision.vocab.vibe[tag]));
  }
  if (labels.some(label => /暗黑|酷黑/.test(label))) return nail.palette;

  const colors: string[] = [];
  const dark: string[] = [];
  for (const color of nail.palette) {
    const rgb = [1, 3, 5].map(offset => Number.parseInt(color.slice(offset, offset + 2), 16));
    (Math.max(...rgb) < 35 ? dark : colors).push(color);
  }
  return colors.length === 2 && dark.length ? [...colors, dark[0]] : colors;
}

function NailCard({ nail, image, vision, wished, onWish, onOpen, eager, showSource }: {
  nail: Nail; image: NailImage; wished: boolean; onWish: () => void; onOpen: () => void; eager: boolean; showSource: boolean;
  vision?: VisionIndex;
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
  const palette = previewPalette(nail, image, vision);
  return <article className="masonry-item" data-photo={imageId(image)} style={{ '--card-height': height } as CSSProperties}>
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
          {palette.length > 0 && <Palette colors={palette} />}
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

function FilterSheet({ catalog, initial, onApply, onClose }: {
  catalog: Catalog; initial: Taxonomy; onApply: (values: Taxonomy) => void; onClose: () => void;
}) {
  const [draft, setDraft] = useState(initial);
  const [group, setGroup] = useState<Dimension>(() => dimensions.find(key => initial[key].length > 0) ?? dimensions[0]);
  const hasDraft = dimensions.some(key => draft[key].length > 0);
  return <Dialog title="筛选美甲" className="filter-dialog" onClose={onClose} onEdgeBack={onClose}>
    <header className="filter-sheet-header"><h2>筛选</h2><CloseButton onClose={onClose} /></header>
    <div className="filter-groups" role="group" aria-label="筛选类别">
      {dimensions.map(key => <button type="button" key={key} aria-pressed={group === key}
        onClick={() => setGroup(key)}>
        <span>{catalog[key].label}</span>
        {draft[key].length > 0 && <small aria-label={`已选 ${draft[key].length} 项`}>{draft[key].length}</small>}
      </button>)}
    </div>
    <div className="filter-options" key={group}>
      <TagOptions catalog={catalog} values={draft} onChange={setDraft} keys={[group]} hideLegends />
    </div>
    <footer className="filter-sheet-footer">
      <button type="button" className="text-button" disabled={!hasDraft} onClick={() => setDraft(emptyTaxonomy())}>清空筛选</button>
      <button type="button" className="button primary" onClick={() => onApply(draft)}>查看结果</button>
    </footer>
  </Dialog>;
}

export const Gallery = memo(function Gallery({ data, vision, error, onRetry, filters, wishes, galleryOrder, list, onFilters, onOpen,
  onWish, galleryRef, onScopeChange, onShuffle }: {
  data?: { library: Library; catalog: Catalog }; vision?: VisionIndex; error: boolean; onRetry: () => void;
  filters: Filters; wishes: Set<string>; galleryOrder: ReturnType<typeof newGalleryOrder>; list?: GalleryListState;
  onFilters: (filters: Filters) => void; onOpen: (nail: Nail, image: NailImage) => void;
  onWish: (nail: Nail, image: NailImage) => void; galleryRef: Ref<GalleryHandle>;
  onScopeChange: (wish: boolean) => void; onShuffle: (first: string, wish: boolean) => void;
}) {
  const [filterOpen, setFilterOpen] = useState(false);
  const [limit, setLimit] = useState(list?.limit ?? PAGE_SIZE);
  const [scrolled, setScrolled] = useState(() => window.scrollY > 8);
  const sentinel = useRef<HTMLDivElement>(null);
  const restoreScroll = useRef(list?.scroll ?? 0);
  const restored = useRef(false);

  useEffect(() => {
    const update = () => setScrolled(window.scrollY > 8);
    update();
    window.addEventListener('scroll', update, { passive: true });
    return () => window.removeEventListener('scroll', update);
  }, []);

  useLayoutEffect(() => {
    if (!data || restored.current) return;
    const frame = window.requestAnimationFrame(() => {
      window.scrollTo({ top: restoreScroll.current, behavior: 'instant' });
      restored.current = true;
    });
    return () => window.cancelAnimationFrame(frame);
  }, [data]);

  const items = data?.library.items;
  const wished = (nail: Nail, image: NailImage) => wishedByStudio(nail, image) || wishes.has(wishKey(nail, image));
  const cards = useMemo(() => (items ?? []).flatMap(nail => {
    const images = filters.wish
      ? nail.images.filter(image => wishedByStudio(nail, image) || wishes.has(wishKey(nail, image)))
      : nail.images.slice(0, 1);
    const searchPhotos = filters.wish && filters.q.trim();
    return images.filter(image => matchesNail(nail, filters, searchPhotos ? photoSearchTerms(nail, image, vision) : undefined))
      .map(image => {
        const key = wishKey(nail, image);
        const rank = shuffleRank(key, galleryOrder.seed, galleryOrder.previousCard);
        return { nail, image, key, rank };
      });
  }).sort((first, second) => first.rank - second.rank), [items, filters, wishes, vision, galleryOrder]);
  const firstCard = cards[0]?.key;

  useImperativeHandle(galleryRef, () => ({
    snapshot: () => ({ scroll: window.scrollY, limit }),
    shuffle: () => {
      if (!firstCard || cards.length < 2) return false;
      setLimit(PAGE_SIZE);
      window.scrollTo({ top: 0, behavior: 'instant' });
      onShuffle(firstCard, filters.wish);
      return true;
    },
  }), [limit, firstCard, cards.length, filters.wish, onShuffle]);
  useEffect(() => {
    if (!firstCard) return;
    try {
      sessionStorage.setItem(FIRST_CARD_KEY, firstCard);
    } catch {
      // Browsing does not depend on saving the previous first item.
    }
  }, [firstCard]);

  useEffect(() => {
    const tail = sentinel.current;
    if (!tail || !('IntersectionObserver' in window)) return;
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) setLimit(count => count + PAGE_SIZE);
    }, { rootMargin: '160px' });
    observer.observe(tail);
    return () => observer.disconnect();
  }, [limit, cards.length]);

  function apply(next: Filters) {
    onFilters(next);
    setLimit(PAGE_SIZE);
    window.scrollTo({ top: 0, behavior: 'instant' });
  }

  function changeTag(key: Dimension, tag: string) {
    const values = filters.taxonomy[key];
    const next = toggleValue(values, tag);
    apply({ ...filters, taxonomy: { ...filters.taxonomy, [key]: next } });
  }

  const selected = dimensions.flatMap(key => filters.taxonomy[key].map(tag => ({ key, tag })));
  const filterCount = selected.length;
  const hasFilters = filterCount > 0 || Boolean(filters.q);
  const unit = filters.wish ? '张图片' : '款美甲';
  const clearFilters = () => apply({ ...emptyFilters(), wish: filters.wish });

  return <>
    <a className="skip-link" href="#gallery-content">跳到美甲列表</a>
    <header className="site-header" data-scrolled={scrolled || undefined}>
      <div className="header-inner">
        <div className="brand-group"><Brand />
          {data && !filters.wish && <span className="header-count mono">{wordCount(data.library.items.length)} 款收录</span>}
        </div>
        <div className="header-actions">
          <label className="search-box"><Search size={17} /><input value={filters.q} type="search"
            placeholder={filters.wish ? '搜索想做' : '搜索美甲'} aria-label={filters.wish ? '搜索想做的图片' : '搜索款式、笔记或标签'}
            onChange={event => apply({ ...filters, q: event.target.value })} /></label>
          <HeaderWish count={wishes.size} active={filters.wish} onClick={() => onScopeChange(!filters.wish)} />
          {__STUDIO__ && <a className="icon-button studio-entry" href="?studio=collect" aria-label="进入管理台"
            title="进入管理台"><PanelsTopLeft size={19} /></a>}
        </div>
      </div>
    </header>

    <main id="gallery-content" className="gallery-shell">
      <div className="gallery-heading">
        <h1>{filters.wish ? '想做' : '美甲灵感库'}</h1>
        {data && <span className="gallery-count" role="status"><span className="mono">{wordCount(cards.length)}</span> {unit}</span>}
      </div>

      {data && <>
        <section className="filters" aria-label="筛选美甲">
          <div className="filter-main">
            <button type="button" className="button more-filters" aria-expanded={filterOpen} aria-haspopup="dialog"
              aria-label={filterCount ? `筛选，已选 ${filterCount} 项` : '筛选'} onClick={() => setFilterOpen(true)}>
              <SlidersHorizontal size={16} /> <span>筛选{filterCount ? ` · ${filterCount}` : ''}</span>
            </button>
            {hasFilters && <div className="selected-filters">
              {selected.map(({ key, tag }) => <button type="button" key={`${key}-${tag}`} className="pill active-pill"
                aria-label={`移除 ${tag}`} onClick={() => changeTag(key, tag)}>{tag}<X size={14} /></button>)}
              {filters.q && <button type="button" className="pill active-pill query-pill" aria-label="清空搜索"
                onClick={() => apply({ ...filters, q: '' })}><span>{filters.q}</span><X size={14} /></button>}
              <button type="button" className="text-button" onClick={clearFilters}>清空</button>
            </div>}
          </div>
        </section>

        {cards.length > 0 ? <>
          <div className="masonry" aria-label="美甲款式">
            {cards.slice(0, limit).map(({ nail, image, key }, index) => <NailCard key={key}
              nail={nail} image={image} vision={vision} wished={wished(nail, image)} showSource={filters.wish}
              onWish={() => onWish(nail, image)} onOpen={() => onOpen(nail, image)} eager={index < 5} />)}
          </div>
          {limit < cards.length && <div ref={sentinel} className="load-more">
            <button type="button" className="button" onClick={() => setLimit(limit + PAGE_SIZE)}>加载更多</button>
          </div>}
        </> : <div className="empty">
          <EmptyArt />
          <h2>{filters.wish ? (hasFilters ? '没有匹配的想做图片' : '还没有想做的图片')
            : items?.length ? '当前筛选下没有美甲' : '还没有收录美甲'}</h2>
          {hasFilters && <button type="button" className="button" onClick={clearFilters}>清空筛选</button>}
        </div>}
        {filterOpen && <FilterSheet catalog={data.catalog} initial={filters.taxonomy} onClose={() => setFilterOpen(false)}
          onApply={taxonomy => { apply({ ...filters, taxonomy }); setFilterOpen(false); }} />}
      </>}

      {!data && (error ? <div className="empty">
        <EmptyArt /><h2>加载失败</h2><button type="button" className="button"
          onClick={onRetry}>重试</button>
      </div> : <Skeleton />)}
    </main>

  </>;
});
