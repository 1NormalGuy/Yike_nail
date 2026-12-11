import { useEffect, useMemo, useRef, useState } from 'react';
import { Cloud, CloudCheck, CloudUpload, LayoutGrid, List, Pencil, Search, SlidersHorizontal, Trash2 } from 'lucide-react';
import { dimensions, emptyFilters, emptyTaxonomy, imageId, matchesNail, toggleValue, wishedByStudio, type Catalog, type Filters, type Nail, type NailImage } from '../data';
import type { VisionIndex } from '../recommend';
import { CloseButton, Dialog, EmptyArt, Palette, Photo, TagOptions, WishButton } from '../ui';
import { api, message, type NoteSyncState } from './api';

type Category = 'all' | 'uncategorized' | 'wish' | 'videos' | 'discard';
type Action = 'delete' | 'add' | 'remove';
const PAGE_SIZE = 40;

const categories: Record<Category, string> = {
  all: '全部', uncategorized: '未分类', wish: '想做', videos: '视频封面', discard: '含废片待清理',
};

const syncBadges = {
  synced: { label: '已同步', detail: '笔记和图片与 GitHub 仓库记录一致', icon: CloudCheck },
  pending: { label: '待同步', detail: '当前笔记或图片尚待同步到 GitHub 仓库', icon: CloudUpload },
  unknown: { label: '同步未确认', detail: '暂时无法核对 GitHub 仓库版本', icon: Cloud },
};

