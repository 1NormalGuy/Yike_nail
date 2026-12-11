import { lazy, Suspense, useCallback, useEffect, useEffectEvent, useId, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Grid2X2, Maximize2, Minimize2, Play, Share2, Sparkles } from 'lucide-react';
import { dimensions, feedPhotoAsset, imageId, photoAsset, type Dimension, type Nail, type NailImage } from './data';
import type { DetailPanel } from './DetailFeatures';
import { useDetailZoom } from './detailZoom';
import { photoPalette, readPhotoVision } from './photoVision';
import { buildClusterCandidates, similarClusters, type VisionIndex } from './recommend';
import { IconSwap, Arrow, CloseButton, Dialog, Palette, Photo, SourceLink, Thumbnails, ToolBoundary, ToolLoading, warmPhoto, WishButton } from './ui';
import './detail.css';

export type DetailTag = { label: string; dimension?: Dimension | 'colors' };
export type { DetailPanel } from './DetailFeatures';

const DesignDrawer = lazy(() => import('./DetailFeatures').then(module => ({ default: module.DesignDrawer })));

function NotePreview({ text }: { text: string }) {
  const id = useId();
  const previewRef = useRef<HTMLDivElement>(null);
  const paragraph = useRef<HTMLParagraphElement>(null);
  const [expanded, setExpanded] = useState(false);
  const [settled, setSettled] = useState(false);
  const [ready, setReady] = useState(false);
  const [heights, setHeights] = useState<{ collapsed: number; full: number }>();

  useLayoutEffect(() => {
    const element = paragraph.current;
    if (!element) return;
    const measure = () => {
      const line = Number.parseFloat(getComputedStyle(element).lineHeight) || 23.8;
      const collapsed = Math.ceil(3 * line);
      const full = Math.ceil(element.scrollHeight);
      setHeights(full > collapsed + 1 ? { collapsed, full } : undefined);
    };
    measure();
    const frame = window.requestAnimationFrame(() => setReady(true));
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => {
      window.cancelAnimationFrame(frame);
      observer.disconnect();
    };
  }, [text]);

  const long = Boolean(heights);
  const style = heights
    ? { maxHeight: expanded ? (settled ? 'none' : `${heights.full}px`) : `${heights.collapsed}px` }
    : undefined;

  return <div className="detail-note">
    <div id={id} ref={previewRef} className="detail-note-preview" data-expanded={expanded} data-long={long}
      data-ready={ready || undefined} style={style}
      onTransitionEnd={event => {
        if (event.target === event.currentTarget && event.propertyName === 'max-height' && expanded) setSettled(true);
      }}>
      <p className="note-text" ref={paragraph}>{text}</p>
    </div>
    {long && <button type="button" className="text-button" aria-controls={id} aria-expanded={expanded}
      onClick={() => {
        const preview = previewRef.current;
        if (preview && heights) {
          const liveHeight = Math.ceil(preview.getBoundingClientRect().height);
          if (expanded && settled) {
            preview.style.maxHeight = `${heights.full}px`;
            void preview.offsetHeight;
          } else if (liveHeight > 0) {
            preview.style.maxHeight = `${liveHeight}px`;
            void preview.offsetHeight;
          }
        }
        setReady(true);
        setSettled(false);
        setExpanded(!expanded);
      }}>{expanded ? '收起正文' : '展开全部'}</button>}
  </div>;
}

interface DetailProps {
  nail: Nail; startImage: NailImage; isWished: (image: NailImage) => boolean;
  isPhotoWished?: (nail: Nail, image: NailImage) => boolean;
  vision?: VisionIndex; libraryItems?: Nail[]; loadingAlbum: boolean; onRetryAlbum?: () => void; loadingNote?: boolean; onRetryNote?: () => void;
  onClose: () => void; onWish: (image: NailImage) => void; onWishPhoto?: (nail: Nail, image: NailImage) => void;
  onSelectSimilar?: (nail: Nail, image: NailImage) => void;
  onPlay?: (image: NailImage) => void;
  onTag?: (tag: DetailTag) => void; onImageChange: (image: NailImage) => void; notice?: ReactNode;
  panel?: DetailPanel; onPanelChange: (panel?: DetailPanel, selected?: NailImage) => void;
}

