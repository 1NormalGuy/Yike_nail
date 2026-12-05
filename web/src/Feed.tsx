import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { imageId, wishedByStudio, wishKey, type Nail, type NailImage, type NailSelection } from './data';
import { FeedCard } from './FeedCard';
import { Dialog, EmptyArt, ModeDock } from './ui';

function clampIndex(index: number, count: number) {
  return Math.max(0, Math.min(index, count - 1));
}

function scrollBehavior(): ScrollBehavior {
  return matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth';
}

function movePicture(track: HTMLElement, index: number) {
  track.scrollTo({ left: clampIndex(index, track.childElementCount) * track.clientWidth, behavior: scrollBehavior() });
}

function canScrollBody(target: EventTarget | null, direction: number) {
  const body = target instanceof Element ? target.closest<HTMLElement>('.feed-body') : null;
  return body && (direction < 0 ? body.scrollTop > 0 : body.scrollTop + body.clientHeight < body.scrollHeight - 1);
}

interface Gesture {
  pointer: number;
  x: number;
  y: number;
  time: number;
  track: HTMLElement;
  left: number;
  imageTap: boolean;
  axis?: 'horizontal' | 'vertical';
}

export function Feed({ entries, startId, startImage, wishes, notice, onWish, onClose, onFilter }: {
  entries: NailSelection[]; startId: string; startImage: string; wishes: Set<string>; notice: string;
  onWish: (nail: Nail, image: NailImage) => void; onClose: () => void; onFilter: () => void;
}) {
  const [position, setPosition] = useState({ id: startId, index: 0, end: false });
  const [slides, setSlides] = useState<Record<string, string>>(() => startId && startImage ? { [startId]: startImage } : {});
  const exact = entries.findIndex(({ nail }) => nail.id === position.id);
  const index = position.end ? entries.length : exact >= 0 ? exact : clampIndex(position.index, entries.length);
  const current = entries[index];
  const viewport = useRef<HTMLDivElement>(null);
  const indexRef = useRef(index);
  const gesture = useRef<Gesture>(undefined);
  const skipClick = useRef(false);
  const tap = useRef<{ track: HTMLElement; timeout: number }>(undefined);
  indexRef.current = index;

  function pictureIndex(entry: NailSelection) {
    return Math.max(0, entry.images.findIndex(image => imageId(image) === slides[entry.nail.id]));
  }

  const image = current?.images[pictureIndex(current)];
  const notePicture = current && image ? current.nail.images.indexOf(image) + 1 : 0;

  useLayoutEffect(() => {
    const view = viewport.current;
    if (!view) return;
    let height = 0;
    const align = () => {
      if (!view.clientHeight || view.clientHeight === height) return;
      height = view.clientHeight;
      view.scrollTop = height * indexRef.current;
      if (!view.dataset.ready) {
        view.dataset.ready = 'true';
        view.focus({ preventScroll: true });
      }
    };
    align();
    const observer = new ResizeObserver(align);
    observer.observe(view);
    return () => observer.disconnect();
  }, [entries]);

  useEffect(() => {
    const view = viewport.current;
    if (!view) return;
    let wheel = { time: -Infinity, horizontal: false, amount: 0, moved: false };
    function onWheel(event: WheelEvent) {
      if (!view || event.ctrlKey || event.metaKey || (!event.deltaX && !event.deltaY)) return;
      if (event.timeStamp - wheel.time > 140) {
        wheel = { time: event.timeStamp, horizontal: Math.abs(event.deltaX) > Math.abs(event.deltaY), amount: 0, moved: false };
      }
      wheel.time = event.timeStamp;
      const delta = wheel.horizontal ? event.deltaX : event.deltaY;
      if (!wheel.horizontal && !wheel.moved && canScrollBody(event.target, delta)) return;
      event.preventDefault();
      if (wheel.moved) return;
      const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? view.clientHeight : 1;
      wheel.amount += delta * unit;
      if (Math.abs(wheel.amount) < 28) return;
      wheel.moved = true;
      const direction = Math.sign(wheel.amount);
      if (wheel.horizontal) {
        const track = activeTrack();
        if (track?.clientWidth) movePicture(track, Math.round(track.scrollLeft / track.clientWidth) + direction);
      } else {
        const next = clampIndex(indexRef.current + direction, entries.length + 1);
        view.scrollTo({ top: next * view.clientHeight, behavior: scrollBehavior() });
      }
    }
    view.addEventListener('wheel', onWheel, { passive: false });
    return () => view.removeEventListener('wheel', onWheel);
  }, [entries.length]);

  useEffect(() => () => window.clearTimeout(tap.current?.timeout), []);

  function activeTrack() {
    return viewport.current?.querySelector<HTMLElement>('[data-active="true"] .feed-pictures');
  }

  function cancelTap() {
    window.clearTimeout(tap.current?.timeout);
    tap.current = undefined;
  }

  function updatePosition() {
    const view = viewport.current;
    if (!view?.clientHeight) return;
    const next = clampIndex(Math.round(view.scrollTop / view.clientHeight), entries.length + 1);
    if (next === indexRef.current) return;
    indexRef.current = next;
    cancelTap();
    setPosition({ id: entries[next]?.nail.id ?? '', index: next, end: next === entries.length });
  }

  function jump(next: number) {
    const view = viewport.current;
    if (!view) return;
    const destination = clampIndex(next, entries.length + 1);
    view.scrollTo({ top: destination * view.clientHeight,
      behavior: Math.abs(destination - index) <= 1 ? scrollBehavior() : 'instant' });
  }

  function like() {
    if (current && image && !wishedByStudio(current.nail, image) && !wishes.has(wishKey(current.nail, image))) {
      onWish(current.nail, image);
    }
  }

  function beginGesture(event: PointerEvent<HTMLDivElement>) {
    if (!event.isPrimary || event.button !== 0) return;
    skipClick.current = false;
    const track = activeTrack();
    if (!track) return;
    gesture.current = {
      pointer: event.pointerId, x: event.clientX, y: event.clientY, time: event.timeStamp,
      track, left: track.scrollLeft, imageTap: event.target instanceof Node && track.contains(event.target),
    };
  }

  function drag(event: PointerEvent<HTMLDivElement>) {
    const from = gesture.current;
    if (!from || from.pointer !== event.pointerId || from.axis === 'vertical') return;
    const dx = event.clientX - from.x;
    const dy = event.clientY - from.y;
    if (!from.axis) {
      const x = Math.abs(dx), y = Math.abs(dy);
      if (Math.max(x, y) < 9 || (Math.max(x, y) < 22 && x < y * 1.25 && y < x * 1.25)) return;
      cancelTap();
      from.axis = x > y ? 'horizontal' : 'vertical';
      skipClick.current = true;
      if (from.axis === 'vertical' || from.track.childElementCount < 2) return;
      from.left = from.track.scrollLeft;
      event.currentTarget.setPointerCapture(event.pointerId);
    }
    from.track.scrollLeft = from.left - dx;
  }

  function finishGesture(event: PointerEvent<HTMLDivElement>, canceled = false) {
    const from = gesture.current;
    if (!from || from.pointer !== event.pointerId) return;
    gesture.current = undefined;
    if (from.track !== activeTrack() || !from.track.clientWidth) return;
    const initial = Math.round(from.left / from.track.clientWidth);
    const elapsed = event.timeStamp - from.time;
    if (from.axis === 'horizontal') {
      const distance = event.clientX - from.x;
      const threshold = Math.min(86, from.track.clientWidth * 0.22);
      const advance = !canceled && (Math.abs(distance) >= threshold || (elapsed < 260 && Math.abs(distance) >= 28));
      movePicture(from.track, advance ? initial - Math.sign(distance) : initial);
      return;
    }
    if (canceled || from.axis || !from.imageTap || elapsed > 240) return;
    if (tap.current?.track === from.track) {
      cancelTap();
      like();
      return;
    }
    cancelTap();
    const box = from.track.getBoundingClientRect();
    const direction = event.clientX - box.left < box.width / 2 ? -1 : 1;
    tap.current = { track: from.track, timeout: window.setTimeout(() => {
      tap.current = undefined;
      if (from.track === activeTrack()) movePicture(from.track, initial + direction);
    }, 225) };
  }

  function navigate(event: KeyboardEvent<HTMLDivElement>) {
    if (event.metaKey || event.ctrlKey || event.altKey) return;
    if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
      const direction = event.key === 'ArrowUp' ? -1 : 1;
      if (canScrollBody(event.target, direction)) return;
      event.preventDefault();
      jump(index + direction);
    } else if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
      const track = activeTrack();
      if (!track || !current) return;
      event.preventDefault();
      movePicture(track, pictureIndex(current) + (event.key === 'ArrowLeft' ? -1 : 1));
    } else if (event.key.toLowerCase() === 'l' && !event.repeat) like();
  }

  return <Dialog title="随心选" className="feed-dialog" onClose={onClose}>
    <div className="feed-page">
      {current && image && <>
        <span className="stage-counter mono" aria-hidden="true">{notePicture}/{current.nail.images.length}</span>
        <div className="sr-only" role="status">{current.nail.title}，第 {notePicture} 张图，共 {current.nail.images.length} 张</div>
      </>}
      <div className="feed-viewport" ref={viewport} tabIndex={0} aria-label="随心选，方向键切换款式和图片"
        onScroll={updatePosition} onKeyDown={navigate} onPointerDown={beginGesture} onPointerMove={drag}
        onPointerUp={event => finishGesture(event)} onPointerCancel={event => finishGesture(event, true)}
        onLostPointerCapture={event => { if (event.target === event.currentTarget) finishGesture(event, true); }}
        onDragStart={event => event.preventDefault()}
        onClickCapture={event => {
          if (event.detail && skipClick.current) { event.preventDefault(); event.stopPropagation(); }
        }}>
        {entries.map((entry, step) => <div className="feed-slot" key={entry.nail.id}
          data-active={step === index} inert={step !== index}>
          {Math.abs(step - index) <= 2 && <FeedCard entry={entry} picture={pictureIndex(entry)} wishes={wishes}
            onPicture={next => {
              const id = imageId(entry.images[next]);
              setSlides(current => current[entry.nail.id] === id ? current : { ...current, [entry.nail.id]: id });
            }} onWish={onWish} />}
        </div>)}
        <div className="feed-slot feed-end" inert={entries.length > 0 && index !== entries.length}>
          {!entries.length && <EmptyArt />}
          <h2>{entries.length ? '已经看完当前筛选下的全部美甲' : '当前筛选下没有美甲'}</h2>
          {entries.length > 0 && <button className="button primary" type="button" onClick={() => jump(0)}>回到第一款</button>}
          <button className="button" type="button" onClick={onFilter}>调整筛选</button>
        </div>
      </div>
      <ModeDock playing onChange={onClose} />
      <div className="toast-region" role="status">{notice && <div className="toast">{notice}</div>}</div>
    </div>
  </Dialog>;
}
