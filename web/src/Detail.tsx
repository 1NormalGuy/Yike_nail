import { lazy, Suspense, useEffect, useEffectEvent, useId, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Grid2X2, Maximize2, Minimize2, Play, Share2, Sparkles } from 'lucide-react';
import { dimensions, feedPhotoAsset, imageId, photoAsset, type Dimension, type Nail, type NailImage } from './data';
import type { DetailPanel } from './DetailFeatures';
import { useDetailZoom } from './detailZoom';
import { photoPalette, readPhotoVision } from './photoVision';
import { buildClusterCandidates, similarClusters, type VisionIndex } from './recommend';
import { Arrow, CloseButton, Dialog, Palette, Photo, SourceLink, Thumbnails, ToolBoundary, ToolLoading, warmPhoto, WishButton } from './ui';
import './detail.css';

export type DetailTag = { label: string; dimension?: Dimension | 'colors' };
export type { DetailPanel } from './DetailFeatures';

const DesignDrawer = lazy(() => import('./DetailFeatures').then(module => ({ default: module.DesignDrawer })));

function NotePreview({ text }: { text: string }) {
  const id = useId();
  const paragraph = useRef<HTMLParagraphElement>(null);
  const [expanded, setExpanded] = useState(false);
  const [long, setLong] = useState(false);

  useLayoutEffect(() => {
    const element = paragraph.current;
    if (!element) return;
    const measure = () => {
      const line = Number.parseFloat(getComputedStyle(element).lineHeight);
      setLong(element.getBoundingClientRect().height > 3 * line + 1);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  return <div className="detail-note">
    <div id={id} className="detail-note-preview" data-expanded={expanded} data-long={long}>
      <p className="note-text" ref={paragraph}>{text}</p>
    </div>
    {long && <button type="button" className="text-button" aria-controls={id} aria-expanded={expanded}
      onClick={() => setExpanded(!expanded)}>{expanded ? '收起正文' : '展开全部'}</button>}
  </div>;
}

export function Detail({ nail, startImage, vision, libraryItems, loadingAlbum, onRetryAlbum, loadingNote, onRetryNote,
  isWished, isPhotoWished, onClose, onWish, onWishPhoto, onSelectSimilar, onPlay, onTag, onImageChange, notice, panel: activePanel, onPanelChange }: {
  nail: Nail; startImage: NailImage; isWished: (image: NailImage) => boolean;
  isPhotoWished?: (nail: Nail, image: NailImage) => boolean;
  vision?: VisionIndex; libraryItems?: Nail[]; loadingAlbum: boolean; onRetryAlbum?: () => void; loadingNote?: boolean; onRetryNote?: () => void;
  onClose: () => void; onWish: (image: NailImage) => void; onWishPhoto?: (nail: Nail, image: NailImage) => void;
  onSelectSimilar?: (nail: Nail, image: NailImage) => void;
  onPlay?: (image: NailImage) => void;
  onTag?: (tag: DetailTag) => void; onImageChange: (image: NailImage) => void; notice?: ReactNode;
  panel?: DetailPanel; onPanelChange: (panel?: DetailPanel, selected?: NailImage) => void;
}) {
  const [selectedId, setSelectedId] = useState(() => imageId(startImage));
  const index = Math.max(0, nail.images.findIndex(image => imageId(image) === selectedId));
  const image = nail.images[index];
  const [hydrated, setHydrated] = useState(false);
  const [share, setShare] = useState<{ copied: boolean; url: string }>();
  const designs = useMemo(() => {
    if (!vision || nail.images.length < 2) return [];
    return buildClusterCandidates([nail], vision).filter(card => card.vision && card.vision.cid >= 0);
  }, [nail, vision]);
  const carousel = useRef<HTMLDivElement>(null);
  const currentIndex = useRef(index);
  const imageChange = useRef<{ timer: number; image: NailImage } | undefined>(undefined);
  const zoom = useDetailZoom(carousel, image);
  const isZoomed = zoom.view.scale > 1;

  useLayoutEffect(() => { currentIndex.current = index; }, [index]);

  useEffect(() => {
    let active = true;
    const timer = window.setTimeout(() => {
      const animations = carousel.current?.closest('.dialog-inner')?.getAnimations() ?? [];
      void Promise.allSettled(animations.map(animation => animation.finished)).then(() => {
        if (active) setHydrated(true);
      });
    }, 220);
    return () => { active = false; window.clearTimeout(timer); };
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    for (const offset of [2, -2]) {
      const target = nail.images[index + offset];
      if (target) warmPhoto(photoAsset(target));
    }
  }, [hydrated, index, nail.images]);

  useEffect(() => () => window.clearTimeout(imageChange.current?.timer), []);

  useEffect(() => {
    if (!share?.copied) return;
    const timer = window.setTimeout(() => setShare(undefined), 2500);
    return () => window.clearTimeout(timer);
  }, [share]);

  function flushImageChange() {
    const pending = imageChange.current;
    if (!pending) return;
    window.clearTimeout(pending.timer);
    imageChange.current = undefined;
    onImageChange(pending.image);
  }

  function select(next: number) {
    if (next === currentIndex.current) return;
    const image = nail.images[next];
    currentIndex.current = next;
    setSelectedId(imageId(image));
    setShare(undefined);
    zoom.reset();
    window.clearTimeout(imageChange.current?.timer);
    imageChange.current = { timer: window.setTimeout(flushImageChange, 180), image };
  }

  function close() {
    flushImageChange();
    onClose();
  }

  function choose(next: number, instant = false) {
    const track = carousel.current;
    if (!track) return;
    const target = Math.max(0, Math.min(nail.images.length - 1, next));
    const smooth = !instant && Math.abs(target - currentIndex.current) === 1 && !matchMedia('(prefers-reduced-motion: reduce)').matches;
    zoom.reset();
    if (!smooth) select(target);
    track.scrollTo({ left: target * track.clientWidth, behavior: smooth ? 'smooth' : 'instant' });
  }

  function openPanel(next: DetailPanel) {
    flushImageChange();
    onPanelChange(next);
  }

  function showDesign(photo: NailImage) {
    const target = nail.images.indexOf(photo);
    if (target < 0) return;
    choose(target, true);
    carousel.current?.closest('.dialog-inner')?.scrollTo({ top: 0 });
    onPanelChange(undefined, photo);
  }

  useLayoutEffect(() => {
    const track = carousel.current;
    if (!track) return;
    let width = 0;
    const align = () => {
      if (!track.clientWidth || width === track.clientWidth) return;
      width = track.clientWidth;
      track.scrollLeft = currentIndex.current * width;
      track.dataset.ready = 'true';
    };
    align();
    const observer = new ResizeObserver(align);
    observer.observe(track);
    return () => observer.disconnect();
  }, [nail.images]);

  useLayoutEffect(() => {
    const track = carousel.current;
    const button = track?.children[index];
    if (track?.contains(document.activeElement) && button instanceof HTMLButtonElement) {
      button.focus({ preventScroll: true });
    }
  }, [index]);

  const handleKey = useEffectEvent((event: KeyboardEvent) => {
    if (activePanel || event.target instanceof HTMLInputElement) return;
    if (!event.metaKey && !event.ctrlKey && !event.altKey && (event.key === 'ArrowLeft' || event.key === 'ArrowRight')) {
      event.preventDefault();
      choose(currentIndex.current + (event.key === 'ArrowRight' ? 1 : -1));
    }
  });
  useEffect(() => {
    const keys = (event: KeyboardEvent) => handleKey(event);
    window.addEventListener('keydown', keys);
    return () => window.removeEventListener('keydown', keys);
  }, []);

  async function shareStyle() {
    const link = new URL(location.href);
    link.search = '';
    link.hash = '';
    link.searchParams.set('nail', nail.id);
    link.searchParams.set('photo', imageId(image));
    const url = link.href;
    if (navigator.share) {
      try {
        await navigator.share({ title: nail.title, url });
        return;
      } catch (error) {
        if (error instanceof Error && error.name === 'AbortError') return;
      }
    }
    try {
      await navigator.clipboard.writeText(url);
      setShare({ copied: true, url });
    } catch {
      setShare({ copied: false, url });
    }
  }

  const visual = readPhotoVision(image, vision);
  const labels = visual?.usable ? visual : undefined;
  const visualTags = {
    styles: [...labels?.luster.slice(0, 2) ?? [], ...labels?.craft.slice(0, 2) ?? []],
    shapes: labels?.shape ? [labels.shape] : [],
    moods: labels?.vibe.slice(0, 1) ?? [],
  };
  const tags = new Map<string, DetailTag>();
  for (const dimension of dimensions) {
    for (const label of [...nail.taxonomy[dimension].slice(0, 2), ...visualTags[dimension]]) {
      tags.set(label, { label, dimension });
    }
  }
  for (const label of labels?.colors ?? []) tags.set(label, { label, dimension: 'colors' });
  const palette = photoPalette(nail, image, labels);
  const colorDescription = [
    labels?.colors[0] && `主调 ${labels.colors[0]}`,
    labels?.colors[1] && `点缀 ${labels.colors[1]}`,
    labels?.luster.length && `光泽 ${labels.luster.join('、')}`,
  ].filter(Boolean).join(' · ');
  const note = nail.noteText?.replace(/#[^#\s]+\[话题\]#?/g, '').trim();
  const similar = useMemo(() => {
    if (!hydrated || !onSelectSimilar || !libraryItems || libraryItems.length < 2) return [];
    const allCandidates = buildClusterCandidates(libraryItems, vision);
    const currentId = imageId(image);
    const anchor = allCandidates.find(card => card.nail.id === nail.id && card.allImageIds.includes(currentId))
      ?? buildClusterCandidates([{ ...nail, images: [image] }], vision)[0];
    if (!anchor) return [];
    return similarClusters(anchor, allCandidates, 6);
  }, [hydrated, image, libraryItems, nail, onSelectSimilar, vision]);
  const ZoomIcon = isZoomed ? Minimize2 : Maximize2;
  const { x, y, scale, origin } = zoom.view;
  const imageTransform = origin ? `scale(${scale})` : `translate3d(${x}px, ${y}px, 0) scale(${scale})`;
  return <><Dialog title={nail.title} onClose={() => isZoomed ? zoom.reset() : close()} onEdgeBack={close}
    top={<>
      <div className="status-bar-veil detail-status-bar-veil" aria-hidden="true" />
      <div className="detail-dismiss"><CloseButton onClose={close} /></div>
      {share?.copied && <div className="toast-region detail-share-toast" role="status"><div className="toast">已复制款式链接</div></div>}
      {!activePanel && notice}
    </>}
    onEnterEnd={() => setHydrated(true)} className={`detail-dialog${hydrated ? '' : ' detail-opening'}`}>
    <article>
      <div className="detail-media">
        <div className="detail-frame">
          <div className="detail-carousel" ref={carousel} data-zoomed={isZoomed} aria-label="美甲图片"
            onDragStart={event => event.preventDefault()}
            onScroll={event => {
              const { scrollLeft, clientWidth } = event.currentTarget;
              if (!clientWidth) return;
              select(Math.max(0, Math.min(nail.images.length - 1, Math.round(scrollLeft / clientWidth))));
            }}>
            {nail.images.map((photo, step) => {
              const selected = step === index;
              const showPhoto = selected || (hydrated && Math.abs(step - index) === 1);
              const previewUrl = feedPhotoAsset(photo);
              const fullUrl = photoAsset(photo);
              return <button type="button" className="zoom-frame" key={photo.src} tabIndex={selected ? 0 : -1}
                aria-hidden={!selected} data-zoomed={selected && isZoomed}
                aria-label={`${selected && isZoomed ? '退出放大' : '放大美甲图片'}，第 ${step + 1} 张`}
                onPointerDown={selected ? zoom.mouseDown : undefined} onPointerMove={selected ? zoom.mouseMove : undefined}
                onClick={selected ? zoom.frameClick : undefined}>
                <div className="zoom-image" data-tracking={selected && zoom.tracking}
                  style={selected ? { transform: imageTransform, transformOrigin: origin } : undefined}>
                  {showPhoto && <Photo image={photo} alt={`${nail.title}，第 ${step + 1} 张`} eager
                    underlay={previewUrl !== fullUrl ? previewUrl : undefined} priority={selected ? 'high' : 'low'} />}
                </div>
              </button>;
            })}
          </div>
          <button type="button" className="icon-button zoom-indicator" aria-pressed={isZoomed}
            aria-label={isZoomed ? '缩小图片' : '放大图片'} onClick={() => zoom.toggle()}><ZoomIcon size={18} /></button>
          {nail.images.length > 1 && !isZoomed && <>
            <Arrow direction="left" onClick={() => choose(index - 1)} disabled={index === 0} />
            <Arrow direction="right" onClick={() => choose(index + 1)} disabled={index === nail.images.length - 1} />
          </>}
        </div>
        {loadingAlbum
          ? <div className="detail-album-status" role="status">
              {onRetryAlbum ? <>图集加载失败 <button type="button" className="text-button" onClick={onRetryAlbum}>重试</button></>
                : '正在加载完整图集…'}
            </div>
          : <Thumbnails images={nail.images} index={index} hydrated={hydrated} onChoose={choose} />}
        <div className="detail-image-tools">
          <span className="mono muted" aria-live="polite">{index + 1} / {nail.images.length}</span>
          <WishButton wished={isWished(image)} className="button primary" label onClick={() => onWish(image)} />
          <button type="button" className="text-button detail-share-button" onClick={() => void shareStyle()}>
            <Share2 size={16} aria-hidden="true" />分享款式
          </button>
          {share && !share.copied && <label className="detail-share-link">复制款式链接
            <input type="url" readOnly value={share.url} onFocus={event => event.currentTarget.select()} />
          </label>}
        </div>
      </div>
      <footer className="detail-footer">
        <h2>{nail.title}</h2>
        {designs.length > 1 && <div className="detail-feature-actions" aria-label="款式工具">
          <button type="button" className="button" onClick={() => openPanel('designs')}>
            <Grid2X2 size={16} aria-hidden="true" />平铺本帖全部 {designs.length} 款不同设计
          </button>
        </div>}
        <div className="detail-follow-ups">
          {onPlay && <button type="button" className="button" onClick={() => onPlay(image)}><Play size={16} />找相似风格继续刷</button>}
          <SourceLink href={nail.sourceUrl} />
        </div>
        {tags.size > 0 && <ul className="detail-tags" aria-label="款式标签">{Array.from(tags.values(), tag => <li key={tag.label}>
          {onTag ? <button type="button" className="pill" onClick={() => { flushImageChange(); onTag(tag); }}>{tag.label}</button> : tag.label}
        </li>)}</ul>}
        {(labels?.caption || colorDescription || palette.length > 0) && <div className="detail-palette">
          {labels?.caption && <p className="detail-visual-caption"><Sparkles size={14} aria-hidden="true" /><span>{labels.caption}</span></p>}
          {colorDescription && <p className="detail-color-description">{colorDescription}</p>}
          {palette.length > 0 && <Palette colors={palette} interactive />}
        </div>}
        {onRetryNote ? <div className="detail-note detail-album-status" role="status">正文加载失败
          <button type="button" className="text-button" onClick={onRetryNote}>重试</button>
        </div> : loadingNote && <p className="detail-note detail-album-status" role="status">正在加载正文…</p>}
        {note && <NotePreview text={note} />}
        {similar.length > 0 && <section className="detail-similar" aria-label="相似灵感推荐">
          <div className="detail-similar-head">
            <h3>相似灵感推荐</h3>
            {onPlay && <button type="button" className="text-button" onClick={() => onPlay(image)}>在随心选连刷</button>}
          </div>
          <ul className="detail-similar-grid">
            {similar.map(card => {
              const cardLabels = readPhotoVision(card.image, vision);
              const badge = cardLabels?.usable
                ? [cardLabels.colors[0], cardLabels.luster[0] || cardLabels.craft[0]].filter(Boolean).join(' · ')
                : card.nail.taxonomy.styles[0];
              return <li key={card.clusterKey} className="detail-similar-card">
                <div className="detail-similar-visual">
                  <Photo image={card.image} preferPreview alt={card.nail.title} priority="low" />
                  {onWishPhoto && isPhotoWished && <WishButton className="card-heart"
                    wished={isPhotoWished(card.nail, card.image)} target={card.nail.title}
                    onClick={() => onWishPhoto(card.nail, card.image)} />}
                </div>
                <div className="detail-similar-caption">
                  <button type="button" className="detail-similar-open" aria-label={`查看相似款式 · ${card.nail.title}`}
                    onClick={() => {
                      carousel.current?.closest('.dialog-inner')?.scrollTo({ top: 0 });
                      onSelectSimilar?.(card.nail, card.image);
                    }}>
                    {card.nail.title}
                  </button>
                  {badge && <span className="detail-similar-badge">{badge}</span>}
                </div>
              </li>;
            })}
          </ul>
        </section>}
      </footer>
    </article>
  </Dialog>
    {activePanel && <ToolBoundary key={activePanel} onClose={() => onPanelChange()}>
      <Suspense fallback={<ToolLoading onClose={() => onPanelChange()} />}>
        {activePanel === 'designs' && <DesignDrawer nail={nail} cards={designs} current={image} loading={loadingAlbum}
          onClose={() => onPanelChange()} onChoose={showDesign} isWished={isWished} onWish={onWish} notice={notice} />}
      </Suspense>
    </ToolBoundary>}
  </>;
}
