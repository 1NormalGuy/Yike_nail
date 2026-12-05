import { useEffect, useRef, useState, type PointerEvent } from 'react';
import { Maximize2, Minimize2, Play } from 'lucide-react';
import { wishedByStudio, type Dimension, type Nail, type NailImage } from './data';
import { Arrow, CloseButton, Dialog, NoteTags, Palette, Photo, SourceLink, Thumbnails, WishButton } from './ui';

export function Detail({ nail, startImage, isWished, onClose, onWish, onPlay, onTag }: {
  nail: Nail; startImage: NailImage; isWished: (image: NailImage) => boolean;
  onClose: () => void; onWish: (image: NailImage) => void; onPlay: (image: NailImage) => void;
  onTag: (key: Dimension, tag: string) => void;
}) {
  const [index, setIndex] = useState(() => Math.max(0, nail.images.indexOf(startImage)));
  const [zoom, setZoom] = useState(1);
  const [origin, setOrigin] = useState('50% 50%');
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const pinch = useRef<{ distance: number; scale: number }>(undefined);
  const swipe = useRef<{ id: number; x: number; y: number }>(undefined);
  const skipClick = useRef(false);

  function choose(next: number) {
    setIndex(Math.max(0, Math.min(nail.images.length - 1, next)));
    setZoom(1);
    setOrigin('50% 50%');
  }

  useEffect(() => {
    function keys(event: KeyboardEvent) {
      if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
        event.preventDefault();
        setIndex(current => Math.max(0, Math.min(nail.images.length - 1, current + (event.key === 'ArrowRight' ? 1 : -1))));
        setZoom(1);
        setOrigin('50% 50%');
      }
    }
    window.addEventListener('keydown', keys);
    return () => window.removeEventListener('keydown', keys);
  }, [nail.images.length]);

  function endPointer(event: PointerEvent<HTMLButtonElement>) {
    pointers.current.delete(event.pointerId);
    const from = swipe.current;
    if (!from || from.id !== event.pointerId) return;
    swipe.current = undefined;
    if (event.type !== 'pointerup' || pinch.current || zoom > 1 || nail.images.length < 2) return;
    const x = event.clientX - from.x;
    const y = event.clientY - from.y;
    if (Math.abs(x) > 34 && Math.abs(x) > Math.abs(y)) {
      skipClick.current = true;
      choose(index + (x < 0 ? 1 : -1));
    }
  }

  function pointerMove(event: PointerEvent<HTMLButtonElement>) {
    if (pointers.current.has(event.pointerId)) {
      pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    }
    const bounds = event.currentTarget.getBoundingClientRect();
    const [a, b] = [...pointers.current.values()];
    if (a && b) {
      const distance = Math.hypot(a.x - b.x, a.y - b.y);
      pinch.current ??= { distance: Math.max(1, distance), scale: zoom };
      setZoom(Math.min(4, Math.max(1, pinch.current.scale * distance / pinch.current.distance)));
      setOrigin(`${100 * ((a.x + b.x) / 2 - bounds.left) / bounds.width}% ${100 * ((a.y + b.y) / 2 - bounds.top) / bounds.height}%`);
    } else if (zoom > 1 && (event.pointerType === 'mouse' || a)) {
      setOrigin(`${100 * (event.clientX - bounds.left) / bounds.width}% ${100 * (event.clientY - bounds.top) / bounds.height}%`);
    }
  }

  const image = nail.images[index];
  const ZoomIcon = zoom > 1 ? Minimize2 : Maximize2;
  return <Dialog title={nail.title} onClose={() => zoom > 1 ? setZoom(1) : onClose()} className="detail-dialog">
    <CloseButton onClose={onClose} />
    <div className="detail-media">
      <div className="detail-frame">
        <button type="button" className="zoom-frame" data-zoomed={zoom > 1} aria-label={zoom > 1 ? '退出放大' : '放大美甲图片'}
          onPointerDown={event => {
            if (!pointers.current.size) {
              pinch.current = undefined;
              skipClick.current = false;
              if (event.pointerType === 'touch') swipe.current = { id: event.pointerId, x: event.clientX, y: event.clientY };
            } else swipe.current = undefined;
            event.currentTarget.setPointerCapture(event.pointerId);
            pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
          }}
          onPointerUp={endPointer} onPointerCancel={endPointer} onPointerMove={pointerMove}
          onClick={() => {
            if (pinch.current || skipClick.current) {
              pinch.current = undefined;
              skipClick.current = false;
              return;
            }
            setZoom(current => current > 1 ? 1 : 2);
          }}>
          <div className="zoom-image" style={{ transform: `scale(${zoom})`, transformOrigin: origin }}>
            <Photo key={image.src} image={image} alt={`${nail.title}，第 ${index + 1} 张`} eager />
          </div>
          <span className="zoom-indicator"><ZoomIcon size={18} /></span>
        </button>
        {nail.images.length > 1 && zoom === 1 && <>
          <Arrow direction="left" onClick={() => choose(index - 1)} disabled={index === 0} />
          <Arrow direction="right" onClick={() => choose(index + 1)} disabled={index === nail.images.length - 1} />
        </>}
      </div>
      <Thumbnails images={nail.images} index={index} onChoose={choose} />
      <div className="detail-image-tools">
        <span className="mono muted">{index + 1} / {nail.images.length}</span>
        <WishButton wished={isWished(image)} locked={wishedByStudio(nail, image)} label onClick={() => onWish(image)} />
        <SourceLink href={nail.sourceUrl} />
      </div>
    </div>
    <div className="detail-info">
      <header>
        <p className="muted detail-source">{nail.authorName}
          {nail.sourceType === 'video_cover' && ' · 视频封面'}</p>
        <h2>{nail.title}</h2>
      </header>
      {nail.noteText && <p className="note-text">{nail.noteText}</p>}
      <NoteTags nail={nail} onTag={onTag} />
      <div className="detail-palette"><h3>主色色板</h3><Palette colors={nail.palette} interactive /></div>
      <div className="detail-actions">
        <button type="button" className="button primary" onClick={() => onPlay(image)}><Play size={16} />从这张开始随心选</button>
      </div>
    </div>
  </Dialog>;
}
