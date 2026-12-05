import { useEffect, useRef, useState, type CSSProperties, type PointerEvent, type WheelEvent } from 'react';
import { ChevronDown, ChevronLeft, ChevronRight, ChevronUp, Heart, Pause, Play } from 'lucide-react';
import { imageId, photoAsset, wishedByStudio, wishKey, type Nail, type NailImage, type NailSelection } from './data';
import { Dialog, EmptyArt, ModeDock, NoteTags, Palette, Photo, SourceLink, Thumbnails, WishButton } from './ui';

const PLAY_TIME = 3500;

export function Feed({ entries, startId, startImage, wishes, notice, onWish, onClose, onFilter }: {
  entries: NailSelection[]; startId: string; startImage: string; wishes: Set<string>; notice: string;
  onWish: (nail: Nail, image: NailImage) => void; onClose: () => void; onFilter: () => void;
}) {
  const [position, setPosition] = useState({ id: startId, index: 0 });
  const [slide, setSlide] = useState({ id: startId, image: startImage, index: 0, revision: 0 });
  const [paused, setPaused] = useState(() => window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  const [holding, setHolding] = useState(false);
  const [completedImage, setCompletedImage] = useState('');
  const [end, setEnd] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [showPalette, setShowPalette] = useState(false);
  const [heart, setHeart] = useState(0);
  const stage = useRef<HTMLDivElement>(null);
  const progress = useRef<HTMLSpanElement>(null);
  const elapsed = useRef(0);
  const start = useRef<{ x: number; y: number; time: number; pointer: number }>(undefined);
  const tap = useRef<number>(undefined);
  const wheel = useRef({ amount: 0, time: 0 });
  const exact = entries.findIndex(entry => entry.nail.id === position.id);
  const index = exact >= 0 ? exact : Math.max(0, Math.min(entries.length - 1, position.index));
  const nail = entries[index]?.nail;
  const images = entries[index]?.images;
  const count = images?.length ?? 0;
  const exactPicture = images?.findIndex(item => imageId(item) === slide.image) ?? -1;
  const picture = nail?.id !== slide.id ? 0 : exactPicture >= 0 ? exactPicture : Math.max(0, Math.min(slide.index, count - 1));
  const image = images?.[picture];
  const currentImage = nail && image ? wishKey(nail, image) : '';
  const finished = Boolean(currentImage && completedImage === currentImage);
  const locked = Boolean(nail && image && wishedByStudio(nail, image));
  const wished = locked || Boolean(nail && image && wishes.has(wishKey(nail, image)));

  useEffect(() => {
    const focus = window.requestAnimationFrame(() => stage.current?.focus({ preventScroll: true }));
    return () => {
      window.cancelAnimationFrame(focus);
      window.clearTimeout(tap.current);
    };
  }, []);

  useEffect(() => {
    for (const neighbor of entries.slice(Math.max(0, index - 1), index + 3)) {
      for (const media of neighbor.images) {
        if (media.src !== image?.src) new Image().src = photoAsset(media);
      }
    }
  }, [entries, index, image?.src]);

  useEffect(() => {
    elapsed.current = 0;
    if (progress.current) progress.current.style.transform = 'scaleX(0)';
  }, [image?.src, slide.revision]);

  useEffect(() => {
    if (!nail || !images || count < 2 || paused || holding || end || finished) return;
    const next = images[picture + 1];
    let previous: number | undefined;
    let frame: number;
    function tick(timestamp: number) {
      if (previous !== undefined) elapsed.current += Math.min(100, timestamp - previous);
      previous = timestamp;
      const fraction = Math.min(1, elapsed.current / PLAY_TIME);
      if (progress.current) progress.current.style.transform = `scaleX(${fraction})`;
      if (fraction < 1) frame = window.requestAnimationFrame(tick);
      else if (next) setSlide({ id: nail!.id, image: imageId(next), index: picture + 1, revision: slide.revision + 1 });
      else setCompletedImage(currentImage);
    }
    frame = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(frame);
  }, [nail, images, count, picture, paused, holding, end, finished, currentImage, slide.revision]);

  useEffect(() => {
    if (!heart) return;
    const timeout = window.setTimeout(() => setHeart(0), 540);
    return () => window.clearTimeout(timeout);
  }, [heart]);

  function jump(next: number) {
    if (next < 0) return;
    if (next >= entries.length) { setEnd(true); return; }
    window.clearTimeout(tap.current);
    tap.current = undefined;
    setHolding(false);
    const id = entries[next].nail.id;
    setPosition({ id, index: next });
    setSlide(current => ({ id, image: '', index: 0, revision: current.revision + 1 }));
    setCompletedImage('');
    setEnd(false);
    setExpanded(false);
    setShowPalette(false);
    setHeart(0);
  }

  function choose(next: number) {
    const selected = images?.[next];
    if (!nail || !selected) return;
    setSlide(current => ({ id: nail.id, image: imageId(selected), index: next, revision: current.revision + 1 }));
    setCompletedImage('');
  }

  function like() {
    if (!nail || !image) return;
    if (!wished) { onWish(nail, image); setHeart(Date.now()); }
    else setHeart(Date.now());
  }

  function release(event: PointerEvent<HTMLDivElement>) {
    const from = start.current;
    if (!from || event.pointerId !== from.pointer) return;
    start.current = undefined;
    const x = event.clientX - from.x;
    const y = event.clientY - from.y;
    if (Math.abs(y) > 38 && Math.abs(y) > Math.abs(x)) { setHolding(false); jump(index + (y < 0 ? 1 : -1)); return; }
    if (Math.abs(x) > 34) { setHolding(false); choose(picture + (x < 0 ? 1 : -1)); return; }
    if (event.timeStamp - from.time > 220) { setHolding(false); return; }
    if (tap.current !== undefined) {
      window.clearTimeout(tap.current);
      tap.current = undefined;
      setHolding(false);
      like();
      return;
    }
    const bounds = event.currentTarget.getBoundingClientRect();
    const direction = event.clientX - bounds.left < bounds.width / 2 ? -1 : 1;
    tap.current = window.setTimeout(() => { tap.current = undefined; setHolding(false); choose(picture + direction); }, 230);
  }

  function scrollStage(event: WheelEvent<HTMLDivElement>) {
    const now = performance.now();
    if (now - wheel.current.time < 420 || end) return;
    wheel.current.amount += event.deltaMode === 1 ? event.deltaY * 16 : event.deltaY;
    if (Math.abs(wheel.current.amount) < 32) return;
    jump(index + (wheel.current.amount > 0 ? 1 : -1));
    wheel.current = { time: now, amount: 0 };
  }

  const PauseIcon = paused || finished ? Play : Pause;
  return <Dialog title="随心选" className="feed-dialog" onClose={onClose}>
    <div className="feed-page" onKeyDown={event => {
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      if (event.key === 'ArrowUp') { event.preventDefault(); jump(index - 1); }
      if (event.key === 'ArrowDown') { event.preventDefault(); jump(index + 1); }
      if (event.key === 'ArrowLeft') { event.preventDefault(); choose(picture - 1); }
      if (event.key === 'ArrowRight') { event.preventDefault(); choose(picture + 1); }
      if (event.key === ' ' && !(event.target instanceof Element && event.target.closest('button, a'))) {
        event.preventDefault();
        setPaused(value => !value);
      }
      if (event.key.toLowerCase() === 'l' && !event.repeat) like();
    }}>
      <header className="feed-header">
        <span className="feed-brand">Yike Nail</span>
      </header>
      <div className="sr-only" role="status">{nail ? `第 ${index + 1} 款，共 ${entries.length} 款` : '当前没有可浏览的美甲'}</div>
      {nail && images && image ? <div className="feed-layout">
        <div className="feed-stage" onWheel={scrollStage}>
          <div className={`stage-picture ${paused || holding ? 'animation-paused' : ''}`} ref={stage} tabIndex={0}
            data-wide={image.width / image.height >= 0.8}
            style={{ '--stage-photo': `url("${photoAsset(image)}")` } as CSSProperties}
            aria-label="美甲画面，方向键切换图片或款式"
            onPointerDown={event => {
              if (start.current || event.button !== 0) return;
              event.currentTarget.setPointerCapture(event.pointerId);
              start.current = { x: event.clientX, y: event.clientY, time: event.timeStamp, pointer: event.pointerId };
              setHolding(true);
            }}
            onPointerUp={release}
            onContextMenu={event => event.preventDefault()}
            onPointerCancel={() => { start.current = undefined; setHolding(false); }}>
            <Photo key={image.src} image={image} alt={nail.title} eager />
          </div>
          {count > 1 && <div className="story-progress" aria-hidden="true">
            {images.map((media, step) => <span key={media.src} className={step < picture ? 'seen' : ''}>
              {step === picture && <span ref={progress} className="progress-fill" />}
            </span>)}
          </div>}
          <div className="stage-counter mono" aria-hidden="true">{index + 1} / {entries.length}</div>
          <div className="stage-heart-effect" aria-hidden="true">{heart > 0 && <Heart key={heart} fill="currentColor" size={82} />}</div>
          <div className="stage-rail">
            <WishButton wished={wished} locked={locked} onClick={() => onWish(nail, image)} />
            <SourceLink href={nail.sourceUrl} className="stage-source-link" iconOnly />
            <button className="icon-button stage-palette-toggle" type="button" aria-label="色板" aria-expanded={showPalette}
              onClick={() => setShowPalette(!showPalette)}><Palette colors={nail.palette} /></button>
            {count > 1 && <button className="icon-button" type="button" aria-label={paused || finished ? '播放图片' : '暂停图片'}
              onClick={() => { if (finished) choose(0); setPaused(!paused && !finished); }}><PauseIcon size={20} /></button>}
          </div>
          <section className="stage-caption">
            {showPalette && <div className="stage-palette"><h3>主色色板</h3><Palette colors={nail.palette} interactive /></div>}
            <div className="stage-caption-text">
              <h2>{nail.title}</h2>
              {nail.noteText && <>
                <p className={expanded ? 'note-text expanded' : 'note-text'}>{nail.noteText}</p>
                <button type="button" className="text-button" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
                  {expanded ? '收起正文' : '展开'}
                </button>
              </>}
              <NoteTags nail={nail} />
            </div>
          </section>
          {end && <div className="feed-end">
            <h2>已经看完当前筛选下的全部美甲</h2>
            <button className="button primary" type="button" onClick={() => jump(0)}>回到第一款</button>
            <button className="button" type="button" onClick={onFilter}>调整筛选</button>
          </div>}
        </div>
        <aside className="feed-info">
          <div className="feed-note-scroll">
            <p className="feed-byline">{nail.authorName}
              {nail.sourceType === 'video_cover' ? ' · 视频封面' : ''}</p>
            <h2>{nail.title}</h2>
            <Thumbnails images={images} index={picture} onChoose={choose} />
            {nail.noteText && <p className="note-text">{nail.noteText}</p>}
            <NoteTags nail={nail} />
            <h3>主色色板</h3><Palette colors={nail.palette} interactive />
            <SourceLink href={nail.sourceUrl} />
          </div>
        </aside>
        <div className="feed-controls" aria-label="切换款式和图片">
          <button className="icon-button" type="button" title="上一款" aria-label="上一款" onClick={() => jump(index - 1)} disabled={index === 0}><ChevronUp size={19} /></button>
          <button className="icon-button" type="button" title="下一款" aria-label="下一款" onClick={() => jump(index + 1)}><ChevronDown size={19} /></button>
          {count > 1 && <>
            <button className="icon-button" type="button" title="上一张图" aria-label="上一张图" onClick={() => choose(picture - 1)} disabled={picture === 0}><ChevronLeft size={19} /></button>
            <button className="icon-button" type="button" title="下一张图" aria-label="下一张图" onClick={() => choose(picture + 1)} disabled={picture + 1 === count}><ChevronRight size={19} /></button>
          </>}
          <span className="feed-keys"><kbd>↑</kbd><kbd>↓</kbd> 切款 <kbd>←</kbd><kbd>→</kbd> 翻图 <kbd>空格</kbd> 播放 / 暂停 <kbd>L</kbd> 想做</span>
        </div>
      </div> : <div className="feed-empty empty">
        <EmptyArt /><h2>当前筛选下没有美甲</h2>
        <button className="button" type="button" onClick={onFilter}>调整筛选</button>
      </div>}
      <ModeDock playing onChange={onClose} />
      <div className="toast-region" role="status">{notice && <div className="toast">{notice}</div>}</div>
    </div>
  </Dialog>;
}