export function LibraryPanel({ nails, catalog, syncStates = {}, vision, onEdit, onChange }: {
  nails: Nail[]; catalog: Catalog; syncStates?: Record<string, NoteSyncState>; vision?: VisionIndex;
  onEdit: (nail: Nail) => void; onChange: () => void;
}) {
  const [view, setView] = useState<'grid' | 'list'>('grid');
  const [category, setCategory] = useState<Category>('all');
  const [filter, setFilter] = useState(emptyFilters);
  const [expanded, setExpanded] = useState(false);
  const [selected, setSelected] = useState<string[]>([]);
  const [batch, setBatch] = useState<{ action: Action; ids: string[] }>();
  const [operationTags, setOperationTags] = useState(emptyTaxonomy);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [limit, setLimit] = useState(PAGE_SIZE);
  const more = useRef<HTMLButtonElement>(null);
  const discardImages = useMemo(() => new Map(nails.map(nail => [nail.id,
    nail.images.filter(image => vision?.items?.[imageId(image)]?.s === 3),
  ])), [nails, vision]);
  const shown = useMemo(() => nails.filter(nail => matchesNail(nail, filter)
    && (category !== 'uncategorized' || dimensions.every(key => !nail.taxonomy[key].length))
    && (category !== 'wish' || nail.images.some(image => wishedByStudio(nail, image)))
    && (category !== 'videos' || nail.sourceType === 'video_cover')
    && (category !== 'discard' || discardImages.get(nail.id)?.length)), [nails, category, filter, discardImages]);
  const allowed = useMemo(() => new Set(shown.map(nail => nail.id)), [shown]);
  const selectedIds = useMemo(() => new Set(selected), [selected]);
  const visibleSelected = selected.filter(key => allowed.has(key));
  const hasFilter = dimensions.some(key => filter.taxonomy[key].length);
  const hasMore = limit < shown.length;

  useEffect(() => {
    if (!hasMore || !more.current || typeof IntersectionObserver !== 'function') return;
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) setLimit(current => current + PAGE_SIZE);
    }, { rootMargin: '180px 0px' });
    observer.observe(more.current);
    return () => observer.disconnect();
  }, [hasMore, limit]);

  function changeCategory(next: Category) {
    if (next === category) return;
    setCategory(next);
    setLimit(PAGE_SIZE);
  }

  function changeFilter(next: Filters) {
    setFilter(next);
    setLimit(PAGE_SIZE);
  }

  function openBatch(action: Action, ids: string[]) {
    setError('');
    setOperationTags(emptyTaxonomy());
    setBatch({ action, ids });
  }

  async function wish(nail: Nail, image: NailImage) {
    setError('');
    try {
      await api(`nails/${nail.id}/wish`, 'PATCH', { imageId: imageId(image), wished: !wishedByStudio(nail, image) });
      onChange();
    } catch (error) {
      setError(message(error));
    }
  }

  async function commitBatch() {
    if (!batch) return;
    setBusy(true);
    setError('');
    try {
      await api('nails/batch', 'POST', { ...batch, taxonomy: operationTags });
      setSelected(current => current.filter(id => !batch.ids.includes(id)));
      setBatch(undefined);
      onChange();
    } catch (error) {
      setError(message(error));
    } finally {
      setBusy(false);
    }
  }

  return <section className="studio-panel library-panel" aria-label="灵感库">
    <div className="library-filters">
      <div className="pills" aria-label="条目类型">
        {(Object.entries(categories) as [Category, string][]).map(([key, label]) => <button key={key} type="button"
          className="pill" aria-pressed={category === key} onClick={() => changeCategory(key)}>{label}</button>)}
      </div>
      <div className="library-controls">
        <label className="search-box"><Search size={16} /><input aria-label="搜索灵感库" type="search" placeholder="搜索灵感库"
          value={filter.q} onChange={event => changeFilter({ ...filter, q: event.target.value })} /></label>
        <button type="button" className="button" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
          <SlidersHorizontal size={16} />分类筛选{hasFilter && ' · 已选'}</button>
        <div className="segmented" aria-label="灵感库视图">
          <button type="button" aria-label="网格" title="网格" aria-pressed={view === 'grid'} onClick={() => setView('grid')}><LayoutGrid size={16} /></button>
          <button type="button" aria-label="列表" title="列表" aria-pressed={view === 'list'} onClick={() => setView('list')}><List size={17} /></button>
        </div>
      </div>
    </div>
    <div className="library-refinements-shell" data-open={expanded || undefined} inert={!expanded || undefined} aria-hidden={!expanded || undefined}>
      <div className="library-refinements-clip">
        <div className="library-refinements">
          <TagOptions catalog={catalog} values={filter.taxonomy} onChange={taxonomy => changeFilter({ ...filter, taxonomy })} />
          {hasFilter && <button type="button" className="text-button" onClick={() => changeFilter({ ...filter, taxonomy: emptyTaxonomy() })}>清空分类筛选</button>}
        </div>
      </div>
    </div>
    <div className="library-toolbar">
      {shown.length > 0 && <label className="checkbox"><input type="checkbox" checked={visibleSelected.length === shown.length}
        onChange={() => setSelected(visibleSelected.length === shown.length ? [] : shown.map(nail => nail.id))} />全选当前结果</label>}
      <span className="mono muted">{shown.length} 款{visibleSelected.length ? ` · 已选 ${visibleSelected.length}` : ''}</span>
      {visibleSelected.length > 0 && <div className="batch-actions">
        <button className="button" type="button" onClick={() => openBatch('add', visibleSelected)}>添加分类</button>
        <button className="button" type="button" onClick={() => openBatch('remove', visibleSelected)}>移除分类</button>
        <button className="button dangerous" type="button" onClick={() => openBatch('delete', visibleSelected)}><Trash2 size={15} />删除</button>
      </div>}
    </div>
    {error && !batch && <p className="alert danger" role="alert">{error}</p>}
    {shown.length > 0 ? <>
      <div className={`library-items ${view}`}>
        {shown.slice(0, limit).map(nail => {
          const flagged = discardImages.get(nail.id) ?? [];
          const image = (category === 'wish' ? nail.images.find(item => wishedByStudio(nail, item))
            : category === 'discard' ? flagged[0] : undefined) ?? nail.images[0];
          const syncState = syncStates[nail.id] ?? 'unknown';
          const { label, detail, icon: SyncIcon } = syncBadges[syncState];
          return <article className="library-card" key={nail.id}>
            <div className="library-image">
              <Photo key={`${image.src}-${nail.updatedAt}`} image={image} alt={nail.title} />
              <label className="checkbox item-check"><input type="checkbox" aria-label={`选择 ${nail.title}`} checked={selectedIds.has(nail.id)}
                onChange={() => setSelected(current => toggleValue(current, nail.id))} /></label>
            </div>
            <div className="library-meta"><h3>{nail.title}</h3>
              <div className="library-details">
                <p>{nail.sourceType === 'video_cover' ? '视频封面' : `${nail.images.length} 张图片`}
                  {nail.taxonomy.styles.length ? ` · ${nail.taxonomy.styles.join('、')}` : ''}</p>
                <span className={`sync-status ${syncState}`} title={detail}><SyncIcon size={13} aria-hidden />{label}</span>
                {flagged.length > 0 && <span className="studio-vision-warning">{flagged.length} 张待清理</span>}
              </div>
              <Palette colors={nail.palette} />
            </div>
            <div className="library-actions">
              <button type="button" className="icon-button" title="编辑" aria-label={`编辑 ${nail.title}`} onClick={() => onEdit(nail)}><Pencil size={16} /></button>
              <WishButton wished={wishedByStudio(nail, image)}
                target={image === nail.images[0] ? '封面' : `第 ${nail.images.indexOf(image) + 1} 张图`} onClick={() => void wish(nail, image)} />
              <button type="button" className="icon-button dangerous" title="删除" aria-label={`删除 ${nail.title}`}
                onClick={() => openBatch('delete', [nail.id])}><Trash2 size={16} /></button>
            </div>
          </article>;
        })}
      </div>
      {hasMore && <button ref={more} type="button" className="button library-more"
        onClick={() => setLimit(current => current + PAGE_SIZE)}>加载更多</button>}
    </> : <div className="empty compact"><EmptyArt /><h2>{category === 'discard' && !vision ? '暂无视觉标注' : nails.length ? '当前筛选下没有美甲' : '还没有收录美甲'}</h2>
      {nails.length > 0 && <button className="button" type="button"
        onClick={() => { changeCategory('all'); changeFilter(emptyFilters()); }}>清空筛选</button>}
    </div>}
    {batch && <Dialog title={batch.action === 'delete' ? '确认删除' : '批量分类'} className="batch-dialog studio-dialog"
      onClose={() => { if (!busy) { setBatch(undefined); setError(''); } }}>
      <CloseButton onClose={() => { if (!busy) { setBatch(undefined); setError(''); } }} />
      <h2>{batch.action === 'delete' ? `删除这 ${batch.ids.length} 款美甲？`
        : `为 ${batch.ids.length} 款美甲${batch.action === 'add' ? '添加' : '移除'}分类`}</h2>
      {batch.action === 'delete' ? <p className="muted">条目和对应的本地图片会一并移除。</p>
        : <TagOptions catalog={catalog} values={operationTags} onChange={setOperationTags} />}
      {error && <p className="alert danger" role="alert">{error}</p>}
      <div className="dialog-actions">
        <button type="button" className="button" disabled={busy} onClick={() => { setBatch(undefined); setError(''); }}>取消</button>
        <button type="button" className="button primary" onClick={() => void commitBatch()}
          disabled={busy || (batch.action !== 'delete' && !dimensions.some(key => operationTags[key].length))}>
          {busy ? '处理中…' : batch.action === 'delete' ? '确认删除' : '应用分类'}
        </button>
      </div>
    </Dialog>}
  </section>;
}
