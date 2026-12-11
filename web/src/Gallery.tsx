import { memo, useCallback, useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode, type Ref } from 'react';
import { flushSync } from 'react-dom';
import { ChevronUp, Crown, Images, Layers, Play, Search, SlidersHorizontal, Stamp, X } from 'lucide-react';
import {
  dimensions, emptyFilters, emptyTaxonomy, getStored, imageId, photoAsset, setStored, toggleValue, wishedByStudio,
  type Catalog, type Filters, type Library, type Nail, type NailImage,
} from './data';
import { buildGalleryIndex, extendGalleryCatalog, galleryMatches } from './gallerySearch';
import { colorSwatches, photoPalette, type PhotoVision } from './photoVision';
import type { VisionIndex } from './recommend';
import { BrowseHeader, CloseButton, CountBadge, Dialog, EmptyArt, MOTION_EASE, Palette, Photo, SourceLink, Swatch, TagOptions, useDialogClose, warmPhoto, WishButton } from './ui';
import { useWishPriority, WishDecisions, type WishDecisionPanel } from './WishDecisions';
import './gallery.css';

const FIRST_CARD_KEY = 'yike-gallery-first-card';
const RECENT_SEARCHES_KEY = 'yike-recent-searches-v1';
const PAGE_SIZE = 30;
const HOT_SEARCHES: ReadonlyArray<{ label: string; color?: string }> = [
  { label: '裸粉猫眼', color: colorSwatches.裸粉豆沙 },
  { label: '果冻腮红', color: colorSwatches.蜜桃腮红 },
  { label: '法式短甲', color: colorSwatches.奶白米杏 },
  { label: '冰透蝴蝶结', color: colorSwatches.冰透原色 },
  { label: '酒红显白', color: colorSwatches.酒红车厘子 },
  { label: '焦糖美拉德', color: colorSwatches.焦糖美拉德 },
];

function readRecentSearches() {
  const stored = getStored<unknown>(RECENT_SEARCHES_KEY, []);
  return Array.isArray(stored) ? stored.filter((value): value is string => typeof value === 'string').slice(0, 6) : [];
}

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
  const order = { seed: Math.floor(Math.random() * 0x1_0000_0000), previousCard: previousCard ?? '', shuffled: previousCard !== undefined };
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