export function Detail(props: DetailProps) {
  const { nail, startImage, loadingAlbum, isWished, onClose, onWish, onPanelChange, notice, panel: activePanel } = props;
  const [dialogEntered, setDialogEntered] = useState(false);
  const [shareCopied, setShareCopied] = useState(false);
  const [selectedForDrawer, setSelectedForDrawer] = useState(startImage);
  const [swapHandoff, setSwapHandoff] = useState<{ key: string; fromSrc: string; keyboard: boolean }>();
  const closeRef = useRef(onClose);
  const zoomedRef = useRef(false);
  const resetZoomRef = useRef<() => void>(() => {});
  const dialogProbe = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let active = true;
    const timer = window.setTimeout(() => {
      const animations = dialogProbe.current?.closest('.dialog-inner')?.getAnimations() ?? [];
      void Promise.allSettled(animations.map(animation => animation.finished)).then(() => {
        if (active) setDialogEntered(true);
      });
    }, 220);
    return () => { active = false; window.clearTimeout(timer); };
  }, []);

  const designs = useMemo(() => {
    if (!props.vision || nail.images.length < 2) return [];
    return buildClusterCandidates([nail], props.vision).filter(card => card.vision && card.vision.cid >= 0);
  }, [nail, props.vision]);

  return <><Dialog title={nail.title}
    onClose={() => closeRef.current()}
    canDismiss={source => {
      if (source === 'dismiss' && zoomedRef.current) {
        resetZoomRef.current();
        return false;
      }
      return true;
    }}
    onEdgeBack={() => closeRef.current()}
    top={<>
      <div className="status-bar-veil detail-status-bar-veil" aria-hidden="true" />
      <div className="detail-dismiss"><CloseButton onClose={() => closeRef.current()} /></div>
      {shareCopied && <div className="toast-region detail-share-toast" role="status"><div className="toast">已复制款式链接</div></div>}
      {!activePanel && notice}
    </>}
    onEnterEnd={() => setDialogEntered(true)} className={`detail-dialog${dialogEntered ? '' : ' detail-opening'}`}>
    <div ref={dialogProbe} style={{ display: 'none' }} aria-hidden="true" />
    <DetailBody key={nail.id} {...props} designs={designs} hydrated={dialogEntered}
      swapHandoff={swapHandoff} onPrepareSwap={setSwapHandoff}
      onShareCopiedChange={setShareCopied}
      onCurrentImageChange={setSelectedForDrawer}
      onRegisterControls={(closeAction, isZoomed, resetZoom) => {
        closeRef.current = closeAction;
        zoomedRef.current = isZoomed;
        resetZoomRef.current = resetZoom;
      }} />
  </Dialog>
    {activePanel && <ToolBoundary key={activePanel} onClose={() => onPanelChange()}>
      <Suspense fallback={<ToolLoading onClose={() => onPanelChange()} />}>
        {activePanel === 'designs' && <DesignDrawer nail={nail} cards={designs} current={selectedForDrawer} loading={loadingAlbum}
          onClose={() => onPanelChange()} onChoose={photo => {
            onPanelChange(undefined, photo);
          }} isWished={isWished} onWish={onWish} notice={notice} />}
      </Suspense>
    </ToolBoundary>}
  </>;
}

