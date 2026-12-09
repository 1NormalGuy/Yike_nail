import { memo, useCallback, useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState, type ReactNode, type Ref } from 'react';
import { flushSync } from 'react-dom';
import { ChevronUp, Crown, Images, Play, Search, SlidersHorizontal, Stamp, X } from 'lucide-react';
import {
  dimensions, emptyFilters, emptyTaxonomy, imageId, toggleValue, wishedByStudio,
  type Catalog, type Filters, type Library, type Nail, type NailImage,
} from './data';
import { buildGalleryIndex, extendGalleryCatalog, galleryMatches } from './gallerySearch';
import { colorSwatches, photoPalette, type PhotoVision } from './photoVision';
import type { VisionIndex } from './recommend';
import { BrowseHeader, CloseButton, Dialog, EmptyArt, Palette, Photo, SourceLink, Swatch, TagOptions, WishButton } from './ui';
import { useWishPriority, WishDecisions, type WishDecisionPanel } from './WishDecisions';
import './gallery.css';

const FIRST_CARD_KEY = 'yike-gallery-first-card';
const PAGE_SIZE = 30;

export interface GalleryListState {
  scroll: number;
  limit: number;
  searchOpen?: boolean;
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

function NailCard({ nail, image, visual, wished, priority, onWish, onOpen, onRecord, eager, showSource, observeCard }: {
  nail: Nail; image: NailImage; wished: boolean; onWish: () => void; onOpen: () => void; eager: boolean; showSource: boolean;
  priority?: boolean; onRecord?: () => void;
  visual?: PhotoVision; observeCard: (element: HTMLDivElement | null) => void | (() => void);
}) {
  const tags = [visual?.taxonomy.styles[0] || nail.taxonomy.styles[0],
    (visual?.usable && visual.shape) || nail.taxonomy.shapes[0] || nail.taxonomy.moods[0]].filter(Boolean);
  const position = nail.images.indexOf(image) + 1;
  const palette = photoPalette(nail, image, visual);
  return <article className="masonry-item" data-photo={imageId(image)} data-wish-priority={priority || undefined}>
    <div className="nail-card" ref={observeCard}>
      <div className="card-visual">
        <Photo key={image.src} image={image} alt={nail.title} eager={eager} />
        {nail.sourceType === 'video_cover' ? <span className="image-count"><Play size={12} /> 视频封面</span>
          : nail.images.length > 1 && <span className="image-count mono"><Images size={13} /> {position}/{nail.images.length}</span>}
        {wishedByStudio(nail, image) && <span className="image-count card-curator">馆主推荐</span>}
        <WishButton wished={wished} className="card-heart" onClick={onWish} />
        {showSource && <SourceLink href={nail.sourceUrl} className="card-source" iconOnly />}
      </div>
      <div className="card-caption">
        <h2><button type="button" className="card-open" aria-label={showSource ? `${nail.title}，第 ${position} 张` : undefined}
          onClick={onOpen}>{nail.title}</button></h2>
        <div className="card-meta">
          <div className="card-tags">{tags.map(tag => <span key={tag}>{tag}</span>)}</div>
          {palette.length > 0 && <Palette colors={palette} />}
        </div>
        {(priority || onRecord) && <div className="card-wish-actions">
          {priority && <span className="wish-first-choice"><Crown size={14} aria-hidden="true" />本次预约首选</span>}
          {onRecord && <button type="button" className="text-button record-wish"
            aria-label={`标记已做过 · ${nail.title}，第 ${position} 张`} onClick={onRecord}>
            <Stamp size={15} aria-hidden="true" />盖章
          </button>}
        </div>}
      </div>
    </div>
  </article>;
}

function Skeleton() {
  return <div className="loading-gallery" role="status" aria-label="正在载入美甲">
    {Array.from({ length: 5 }, (_, index) => <div className="skeleton-card" key={index} />)}
  </div>;
}

type GallerySelection = Pick<Filters, 'taxonomy' | 'colors'>;
const filterGroups = ['colors', ...dimensions] as const;

function FilterSheet({ catalog, colorLabels, initial, countMatches, unit, onApply, onClose }: {
  catalog: Catalog; colorLabels: string[]; initial: GallerySelection; countMatches: (draft: GallerySelection) => number;
  unit: string; onApply: (draft: GallerySelection) => void; onClose: () => void;
}) {
  const [draft, setDraft] = useState(() => ({ colors: initial.colors, taxonomy: initial.taxonomy }));
  const selection = (key: typeof filterGroups[number]) => key === 'colors' ? draft.colors : draft.taxonomy[key];
  const [group, setGroup] = useState<typeof filterGroups[number]>(() => filterGroups.find(key => selection(key).length) ?? 'colors');
  const hasDraft = filterGroups.some(key => selection(key).length > 0);
  const count = countMatches(draft);
  return <Dialog title="筛选美甲" className="filter-dialog" onClose={onClose} onEdgeBack={onClose}>
    <header className="filter-sheet-header"><h2>筛选</h2><CloseButton onClose={onClose} /></header>
    <div className="filter-groups" role="group" aria-label="筛选类别">
      {filterGroups.map(key => <button type="button" key={key} aria-pressed={group === key}
        onClick={() => setGroup(key)}>
        <span>{key === 'colors' ? '色系' : catalog[key].label}</span>
        {selection(key).length > 0 && <small aria-label={`已选 ${selection(key).length} 项`}>{selection(key).length}</small>}
      </button>)}
    </div>
    <div className="filter-options" key={group}>
      {group === 'colors' ? <div className="pills" role="group" aria-label="色系">
        {colorLabels.map(label => <button type="button" className="pill" key={label}
          aria-pressed={draft.colors.includes(label)} onClick={() => setDraft({ ...draft, colors: toggleValue(draft.colors, label) })}>
          {colorSwatches[label] && <Swatch color={colorSwatches[label]} />}{label}
        </button>)}
      </div> : <TagOptions catalog={catalog} values={draft.taxonomy} onChange={taxonomy => setDraft({ ...draft, taxonomy })}
        keys={[group]} hideLegends />}
    </div>
    <footer className="filter-sheet-footer">
      <button type="button" className="text-button" disabled={!hasDraft}
        onClick={() => setDraft({ taxonomy: emptyTaxonomy(), colors: [] })}>清空筛选</button>
      <button type="button" className="button primary" disabled={!count} onClick={() => onApply(draft)}>
        {count ? `查看 ${count} ${unit}结果` : '暂无匹配，试试减少条件'}
      </button>
    </footer>
  </Dialog>;
}

function useMasonry() {
  const cards = useRef(new Set<HTMLDivElement>());
  const added = useRef(new Set<HTMLDivElement>());
  const observer = useRef<ResizeObserver>(undefined);

  function setHeight(element: Element, height: number) {
    if (element.parentElement) element.parentElement.style.setProperty('--card-height', String(Math.ceil(height)));
  }

  useLayoutEffect(() => {
    if (typeof ResizeObserver !== 'function') {
      const resize = () => [...cards.current].map(card => [card, card.getBoundingClientRect().height] as const)
        .forEach(([card, height]) => setHeight(card, height));
      window.addEventListener('resize', resize);
      return () => window.removeEventListener('resize', resize);
    }
    const pending = new Map<Element, number>();
    let frame = 0;
    const resize = new ResizeObserver(entries => {
      for (const { target, borderBoxSize } of entries) {
        pending.set(target, borderBoxSize?.[0]?.blockSize ?? target.getBoundingClientRect().height);
      }
      if (!frame) frame = window.requestAnimationFrame(() => {
        frame = 0;
        pending.forEach((height, card) => { if (card.isConnected) setHeight(card, height); });
        pending.clear();
      });
    });
    observer.current = resize;
    cards.current.forEach(card => resize.observe(card, { box: 'border-box' }));
    return () => { window.cancelAnimationFrame(frame); resize.disconnect(); observer.current = undefined; };
  }, []);

  useLayoutEffect(() => {
    [...added.current].map(card => [card, card.getBoundingClientRect().height] as const)
      .forEach(([card, height]) => setHeight(card, height));
    added.current.clear();
  });

  return useCallback((element: HTMLDivElement | null) => {
    if (!element) return;
    cards.current.add(element);
    added.current.add(element);
    observer.current?.observe(element, { box: 'border-box' });
    return () => {
      observer.current?.unobserve(element);
      added.current.delete(element);
      cards.current.delete(element);
    };
  }, []);
}

export const Gallery = memo(function Gallery({ data, vision, noteSearch, error, onRetry, filters, wishes, galleryOrder, list, onFilters, onOpen,
  onWish, galleryRef, onScopeChange, onShuffle, onHome, wishTools, onRecordWish, decisionPanel, onDecisionPanel }: {
  data?: { library: Library; catalog: Catalog }; vision?: VisionIndex; error: boolean; onRetry: () => void;
  noteSearch?: Record<string, string>; onHome?: () => void;
  filters: Filters; wishes: Set<string>; galleryOrder: ReturnType<typeof newGalleryOrder>; list?: GalleryListState;
  onFilters: (filters: Filters) => void; onOpen: (nail: Nail, image: NailImage) => void;
  onWish: (nail: Nail, image: NailImage) => void; galleryRef: Ref<GalleryHandle>;
  onScopeChange: (wish: boolean) => void; onShuffle: (first: string, wish: boolean) => void;
  wishTools?: ReactNode; onRecordWish?: (nail: Nail, image: NailImage) => void;
  decisionPanel?: WishDecisionPanel; onDecisionPanel?: (panel?: WishDecisionPanel) => void;
}) {
  const [filterOpen, setFilterOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(list?.searchOpen ?? false);
  const [draftQuery, setDraftQuery] = useState(filters.q);
  const [composing, setComposing] = useState(false);
  const [limit, setLimit] = useState(list?.limit ?? PAGE_SIZE);
  const [scrolled, setScrolled] = useState(() => window.scrollY > 8);
  const searchToggle = useRef<HTMLButtonElement>(null);
  const searchInput = useRef<HTMLInputElement>(null);
  const sentinel = useRef<HTMLDivElement>(null);
  const restoreScroll = useRef(list?.scroll ?? 0);
  const restored = useRef(false);
  const observeCard = useMasonry();
  const { priority, pin } = useWishPriority();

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
  const searchIndex = useMemo(() => buildGalleryIndex(items ?? [], vision, noteSearch), [items, vision, noteSearch]);
  const catalog = useMemo(() => data && extendGalleryCatalog(data.catalog, vision), [data, vision]);
  const wishPhotos = useMemo(() => filters.wish && wishes.size
    ? galleryMatches(searchIndex, { ...emptyFilters(), wish: true }, wishes) : [], [filters.wish, searchIndex, wishes]);
  const firstChoice = wishPhotos.find(photo => photo.key === priority);
  const priorityKey = firstChoice?.key;
  const cards = useMemo(() => galleryMatches(searchIndex, filters, wishes)
    .map(card => {
      const orderKey = filters.wish ? card.key : card.nail.id;
      return { ...card, orderKey, rank: shuffleRank(orderKey, galleryOrder.seed, galleryOrder.previousCard) };
    })
    .sort((first, second) => Number(second.key === priorityKey) - Number(first.key === priorityKey)
      || first.rank - second.rank), [searchIndex, filters, wishes, galleryOrder, priorityKey]);
  const priorityListed = priorityKey !== undefined && cards[0]?.key === priorityKey;
  const firstCard = cards[priorityListed ? 1 : 0]?.orderKey;
  const canShuffle = cards.length - Number(priorityListed) >= 2;

  useImperativeHandle(galleryRef, () => ({
    snapshot: () => ({ scroll: window.scrollY, limit, searchOpen }),
    shuffle: () => {
      if (!firstCard || !canShuffle) return false;
      setLimit(PAGE_SIZE);
      window.scrollTo({ top: 0, behavior: 'instant' });
      onShuffle(firstCard, filters.wish);
      return true;
    },
  }), [limit, searchOpen, firstCard, canShuffle, filters.wish, onShuffle]);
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

  const apply = useCallback((next: Filters) => {
    onFilters(next);
    setLimit(PAGE_SIZE);
    window.scrollTo({ top: 0, behavior: 'instant' });
  }, [onFilters]);

  useEffect(() => setDraftQuery(filters.q), [filters.q]);
  useEffect(() => {
    const q = draftQuery.trim();
    if (composing || q === filters.q.trim()) return;
    const timeout = window.setTimeout(() => apply({ ...filters, q }), 200);
    return () => window.clearTimeout(timeout);
  }, [draftQuery, composing, filters, apply]);

  function closeSearch() {
    searchToggle.current?.focus({ preventScroll: true });
    setSearchOpen(false);
  }

  function toggleSearch() {
    if (searchOpen) {
      closeSearch();
      return;
    }
    // Focus during the tap so iOS opens the keyboard with the search field.
    flushSync(() => setSearchOpen(true));
    searchInput.current?.focus({ preventScroll: true });
  }

  const filterCount = dimensions.reduce((count, key) => count + filters.taxonomy[key].length, filters.colors.length);
  const hasFilters = filterCount > 0 || Boolean(filters.q.trim());
  const unit = filters.wish ? '张' : '款';
  const clearFilters = () => { setDraftQuery(''); apply({ ...emptyFilters(), wish: filters.wish }); };
  const clearSearch = () => {
    setDraftQuery('');
    if (filters.q) apply({ ...filters, q: '' });
  };
  const searchPanel = <div className="gallery-search" id="gallery-search" data-open={searchOpen || undefined}
    inert={!searchOpen} aria-hidden={!searchOpen}>
    <div className="gallery-search-clip">
      <form className="gallery-search-form" role="search" onSubmit={event => {
        event.preventDefault();
        if (composing) return;
        if (draftQuery.trim() !== filters.q.trim()) apply({ ...filters, q: draftQuery.trim() });
        closeSearch();
      }} onKeyDown={event => {
        if (event.key === 'Escape' && !event.nativeEvent.isComposing) { event.preventDefault(); closeSearch(); }
      }}>
        <div className="search-box">
          <Search size={17} aria-hidden="true" />
          <input ref={searchInput} value={draftQuery} type="search" enterKeyHint="search"
            placeholder={filters.wish ? '搜索想做' : '搜索美甲'} aria-label={filters.wish ? '搜索想做的图片' : '搜索款式、笔记或标签'}
            onCompositionStart={() => setComposing(true)}
            onCompositionEnd={event => { setDraftQuery(event.currentTarget.value); setComposing(false); }}
            onChange={event => setDraftQuery(event.target.value)} />
          {draftQuery && <button type="button" className="icon-button search-clear" aria-label="清空搜索"
            onClick={() => { clearSearch(); searchInput.current?.focus({ preventScroll: true }); }}>
            <X size={15} aria-hidden="true" />
          </button>}
        </div>
        <button type="button" className="icon-button gallery-tool" aria-label="收起搜索" title="收起搜索" onClick={closeSearch}>
          <ChevronUp size={19} aria-hidden="true" />
        </button>
      </form>
    </div>
  </div>;

  return <>
    <a className="skip-link" href="#gallery-content">跳到美甲列表</a>
    <BrowseHeader scrolled={scrolled} below={searchPanel} wishCount={wishes.size} wishActive={filters.wish} onHome={onHome}
      onWish={() => onScopeChange(!filters.wish)}>
      <button ref={searchToggle} type="button" className="icon-button gallery-tool" aria-label="搜索" title="搜索"
        aria-controls="gallery-search" aria-expanded={searchOpen} aria-description={filters.q ? `当前关键字 ${filters.q}` : undefined}
        data-active={searchOpen || Boolean(filters.q) || undefined}
        onClick={toggleSearch}>
        <Search size={20} aria-hidden="true" />
      </button>
      <button type="button" className="icon-button gallery-tool" aria-label="筛选" title="筛选"
        aria-description={filterCount ? `已选 ${filterCount} 项` : undefined} data-active={filterCount > 0 || undefined}
        aria-expanded={filterOpen} aria-haspopup="dialog" disabled={!data}
        onClick={event => { event.currentTarget.focus({ preventScroll: true }); setFilterOpen(true); }}>
        <SlidersHorizontal size={20} aria-hidden="true" />
        {filterCount > 0 && <span className="wish-count" aria-hidden="true">{filterCount}</span>}
      </button>
    </BrowseHeader>

    <main id="gallery-content" className="gallery-shell" aria-label={filters.wish ? '想做' : '细心挑'}>
      {data && <>
        {filters.wish && <>
          <div className="wish-context">
            <h1>我的想做 <span>· 共 {wishes.size} 张</span></h1>
            <button type="button" className="text-button" onClick={() => onScopeChange(false)}>浏览全部款式</button>
          </div>
          <div className="wish-tools" role="group" aria-label="想做清单工具">
            <WishDecisions photos={wishPhotos} panel={decisionPanel} onPanelChange={onDecisionPanel}
              onPin={photo => { if (wishes.has(photo.key)) pin(photo.key); }} />
            {wishTools}
          </div>
          {firstChoice && !priorityListed && <button type="button" className="button wish-priority-link"
            aria-label={`本次预约首选 · ${firstChoice.nail.title}`} onClick={() => onOpen(firstChoice.nail, firstChoice.image)}>
            <Crown size={14} aria-hidden="true" />本次预约首选 <span>{firstChoice.nail.title}</span>
          </button>}
        </>}
        {hasFilters && <div className="active-gallery-filters" role="group" aria-label="当前筛选条件">
          <span role="status">共 {cards.length} {unit}</span>
          {filters.q.trim() && <FilterChip label={`搜索：${filters.q}`} remove={clearSearch} />}
          {filters.colors.map(label => <FilterChip key={`colors-${label}`} label={label} color={colorSwatches[label]}
            remove={() => apply({ ...filters, colors: toggleValue(filters.colors, label) })} />)}
          {dimensions.flatMap(group => filters.taxonomy[group].map(label => <FilterChip key={`${group}-${label}`} label={label}
            remove={() => apply({ ...filters, taxonomy: { ...filters.taxonomy, [group]: toggleValue(filters.taxonomy[group], label) } })} />))}
          <button type="button" className="text-button" onClick={clearFilters}>清空</button>
        </div>}
        {cards.length > 0 ? <>
          <div className="masonry" aria-label="美甲款式">
            {cards.slice(0, limit).map(({ nail, image, key, visual }, index) => <NailCard key={key}
              nail={nail} image={image} visual={visual} wished={wishes.has(key)} showSource={filters.wish}
              priority={key === priorityKey} onRecord={filters.wish && onRecordWish ? () => onRecordWish(nail, image) : undefined}
              onWish={() => onWish(nail, image)} onOpen={() => onOpen(nail, image)} eager={index < 5} observeCard={observeCard} />)}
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
        {filterOpen && catalog && <FilterSheet catalog={catalog} colorLabels={vision?.vocab.colors.slice(1) ?? Object.keys(colorSwatches)}
          initial={filters} unit={unit} countMatches={draft => galleryMatches(searchIndex, { ...filters, ...draft }, wishes).length}
          onClose={() => setFilterOpen(false)} onApply={draft => { apply({ ...filters, ...draft }); setFilterOpen(false); }} />}
      </>}

      {!data && (error ? <div className="empty">
        <EmptyArt /><h2>加载失败</h2><button type="button" className="button"
          onClick={onRetry}>重试</button>
      </div> : <Skeleton />)}
    </main>

  </>;
});

function FilterChip({ label, color, remove }: { label: string; color?: string; remove: () => void }) {
  return <button type="button" className="pill gallery-filter-chip" aria-label={`移除 ${label}`} onClick={remove}>
    {color && <Swatch color={color} />}<span>{label}</span><X size={13} aria-hidden="true" />
  </button>;
}