function NailCard({ nail, image, visual, wished, priority, onWish, onOpen, onRecord, eager, highPriority, showSource, observeCard }: {
  nail: Nail; image: NailImage; wished: boolean; onWish: () => void; onOpen: () => void; eager: boolean; highPriority: boolean; showSource: boolean;
  priority?: boolean; onRecord?: (trigger?: HTMLElement) => void;
  visual?: PhotoVision; observeCard: (element: HTMLDivElement | null) => void | (() => void);
}) {
  const tags = [visual?.taxonomy.styles[0] || nail.taxonomy.styles[0],
    (visual?.usable && visual.shape) || nail.taxonomy.shapes[0] || nail.taxonomy.moods[0]].filter(Boolean);
  const position = nail.images.indexOf(image) + 1;
  const palette = photoPalette(nail, image, visual);
  const warmFull = () => warmPhoto(photoAsset(image));
  return <article className="masonry-item" data-photo={imageId(image)} data-wish-priority={priority || undefined}>
    <div className="nail-card" ref={observeCard}
      onPointerEnter={event => { if (event.pointerType === 'mouse') warmFull(); }}
      onTouchStart={warmFull}>
      <div className="card-visual">
        <Photo key={image.src} image={image} preferPreview alt={nail.title} eager={eager} priority={highPriority ? 'high' : undefined} />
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
            aria-label={`标记已做过 · ${nail.title}，第 ${position} 张`} onClick={event => onRecord(event.currentTarget)}>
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

type GallerySelection = Pick<Filters, 'taxonomy' | 'colors' | 'expand'>;
const filterGroups = ['colors', ...dimensions] as const;

function FilterSheetApply({ count, shownUnit, onApply }: {
  count: number; shownUnit: string; onApply: () => void;
}) {
  const requestClose = useDialogClose();
  return <button type="button" className="button primary" disabled={!count}
    onClick={() => requestClose ? requestClose(onApply) : onApply()}>
    {count ? `查看 ${count} ${shownUnit}结果` : '暂无匹配，试试减少条件'}
  </button>;
}

function FilterSheet({ catalog, colorLabels, initial, countMatches, unit, wish, onApply, onClose }: {
  catalog: Catalog; colorLabels: string[]; initial: Filters; countMatches: (draft: GallerySelection) => number;
  unit: string; wish: boolean; onApply: (draft: GallerySelection) => void; onClose: () => void;
}) {
  const [draft, setDraft] = useState(() => ({ colors: initial.colors, taxonomy: initial.taxonomy, expand: Boolean(initial.expand) }));
  const selection = (key: typeof filterGroups[number]) => key === 'colors' ? draft.colors : draft.taxonomy[key];
  const [group, setGroup] = useState<typeof filterGroups[number]>(() => filterGroups.find(key => selection(key).length) ?? 'colors');
  const hasDraft = filterGroups.some(key => selection(key).length > 0) || (!wish && draft.expand);
  const count = countMatches(draft);
  const shownUnit = !wish && draft.expand ? '款设计' : unit;
  return <Dialog title="筛选美甲" className="filter-dialog" onClose={onClose} onEdgeBack={onClose}>
    <header className="filter-sheet-header"><h2>筛选</h2><CloseButton onClose={onClose} /></header>
    <div className="filter-groups" role="group" aria-label="筛选类别"
      style={{ '--group-index': filterGroups.indexOf(group) } as CSSProperties}>
      <span className="filter-groups-thumb" aria-hidden="true" />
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
    {!wish && <label className="filter-expand-option">
      <input type="checkbox" checked={draft.expand} onChange={event => setDraft({ ...draft, expand: event.target.checked })} />
      <span>拆开合集展示独立单款</span>
    </label>}
    <footer className="filter-sheet-footer">
      <button type="button" className="text-button" disabled={!hasDraft}
        onClick={() => setDraft({ taxonomy: emptyTaxonomy(), colors: [], expand: false })}>清空筛选</button>
      <FilterSheetApply count={count} shownUnit={shownUnit} onApply={() => onApply(draft)} />
    </footer>
  </Dialog>;
}

function useMasonry() {
  const cards = useRef(new Set<HTMLDivElement>());
  const added = useRef(new Set<HTMLDivElement>());
  const measured = useRef(new WeakMap<Element, { width: number; span: number }>());
  const observer = useRef<ResizeObserver>(undefined);

  function setHeight(element: Element, rect: DOMRectReadOnly) {
    const parent = element.parentElement;
    if (!parent) return;
    const span = Math.ceil(rect.height);
    const prev = measured.current.get(element);
    if (prev && Math.abs(rect.width - prev.width) < 0.5 && Math.abs(span - prev.span) <= 2) return;
    measured.current.set(element, { width: rect.width, span });
    parent.style.setProperty('--card-height', String(span));
  }

  useLayoutEffect(() => {
    if (typeof ResizeObserver !== 'function') {
      const resize = () => [...cards.current].map(card => [card, card.getBoundingClientRect()] as const)
        .forEach(([card, rect]) => setHeight(card, rect));
      window.addEventListener('resize', resize);
      return () => window.removeEventListener('resize', resize);
    }
    const pending = new Set<Element>();
    let frame = 0;
    const resize = new ResizeObserver(entries => {
      for (const { target } of entries) {
        pending.add(target);
      }
      if (!frame) frame = window.requestAnimationFrame(() => {
        frame = 0;
        const measurements = [...pending]
          .filter(card => card.isConnected)
          .map(card => [card, card.getBoundingClientRect()] as const);
        pending.clear();
        measurements.forEach(([card, rect]) => setHeight(card, rect));
      });
    });
    observer.current = resize;
    cards.current.forEach(card => resize.observe(card, { box: 'border-box' }));
    return () => { window.cancelAnimationFrame(frame); resize.disconnect(); observer.current = undefined; };
  }, []);

  useLayoutEffect(() => {
    [...added.current].map(card => [card, card.getBoundingClientRect()] as const)
      .forEach(([card, rect]) => setHeight(card, rect));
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
  onWish, galleryRef, onScopeChange, onShuffle, onHome, wishTools, onRecordWish, decisionPanel, onDecisionPanel, obscured = false }: {
  data?: { library: Library; catalog: Catalog }; vision?: VisionIndex; error: boolean; onRetry: () => void;
  noteSearch?: Record<string, string>; onHome?: () => void; obscured?: boolean;
  filters: Filters; wishes: Set<string>; galleryOrder: ReturnType<typeof newGalleryOrder>; list?: GalleryListState;
  onFilters: (filters: Filters) => void; onOpen: (nail: Nail, image: NailImage) => void;
  onWish: (nail: Nail, image: NailImage) => void; galleryRef: Ref<GalleryHandle>;
  onScopeChange: (wish: boolean) => void; onShuffle: (first: string, wish: boolean) => void;
  wishTools?: ReactNode; onRecordWish?: (nail: Nail, image: NailImage) => Promise<boolean> | boolean;
  decisionPanel?: WishDecisionPanel; onDecisionPanel?: (panel?: WishDecisionPanel) => void;
}) {
  const [filterOpen, setFilterOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(list?.searchOpen ?? false);
  const [draftQuery, setDraftQuery] = useState(filters.q);
  const [recentSearches, setRecentSearches] = useState(readRecentSearches);
  const [composing, setComposing] = useState(false);
  const [limit, setLimit] = useState(list?.limit ?? PAGE_SIZE);
  const [scrolled, setScrolled] = useState(() => window.scrollY > 8);
  const searchToggle = useRef<HTMLButtonElement>(null);
  const searchInput = useRef<HTMLInputElement>(null);
  const sentinel = useRef<HTMLDivElement>(null);
  const restoreScroll = useRef(list?.scroll ?? 0);
  const restored = useRef(false);
  const stampFlight = useRef<Animation>(undefined);
  const stampScrollCancel = useRef<(() => void) | undefined>(undefined);
  const inFlightStamps = useRef(new Set<string>());
  const observeCard = useMasonry();
  const { priority, pin } = useWishPriority();

  useEffect(() => () => {
    stampFlight.current?.cancel();
    stampScrollCancel.current?.();
  }, []);

  function celebrateStamp(image: NailImage, origin: DOMRect) {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const bead = document.querySelector<HTMLElement>('.stamp-flight');
    if (!bead || typeof bead.animate !== 'function') return;
    window.requestAnimationFrame(() => {
      const headerBottom = document.querySelector('.site-header')?.getBoundingClientRect().bottom ?? 56;
      const archiveButton = document.querySelector<HTMLElement>('[data-journal-archive]');
      const archiveRect = archiveButton?.getBoundingClientRect();
      const archiveVisible = Boolean(
        archiveRect && archiveRect.width > 0
        && archiveRect.bottom > headerBottom + 8
        && archiveRect.top < window.innerHeight - 16
        && archiveRect.left >= 0
        && archiveRect.right <= window.innerWidth,
      );
      const toastEl = document.querySelector<HTMLElement>('.gallery-toast[data-in-browse] .toast');
      const toastRect = toastEl?.getBoundingClientRect();
      const targetEl = archiveVisible ? archiveButton! : toastEl;
      const to = archiveVisible && archiveRect
        ? [archiveRect.x + archiveRect.width / 2, archiveRect.y + archiveRect.height / 2]
        : toastRect && toastRect.width > 0
          ? [toastRect.x + toastRect.width / 2, toastRect.y + toastRect.height / 2]
          : [window.innerWidth / 2, Math.max(headerBottom + 24, 72)];
      const from = [origin.x + origin.width / 2, origin.y + origin.height / 2];
      const bend = [(from[0] + to[0]) * 0.5, Math.min(from[1], to[1]) - 44];
      bead.style.setProperty('--swatch', image.dominantColor || '#AD4B54');
      stampScrollCancel.current?.();
      stampFlight.current?.cancel();
      const frames = Array.from({ length: 9 }, (_, step) => {
        const t = step / 8;
        const point = from.map((value, i) => (1 - t) ** 2 * value + 2 * (1 - t) * t * bend[i] + t ** 2 * to[i]);
        return {
          transform: `translate3d(${point[0]}px,${point[1]}px,0) translate(-50%,-50%) rotate(${t * 36 - 18}deg) scale(${1.05 - t * 0.55})`,
          opacity: t < 0.78 ? Math.min(1, 0.25 + t * 5) : (1 - t) * 4.5,
        };
      });
      const animation = bead.animate(frames, { duration: 360, easing: 'cubic-bezier(.22, .68, .36, 1)' });
      stampFlight.current = animation;
      const detachScroll = () => {
        window.removeEventListener('scroll', onScroll);
        stampScrollCancel.current = undefined;
      };
      const onScroll = () => {
        detachScroll();
        animation.cancel();
      };
      stampScrollCancel.current = detachScroll;
      window.addEventListener('scroll', onScroll, { passive: true });
      animation.oncancel = detachScroll;
      animation.onfinish = () => {
        detachScroll();
        if (targetEl?.isConnected && typeof targetEl.animate === 'function') {
          targetEl.animate([
            { transform: 'scale(1)' },
            { transform: 'scale(1.05)', offset: 0.45 },
            { transform: 'scale(1)' },
          ], { duration: 180, easing: MOTION_EASE.spring });
        }
      };
    });
  }

  async function handleRecordWish(key: string, nail: Nail, image: NailImage, trigger?: HTMLElement) {
    if (!onRecordWish || inFlightStamps.current.has(key)) return;
    const origin = trigger?.getBoundingClientRect();
    inFlightStamps.current.add(key);
    try {
      const ok = await onRecordWish(nail, image);
      if (ok && origin) celebrateStamp(image, origin);
    } finally {
      inFlightStamps.current.delete(key);
    }
  }

  const sortByRelevance = !galleryOrder.shuffled
    && (Boolean(filters.q.trim()) || filters.colors.length > 0 || dimensions.some(group => filters.taxonomy[group].length > 0));

  const recordRecentSearch = useCallback((term: string) => {
    const trimmed = term.trim();
    if (!trimmed) return;
    setRecentSearches(current => {
      const next = [trimmed, ...current.filter(item => item !== trimmed)].slice(0, 6);
      setStored(RECENT_SEARCHES_KEY, next);
      return next;
    });
  }, []);

  useEffect(() => {
    const update = () => setScrolled(window.scrollY > 8);
    update();
    window.addEventListener('scroll', update, { passive: true });
    return () => window.removeEventListener('scroll', update);
  }, []);

  useLayoutEffect(() => {
    if (!data || restored.current || obscured) return;
    const frame = window.requestAnimationFrame(() => {
      window.scrollTo({ top: restoreScroll.current, behavior: 'instant' });
      restored.current = true;
    });
    return () => window.cancelAnimationFrame(frame);
  }, [data, obscured]);

  const items = data?.library.items;
  const searchIndex = useMemo(() => buildGalleryIndex(items ?? [], vision, noteSearch), [items, vision, noteSearch]);
  const catalog = useMemo(() => data && extendGalleryCatalog(data.catalog, vision), [data, vision]);
  const wishPhotos = useMemo(() => filters.wish && wishes.size
    ? galleryMatches(searchIndex, { ...emptyFilters(), wish: true }, wishes) : [], [filters.wish, searchIndex, wishes]);
  const firstChoice = wishPhotos.find(photo => photo.key === priority);
  const priorityKey = firstChoice?.key;
  const cards = useMemo(() => galleryMatches(searchIndex, filters, wishes)
    .map(card => {
      const orderKey = filters.wish || filters.expand ? card.key : card.nail.id;
      return { ...card, orderKey, rank: shuffleRank(orderKey, galleryOrder.seed, galleryOrder.previousCard) };
    })
    .sort((first, second) => Number(second.key === priorityKey) - Number(first.key === priorityKey)
      || (sortByRelevance ? second.relevance - first.relevance : 0)
      || first.rank - second.rank), [searchIndex, filters, wishes, galleryOrder, priorityKey, sortByRelevance]);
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
    }, { rootMargin: '900px 0px' });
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
    const timeout = window.setTimeout(() => {
      if (q) recordRecentSearch(q);
      apply({ ...filters, q });
    }, 200);
    return () => window.clearTimeout(timeout);
  }, [draftQuery, composing, filters, apply, recordRecentSearch]);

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
  const expandActive = !filters.wish && Boolean(filters.expand);
  const hasFilters = filterCount > 0 || Boolean(filters.q.trim()) || expandActive;
  const unit = filters.wish ? '张' : expandActive ? '款设计' : '款';
  const clearFilters = () => { setDraftQuery(''); apply({ ...emptyFilters(), wish: filters.wish }); };
  const clearSearch = () => {
    setDraftQuery('');
    if (filters.q) apply({ ...filters, q: '' });
  };
  const pickSuggestion = (term: string) => {
    setDraftQuery(term);
    recordRecentSearch(term);
    apply({ ...filters, q: term });
  };
  const clearRecentSearches = () => {
    setRecentSearches([]);
    try { localStorage.removeItem(RECENT_SEARCHES_KEY); } catch { /* ignore */ }
  };
  const searchPanel = <div className="gallery-search" id="gallery-search" data-open={searchOpen || undefined}
    inert={!searchOpen} aria-hidden={!searchOpen}>
    <div className="gallery-search-clip">
      <form className="gallery-search-form" role="search" onSubmit={event => {
        event.preventDefault();
        if (composing) return;
        const q = draftQuery.trim();
        if (q) recordRecentSearch(q);
        if (q !== filters.q.trim()) apply({ ...filters, q });
        closeSearch();
      }} onKeyDown={event => {
        if (event.key === 'Escape' && !event.nativeEvent.isComposing) { event.preventDefault(); closeSearch(); }
      }}>
        <div className="search-box">
          <Search size={17} aria-hidden="true" />
          <input ref={searchInput} value={draftQuery} type="search" enterKeyHint="search"
            placeholder={filters.wish ? '搜索想做' : '搜索美甲、色系或甲型'} aria-label={filters.wish ? '搜索想做的图片' : '搜索款式、笔记或标签'}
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
      {!filters.wish && !draftQuery.trim() && <div className="search-suggestions" aria-label="搜索灵感">
        {recentSearches.length > 0 && <div className="search-suggestion-row">
          <span className="search-suggestion-label">最近</span>
          <div className="search-suggestion-pills">
            {recentSearches.map(term => <button type="button" key={term} className="pill" onClick={() => pickSuggestion(term)}>{term}</button>)}
            <button type="button" className="text-button" aria-label="清除最近搜索" onClick={clearRecentSearches}>清除</button>
          </div>
        </div>}
        <div className="search-suggestion-row">
          <span className="search-suggestion-label">热搜</span>
          <div className="search-suggestion-pills">
            {HOT_SEARCHES.filter(({ label }) => !recentSearches.includes(label)).map(({ label, color }) =>
              <button type="button" key={label} className="pill" onClick={() => pickSuggestion(label)}>
                {color && <Swatch color={color} />}{label}
              </button>)}
          </div>
        </div>
      </div>}
    </div>
  </div>;

  const autoPaging = typeof window !== 'undefined' && 'IntersectionObserver' in window;
  return <>
    <a className="skip-link" href="#gallery-content">跳到美甲列表</a>
    <BrowseHeader scrolled={scrolled} below={searchPanel} wishCount={wishes.size} wishActive={filters.wish} onHome={onHome}
      onWish={() => onScopeChange(!filters.wish)}>
      {!filters.wish && <button type="button" className="icon-button gallery-tool" aria-label="拆开合集看单款" title="拆开合集看单款"
        aria-pressed={expandActive} data-active={expandActive || undefined} disabled={!data}
        onClick={() => apply({ ...filters, expand: !expandActive })}>
        <Layers size={20} aria-hidden="true" />
      </button>}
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
        <CountBadge count={filterCount} />
      </button>
    </BrowseHeader>
    {filters.wish && <Swatch color="#AD4B54" className="stamp-flight" />}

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
          {expandActive && <FilterChip label="已拆开合集" remove={() => apply({ ...filters, expand: false })} />}
          {filters.q.trim() && <FilterChip label={`搜索：${filters.q}`} remove={clearSearch} />}
          {filters.colors.map(label => <FilterChip key={`colors-${label}`} label={label} color={colorSwatches[label]}
            remove={() => apply({ ...filters, colors: toggleValue(filters.colors, label) })} />)}
          {dimensions.flatMap(group => filters.taxonomy[group].map(label => <FilterChip key={`${group}-${label}`} label={label}
            remove={() => apply({ ...filters, taxonomy: { ...filters.taxonomy, [group]: toggleValue(filters.taxonomy[group], label) } })} />))}
          <button type="button" className="text-button" onClick={clearFilters}>清空</button>
        </div>}
        {cards.length > 0 ? <>
          <div className="masonry-region">
            <div className="masonry" aria-label="美甲款式">
              {cards.slice(0, limit).map(({ nail, image, key, visual }, index) => <NailCard key={key}
                nail={nail} image={image} visual={visual} wished={wishes.has(key)} showSource={filters.wish}
                priority={key === priorityKey} onRecord={filters.wish && onRecordWish ? trigger => {
                  void handleRecordWish(key, nail, image, trigger);
                } : undefined}
                onWish={() => onWish(nail, image)} onOpen={() => onOpen(nail, image)}
                eager={index < 8} highPriority={index < 4} observeCard={observeCard} />)}
            </div>
            {limit < cards.length && autoPaging && <div ref={sentinel} className="gallery-sentinel" aria-hidden="true" />}
          </div>
          {limit < cards.length && !autoPaging && <div className="load-more">
            <button type="button" className="button" onClick={() => setLimit(count => count + PAGE_SIZE)}>加载更多</button>
          </div>}
        </> : <div className="empty">
          <EmptyArt />
          <h2>{filters.wish ? (hasFilters ? '没有匹配的想做图片' : '还没有想做的图片')
            : items?.length ? '当前筛选下没有美甲' : '还没有收录美甲'}</h2>
          {filters.wish && !hasFilters && <>
            <p className="muted empty-copy">在随心选右滑，或点亮卡片上的小红心，心动的款式就会收进这里。</p>
            {onHome && <button type="button" className="button" onClick={onHome}>去随心选逛逛</button>}
          </>}
          {hasFilters && <button type="button" className="button" onClick={clearFilters}>清空筛选</button>}
          {!filters.wish && hasFilters && <div className="empty-suggestions" aria-label="试试搜索这些灵感">
            {HOT_SEARCHES.slice(0, 4).map(({ label, color }) => <button type="button" key={label} className="pill"
              onClick={() => { setDraftQuery(label); recordRecentSearch(label); apply({ ...emptyFilters(), expand: filters.expand, q: label }); }}>
              {color && <Swatch color={color} />}{label}
            </button>)}
          </div>}
        </div>}
        {filterOpen && catalog && <FilterSheet catalog={catalog} colorLabels={vision?.vocab.colors.slice(1) ?? Object.keys(colorSwatches)}
          initial={filters} unit={unit} wish={filters.wish} countMatches={draft => galleryMatches(searchIndex, { ...filters, ...draft }, wishes).length}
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