function DetailBody({ nail, startImage, vision, libraryItems, loadingAlbum, onRetryAlbum, loadingNote, onRetryNote,
  isWished, isPhotoWished, onClose, onWish, onWishPhoto, onSelectSimilar, onPlay, onTag, onImageChange,
  panel: activePanel, onPanelChange, designs, hydrated, swapHandoff, onPrepareSwap, onShareCopiedChange, onCurrentImageChange, onRegisterControls }: DetailProps & {
  designs: ReturnType<typeof buildClusterCandidates>;
  hydrated: boolean;
  swapHandoff?: { key: string; fromSrc: string; keyboard: boolean };
  onPrepareSwap: (meta: { key: string; fromSrc: string; keyboard: boolean }) => void;
  onShareCopiedChange: (copied: boolean) => void;
  onCurrentImageChange: (image: NailImage) => void;
  onRegisterControls: (closeAction: () => void, isZoomed: boolean, resetZoom: () => void) => void;
}) {
  const [swapping] = useState(() => hydrated);
  const [selectedId, setSelectedId] = useState(() => imageId(startImage));
  const index = Math.max(0, nail.images.findIndex(image => imageId(image) === selectedId));
  const image = nail.images[index];
  const [share, setShare] = useState<{ copied: boolean; url: string }>();
  const [outgoingSrc] = useState(() =>
    hydrated && !matchMedia('(prefers-reduced-motion: reduce)').matches && swapHandoff?.key === `${nail.id}:${imageId(startImage)}`
      ? swapHandoff.fromSrc
      : '');
  const [outgoingPhase, setOutgoingPhase] = useState<'holding' | 'fading' | 'done'>(() => outgoingSrc ? 'holding' : 'done');
  const articleRef = useRef<HTMLElement>(null);
  const carousel = useRef<HTMLDivElement>(null);
  const currentIndex = useRef(index);
  const imageChange = useRef<{ timer: number; image: NailImage } | undefined>(undefined);
  const zoom = useDetailZoom(carousel, image);
  const isZoomed = zoom.view.scale > 1;
  const startSwapFade = useCallback(() => {
    setOutgoingPhase(phase => phase === 'holding' ? 'fading' : phase);
  }, []);

  useLayoutEffect(() => { currentIndex.current = index; onCurrentImageChange(image); }, [index, image, onCurrentImageChange]);

  useLayoutEffect(() => {
    if (!swapping) return;
    const isKeyboard = Boolean(swapHandoff?.key === `${nail.id}:${imageId(startImage)}` && swapHandoff.keyboard);
    const target = isKeyboard
      ? carousel.current?.querySelector<HTMLElement>('.zoom-frame[tabindex="0"]') ?? articleRef.current
      : articleRef.current;
    if (target && (!document.activeElement || !document.activeElement.closest('.detail-dialog'))) {
      target.focus({ preventScroll: true });
    }
    // Run only once on swap mount for the incoming nail ID.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nail.id]);

  useLayoutEffect(() => {
    if (outgoingPhase !== 'holding') return;
    const previewUrl = feedPhotoAsset(image);
    const probe = new Image();
    probe.src = previewUrl;
    if (probe.complete && probe.naturalWidth > 0) {
      setOutgoingPhase('fading');
      return;
    }
    let active = true;
    probe.onload = () => { if (active) setOutgoingPhase(phase => phase === 'holding' ? 'fading' : phase); };
    const maxHoldTimer = window.setTimeout(() => {
      if (active) setOutgoingPhase(phase => phase === 'holding' ? 'fading' : phase);
    }, 4000);
    return () => {
      active = false;
      probe.onload = null;
      window.clearTimeout(maxHoldTimer);
    };
  }, [outgoingPhase, image]);

  useEffect(() => {
    if (outgoingPhase !== 'fading') return;
    const timer = window.setTimeout(() => setOutgoingPhase('done'), 220);
    return () => window.clearTimeout(timer);
  }, [outgoingPhase]);

  useEffect(() => {
    if (!hydrated) return;
    for (const offset of [2, -2]) {
      const target = nail.images[index + offset];
      if (target) warmPhoto(photoAsset(target));
    }
  }, [hydrated, index, nail.images]);

  useEffect(() => () => window.clearTimeout(imageChange.current?.timer), []);

  useEffect(() => {
    onShareCopiedChange(Boolean(share?.copied));
    if (!share?.copied) return;
    const timer = window.setTimeout(() => setShare(undefined), 2500);
    return () => window.clearTimeout(timer);
  }, [onShareCopiedChange, share]);

  function flushImageChange() {
    const pending = imageChange.current;
    if (!pending) return;
    window.clearTimeout(pending.timer);
    imageChange.current = undefined;
    onImageChange(pending.image);
  }

  function close() {
    flushImageChange();
    onClose();
  }

  useLayoutEffect(() => {
    onRegisterControls(close, isZoomed, zoom.reset);
  });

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

  const startId = imageId(startImage);
  const prevStartId = useRef(startId);
  useEffect(() => {
    if (prevStartId.current === startId) return;
    prevStartId.current = startId;
    if (startId === selectedId) return;
    const target = nail.images.findIndex(item => imageId(item) === startId);
    if (target >= 0) {
      choose(target, true);
      carousel.current?.closest('.dialog-inner')?.scrollTo({ top: 0 });
    }
  }, [startId, selectedId, nail.images]);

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
  const { x, y, scale, origin } = zoom.view;
  const imageTransform = origin ? `scale(${scale})` : `translate3d(${x}px, ${y}px, 0) scale(${scale})`;
  return <article ref={articleRef} tabIndex={-1} className={`detail-article${swapping ? ' is-swapping' : ''}`}>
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
                  underlay={previewUrl !== fullUrl ? previewUrl : undefined} priority={selected ? 'high' : 'low'}
                  onSettled={selected ? startSwapFade : undefined} />}
              </div>
            </button>;
          })}
        </div>
        {outgoingSrc && outgoingPhase !== 'done' && <img className="detail-swap-outgoing"
          data-fading={outgoingPhase === 'fading' || undefined}
          src={outgoingSrc} alt="" aria-hidden="true"
          onAnimationEnd={() => setOutgoingPhase('done')} />}
        <button type="button" className="icon-button zoom-indicator" aria-pressed={isZoomed}
          aria-label={isZoomed ? '缩小图片' : '放大图片'} onClick={() => zoom.toggle()}>
          <IconSwap second={isZoomed} firstIcon={<Maximize2 size={18} />} secondIcon={<Minimize2 size={18} />} />
        </button>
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
            const warmSimilar = () => {
              warmPhoto(feedPhotoAsset(card.image));
              warmPhoto(photoAsset(card.image));
            };
            return <li key={card.clusterKey} className="detail-similar-card"
              onPointerEnter={warmSimilar} onFocus={warmSimilar} onTouchStart={warmSimilar}>
              <div className="detail-similar-visual">
                <Photo image={card.image} preferPreview alt={card.nail.title} priority="low" />
                {onWishPhoto && isPhotoWished && <WishButton className="card-heart"
                  wished={isPhotoWished(card.nail, card.image)} target={card.nail.title}
                  onClick={() => onWishPhoto(card.nail, card.image)} />}
              </div>
              <div className="detail-similar-caption">
                <button type="button" className="detail-similar-open" aria-label={`查看相似款式 · ${card.nail.title}`}
                  onClick={event => {
                    const liveSrc = carousel.current?.querySelector<HTMLImageElement>('.zoom-frame[aria-hidden="false"] img')?.currentSrc
                      || feedPhotoAsset(image);
                    onPrepareSwap({
                      key: `${card.nail.id}:${imageId(card.image)}`,
                      fromSrc: liveSrc,
                      keyboard: event.detail === 0,
                    });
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
  </article>;
}
