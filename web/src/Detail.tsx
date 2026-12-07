import { useEffect, useEffectEvent, useId, useLayoutEffect, useRef, useState, type PointerEvent } from 'react';
import { Maximize2, Minimize2, Play } from 'lucide-react';
import { dimensions, imageId, wishedByStudio, type Nail, type NailImage } from './data';
import type { VisionIndex } from './recommend';
import { Arrow, CloseButton, Dialog, Palette, Photo, SourceLink, Thumbnails, WishButton } from './ui';

interface ImagePointer {
  x: number;
  y: number;
  startX: number;
  startY: number;
}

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
    <div id={id} className="detail-note-preview" data-expanded={expanded}>
      <p className="note-text" ref={paragraph}>{text}</p>
    </div>
    {long && <button type="button" className="text-button" aria-controls={id} aria-expanded={expanded}
      onClick={() => setExpanded(!expanded)}>{expanded ? '收起正文' : '展开全部'}</button>}
  </div>;
}

export function Detail({ nail, startImage, vision, loadingAlbum, onRetryAlbum, isWished, onClose, onWish, onPlay, onImageChange }: {
  nail: Nail; startImage: NailImage; isWished: (image: NailImage) => boolean;
  vision?: VisionIndex; loadingAlbum: boolean; onRetryAlbum?: () => void;
  onClose: () => void; onWish: (image: NailImage) => void; onPlay?: (image: NailImage) => void;
  onImageChange: (image: NailImage) => void;
}) {
  const [selectedId, setSelectedId] = useState(() => imageId(startImage));
  const index = Math.max(0, nail.images.findIndex(image => imageId(image) === selectedId));
  const [hydrated, setHydrated] = useState(false);
  const [zoom, setZoom] = useState(1);
  const [origin, setOrigin] = useState('50% 50%');
  const carousel = useRef<HTMLDivElement>(null);
  const currentIndex = useRef(index);
  const pointers = useRef(new Map<number, ImagePointer>());
  const pinch = useRef<{ distance: number; scale: number }>(undefined);
  const skipClick = useRef(false);
  const imageChange = useRef<{ timer: number; image: NailImage } | undefined>(undefined);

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

  useEffect(() => () => window.clearTimeout(imageChange.current?.timer), []);

  function resetZoom() {
    setZoom(1);
    setOrigin('50% 50%');
  }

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
    resetZoom();
    window.clearTimeout(imageChange.current?.timer);
    imageChange.current = { timer: window.setTimeout(flushImageChange, 180), image };
  }

  function close() {
    flushImageChange();
    onClose();
  }

  function choose(next: number) {
    const track = carousel.current;
    if (!track) return;
    const target = Math.max(0, Math.min(nail.images.length - 1, next));
    const smooth = Math.abs(target - currentIndex.current) === 1 && !matchMedia('(prefers-reduced-motion: reduce)').matches;
    resetZoom();
    if (!smooth) select(target);
    track.scrollTo({ left: target * track.clientWidth, behavior: smooth ? 'smooth' : 'instant' });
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

  function beginPointer(event: PointerEvent<HTMLButtonElement>) {
    if (event.button !== 0) return;
    if (!pointers.current.size) skipClick.current = false;
    const { clientX: x, clientY: y } = event;
    pointers.current.set(event.pointerId, { x, y, startX: x, startY: y });
    if (event.pointerType === 'mouse') event.currentTarget.setPointerCapture(event.pointerId);
    const [a, b] = pointers.current.values();
    if (a && b && !pinch.current) {
      pinch.current = { distance: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)), scale: zoom };
      skipClick.current = true;
    }
  }

  function endPointer(event: PointerEvent<HTMLButtonElement>) {
    pointers.current.delete(event.pointerId);
    if (pointers.current.size < 2) pinch.current = undefined;
  }

  function pointerMove(event: PointerEvent<HTMLButtonElement>) {
    const pointer = pointers.current.get(event.pointerId);
    if (pointer) {
      pointer.x = event.clientX;
      pointer.y = event.clientY;
      if (Math.hypot(pointer.x - pointer.startX, pointer.y - pointer.startY) > 8) skipClick.current = true;
    }
    const [a, b] = pointers.current.values();
    if (zoom === 1 && !pinch.current) return;
    const bounds = event.currentTarget.getBoundingClientRect();
    if (a && b && pinch.current) {
      const distance = Math.hypot(a.x - b.x, a.y - b.y);
      setZoom(Math.min(4, Math.max(1, pinch.current.scale * distance / pinch.current.distance)));
      setOrigin(`${100 * ((a.x + b.x) / 2 - bounds.left) / bounds.width}% ${100 * ((a.y + b.y) / 2 - bounds.top) / bounds.height}%`);
    } else if (zoom > 1 && (event.pointerType === 'mouse' || pointer)) {
      setOrigin(`${100 * (event.clientX - bounds.left) / bounds.width}% ${100 * (event.clientY - bounds.top) / bounds.height}%`);
    }
  }

  const image = nail.images[index];
  const record = vision?.items[imageId(image)];
  const visualTags = record && vision ? [
    vision.vocab.colors[record.pc], record.sc > 0 ? vision.vocab.colors[record.sc] : '',
    vision.vocab.luster[record.lf[0]], vision.vocab.shape[record.ns],
    ...record.cr.slice(0, 2).map(craft => vision.vocab.craft[craft]), vision.vocab.vibe[record.vb[0]],
  ] : [];
  const tags = [...new Set([...dimensions.flatMap(key => nail.taxonomy[key].slice(0, 2)), ...visualTags].filter(Boolean))];
  const note = nail.noteText.replace(/#[^#\s]+\[话题\]#?/g, '').trim();
  const ZoomIcon = zoom > 1 ? Minimize2 : Maximize2;
  return <Dialog title={nail.title} onClose={() => zoom > 1 ? resetZoom() : close()} onEdgeBack={close}
    top={<div className="status-bar-veil detail-status-bar-veil" aria-hidden="true" />}
    onEnterEnd={() => setHydrated(true)} className={`detail-dialog${hydrated ? '' : ' detail-opening'}`}>
    <div className="detail-dismiss"><CloseButton onClose={close} /></div>
    <article>
      <div className="detail-media">
        <div className="detail-frame">
          <div className="detail-carousel" ref={carousel} data-zoomed={zoom > 1} aria-label="美甲图片"
            onDragStart={event => event.preventDefault()}
            onScroll={event => {
              const { scrollLeft, clientWidth } = event.currentTarget;
              if (!clientWidth) return;
              select(Math.max(0, Math.min(nail.images.length - 1, Math.round(scrollLeft / clientWidth))));
            }}>
            {nail.images.map((photo, step) => {
              const selected = step === index;
              const showPhoto = selected || (hydrated && Math.abs(step - index) === 1);
              return <button type="button" className="zoom-frame" key={photo.src} tabIndex={selected ? 0 : -1}
                aria-hidden={!selected} data-zoomed={selected && zoom > 1}
                aria-label={selected && zoom > 1 ? '退出放大' : `放大美甲图片，第 ${step + 1} 张`}
                onPointerDown={beginPointer} onPointerMove={pointerMove} onPointerUp={endPointer} onPointerCancel={endPointer}
                onClick={event => {
                  if (event.detail && skipClick.current) { skipClick.current = false; return; }
                  if (!selected) return;
                  if (zoom > 1) resetZoom();
                  else setZoom(2);
                }}>
                <div className="zoom-image" style={selected && zoom > 1 ? { transform: `scale(${zoom})`, transformOrigin: origin } : undefined}>
                  {showPhoto && <Photo image={photo} alt={`${nail.title}，第 ${step + 1} 张`} eager priority={selected ? 'high' : 'low'} />}
                </div>
              </button>;
            })}
          </div>
          <span className="zoom-indicator" aria-hidden="true"><ZoomIcon size={18} /></span>
          {nail.images.length > 1 && zoom === 1 && <>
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
          <WishButton wished={isWished(image)} locked={wishedByStudio(nail, image)} label onClick={() => onWish(image)} />
          <SourceLink href={nail.sourceUrl} />
        </div>
      </div>
      <footer className="detail-footer">
        <h2>{nail.title}</h2>
        {onPlay && <button type="button" className="button primary" onClick={() => onPlay(image)}><Play size={16} />从这张开始随心选</button>}
        {tags.length > 0 && <ul className="detail-tags" aria-label="款式标签">{tags.map(tag => <li key={tag}>{tag}</li>)}</ul>}
        {nail.palette.length > 0 && <div className="detail-palette"><Palette colors={nail.palette} interactive /></div>}
        {note && <NotePreview text={note} />}
      </footer>
    </article>
  </Dialog>;
}
