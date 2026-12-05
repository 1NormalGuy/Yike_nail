import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent } from 'react';
import { Maximize2, Minimize2, Play } from 'lucide-react';
import { wishedByStudio, type Dimension, type Nail, type NailImage } from './data';
import { Arrow, CloseButton, Dialog, NoteTags, Palette, Photo, SourceLink, Thumbnails, WishButton } from './ui';

interface ImagePointer {
  x: number;
  y: number;
  startX: number;
  startY: number;
}

export function Detail({ nail, startImage, isWished, onClose, onWish, onPlay, onTag }: {
  nail: Nail; startImage: NailImage; isWished: (image: NailImage) => boolean;
  onClose: () => void; onWish: (image: NailImage) => void; onPlay: (image: NailImage) => void;
  onTag: (key: Dimension, tag: string) => void;
}) {
  const [index, setIndex] = useState(() => Math.max(0, nail.images.indexOf(startImage)));
  const [zoom, setZoom] = useState(1);
  const [origin, setOrigin] = useState('50% 50%');
  const carousel = useRef<HTMLDivElement>(null);
  const currentIndex = useRef(index);
  const pointers = useRef(new Map<number, ImagePointer>());
  const pinch = useRef<{ distance: number; scale: number }>(undefined);
  const skipClick = useRef(false);
  currentIndex.current = index;

  function resetZoom() {
    setZoom(1);
    setOrigin('50% 50%');
  }

  function choose(next: number) {
    const track = carousel.current;
    if (!track) return;
    const target = Math.max(0, Math.min(nail.images.length - 1, next));
    const smooth = Math.abs(target - currentIndex.current) === 1 && !matchMedia('(prefers-reduced-motion: reduce)').matches;
    resetZoom();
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
  }, []);

  useLayoutEffect(() => {
    const track = carousel.current;
    const button = track?.children[index];
    if (track?.contains(document.activeElement) && button instanceof HTMLButtonElement) {
      button.focus({ preventScroll: true });
    }
  }, [index]);

  useEffect(() => {
    function keys(event: KeyboardEvent) {
      if (!event.metaKey && !event.ctrlKey && !event.altKey && (event.key === 'ArrowLeft' || event.key === 'ArrowRight')) {
        event.preventDefault();
        choose(currentIndex.current + (event.key === 'ArrowRight' ? 1 : -1));
      }
    }
    window.addEventListener('keydown', keys);
    return () => window.removeEventListener('keydown', keys);
  }, [nail.images.length]);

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
  const ZoomIcon = zoom > 1 ? Minimize2 : Maximize2;
  return <Dialog title={nail.title} onClose={() => zoom > 1 ? resetZoom() : onClose()} className="detail-dialog">
    <div className="detail-dismiss"><CloseButton onClose={onClose} /></div>
    <div className="detail-layout">
      <div className="detail-media">
        <div className="detail-frame">
          <div className="detail-carousel" ref={carousel} data-zoomed={zoom > 1} aria-label="美甲图片"
            onDragStart={event => event.preventDefault()}
            onScroll={event => {
              const { scrollLeft, clientWidth } = event.currentTarget;
              if (!clientWidth) return;
              const next = Math.max(0, Math.min(nail.images.length - 1, Math.round(scrollLeft / clientWidth)));
              if (next !== currentIndex.current) {
                currentIndex.current = next;
                setIndex(next);
                resetZoom();
              }
            }}>
            {nail.images.map((photo, step) => {
              const selected = step === index;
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
                  <Photo image={photo} alt={`${nail.title}，第 ${step + 1} 张`} eager={Math.abs(step - index) < 2} />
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
        <Thumbnails images={nail.images} index={index} onChoose={choose} />
        <div className="detail-image-tools">
          <span className="mono muted" aria-live="polite">{index + 1} / {nail.images.length}</span>
          <WishButton wished={isWished(image)} locked={wishedByStudio(nail, image)} label onClick={() => onWish(image)} />
          <SourceLink href={nail.sourceUrl} />
        </div>
      </div>
      <div className="detail-info">
        <header>
          {(nail.authorName || nail.sourceType === 'video_cover') && <p className="muted detail-source">
            {[nail.authorName, nail.sourceType === 'video_cover' ? '视频封面' : ''].filter(Boolean).join(' · ')}
          </p>}
          <h2>{nail.title}</h2>
        </header>
        {nail.noteText && <p className="note-text">{nail.noteText}</p>}
        <NoteTags nail={nail} onTag={onTag} />
        <div className="detail-palette"><h3>主色色板</h3><Palette colors={nail.palette} interactive /></div>
        <div className="detail-actions">
          <button type="button" className="button primary" onClick={() => onPlay(image)}><Play size={16} />从这张开始随心选</button>
        </div>
      </div>
    </div>
  </Dialog>;
}
