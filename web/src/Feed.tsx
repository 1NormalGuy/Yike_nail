import { useEffect, useEffectEvent, useLayoutEffect, useMemo, useRef, useState, type PointerEvent } from 'react';
import { Heart, PanelsTopLeft, RotateCcw, Shuffle, Sparkles } from 'lucide-react';
import { getStored, setStored, wishKey, type Nail, type NailImage } from './data';
import { FeedCard } from './FeedCard';
import { buildClusterCandidates, tasteRecipe, type RatedAction, type TasteProfileState, type VisionIndex } from './recommend';
import {
  emptySwipeFeedback, emptySwipeQueue, indexPhotos, initializeSwipe, previewNext, ratingFor,
  readSwipeQueue, reconcileSwipeQueue, SWIPE_QUEUE_KEY, tasteFromFeedback,
  type CardRating, type SwipeFeedback, type SwipeQueue,
} from './swipe';
import { Brand, CloseButton, Dialog, ModeDock } from './ui';

const HINT_KEY = 'yike-swipe-queue-hint-seen';
const SLIDE_MS = 220;
const CARD_GAP = 6;
const WHEEL_IDLE_MS = 140;
const WHEEL_THRESHOLD = 28;

export interface FeedStart { nailId: string; imageId: string; token: number }
export interface FeedSession { queue?: SwipeQueue }

interface Gesture {
  pointer: number;
  x: number;
  y: number;
  time: number;
  horizontalThreshold: number;
  verticalThreshold: number;
  moved: boolean;
  axis?: 'x' | 'y';
}

interface Drag {
  dx: number;
  dy: number;
  axis: 'x' | 'y';
  slide?: -1 | 1;
  nextKey?: string;
}

interface WheelGesture {
  time: number;
  dx: number;
  dy: number;
  axis?: Gesture['axis'];
  stepped: boolean;
}

const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));

function dominantAxis(dx: number, dy: number): Gesture['axis'] {
  if (Math.abs(dx) > Math.abs(dy) * 1.25) return 'x';
  if (Math.abs(dy) > Math.abs(dx) * 1.35) return 'y';
}

function Recipe({ profile, onClose, onExplore, onReset }: {
  profile: TasteProfileState; onClose: () => void; onExplore: () => void; onReset: () => void;
}) {
  const recipe = tasteRecipe(profile);
  const rows = [
    ['偏爱色系', recipe.topColors], ['深浅与质感', recipe.topQualities], ['理想甲型', recipe.topShapes],
    ['心动工艺', recipe.topCrafts], ['较少推荐', recipe.avoidItems],
  ] as const;
  return <Dialog title="我的审美配方" className="taste-recipe" onClose={onClose}>
    <CloseButton onClose={onClose} />
    <h2><Sparkles size={21} /> 我的审美配方</h2>
    {recipe.steps < 6
      ? <p className="taste-intro">已有 {recipe.steps} / 6 张评价。左右滑表态可生成审美配方。</p>
      : <dl className="taste-values">
        {rows.map(([name, values]) => <div key={name}>
          <dt>{name}</dt><dd>{values.length ? values.map(value => <span key={value}>{value}</span>) : '待发现'}</dd>
        </div>)}
      </dl>}
    <div className="taste-actions">
      <button type="button" className="button" onClick={onExplore}><Shuffle size={15} />换换口味</button>
      <button type="button" className="button" onClick={onReset}><RotateCcw size={15} />重置偏好</button>
    </div>
  </Dialog>;
}

export function Feed({ items, vision, wishes, feedback, onFeedback, onRate, session, start, error, onRetry, onOpen,
  onGallery, onWishGallery }: {
  items?: Nail[]; vision?: VisionIndex; wishes: string[]; feedback?: SwipeFeedback;
  onFeedback: (feedback: SwipeFeedback) => void;
  onRate: (key: string, action: RatedAction, dwellMs: number) => CardRating | undefined;
  session: FeedSession; start?: FeedStart; error: boolean; onRetry: () => void;
  onOpen: (nail: Nail, image: NailImage) => void; onGallery: () => void; onWishGallery: () => void;
}) {
  const candidates = useMemo(() => buildClusterCandidates(items ?? [], vision), [items, vision]);
  const cards = useMemo(() => indexPhotos(candidates, vision), [candidates, vision]);
  const [queue, setQueue] = useState(() => session.queue ?? readSwipeQueue() ?? emptySwipeQueue());
  const [drag, setDrag] = useState<Drag>();
  const [recipeOpen, setRecipeOpen] = useState(false);
  const [hint, setHint] = useState(() => !getStored(HINT_KEY, false));
  const [announcement, setAnnouncement] = useState('');
  const [edgeMessage, setEdgeMessage] = useState('');
  const feedHome = useRef<HTMLDivElement>(null);
  const gesture = useRef<Gesture | undefined>(undefined);
  const wheelGesture = useRef<WheelGesture | undefined>(undefined);
  const suppressClick = useRef(false);
  const advancing = useRef(false);
  const slideTimer = useRef<number | undefined>(undefined);
  const edgeTimer = useRef<number | undefined>(undefined);
  const shownAt = useRef(0);
  const currentKey = queue.keys[queue.currentIndex];
  const current = cards.get(currentKey);
  const previous = cards.get(queue.keys[queue.currentIndex - 1]);
  const profile = useMemo(() => feedback && tasteFromFeedback(feedback, cards), [feedback, cards]);
  // A new rating can change the preview. Keep the preloaded destination through the slide.
  const nextKey = drag?.nextKey ?? queue.keys[queue.currentIndex + 1];
  const upcoming = useMemo(() => cards.get(nextKey)
    ?? (current && profile && feedback ? previewNext(queue, candidates, cards, profile, feedback) : undefined),
  [nextKey, queue, cards, candidates, current, profile, feedback]);

  function remember(next: SwipeQueue) {
    session.queue = next;
    setStored(SWIPE_QUEUE_KEY, next);
  }

  function showQueue(next: SwipeQueue) {
    remember(next);
    setQueue(next);
  }

  useLayoutEffect(() => {
    if (!items || advancing.current) return;
    let next = session.queue ?? queue;
    let preferences = feedback;
    if (!preferences) {
      const migrated = initializeSwipe(items, vision, wishes, candidates);
      preferences = migrated.feedback;
      if (!next.keys.length) next = migrated.queue;
      onFeedback(preferences);
    }
    next = reconcileSwipeQueue(next, cards);
    if (start && start.token !== next.startToken) {
      const key = JSON.stringify([start.nailId, start.imageId]);
      if (cards.has(key)) {
        const knownIndex = next.keys.indexOf(key);
        const currentIndex = knownIndex >= 0 ? knownIndex : Math.min(next.currentIndex + 1, next.keys.length);
        const keys = [...next.keys];
        if (knownIndex < 0) keys.splice(currentIndex, 0, key);
        next = { ...next, keys, currentIndex };
      }
      next = { ...next, startToken: start.token };
    }
    if (!next.keys.length) {
      const first = previewNext(next, candidates, cards, tasteFromFeedback(preferences, cards), preferences);
      if (first) next = { ...next, keys: [wishKey(first.nail, first.image)] };
    }
    if (next.keys[next.currentIndex] !== currentKey && gesture.current) {
      gesture.current = undefined;
      suppressClick.current = true;
      setDrag(undefined);
    }
    if (next !== queue || !session.queue) showQueue(next);
  }, [items, cards, start?.token, feedback, drag?.slide]);

  useLayoutEffect(() => { shownAt.current = performance.now(); }, [currentKey]);

  useEffect(() => () => {
    window.clearTimeout(slideTimer.current);
    window.clearTimeout(edgeTimer.current);
  }, []);

  function hideHint() {
    if (!hint) return;
    setHint(false);
    setStored(HINT_KEY, true);
  }

  function announceEdge(offset: -1 | 1, ratingMessage?: string) {
    const text = offset < 0 ? '已经是第一张' : '已经是最后一张';
    setEdgeMessage(text);
    setAnnouncement(ratingMessage ? `${ratingMessage}。${text}` : text);
    window.clearTimeout(edgeTimer.current);
    edgeTimer.current = window.setTimeout(() => setEdgeMessage(''), 1400);
  }

  function step(offset: -1 | 1, ratingMessage?: string) {
    if (advancing.current) return;
    hideHint();
    const neighbor = offset === 1 ? upcoming : previous;
    if (!neighbor) {
      setDrag(undefined);
      announceEdge(offset, ratingMessage);
      return;
    }
    setEdgeMessage('');
    const currentIndex = queue.currentIndex + offset;
    const firstView = currentIndex === queue.keys.length;
    const next: SwipeQueue = {
      ...queue, currentIndex,
      keys: firstView ? [...queue.keys, wishKey(neighbor.nail, neighbor.image)] : queue.keys,
      exploreBoostSteps: firstView ? Math.max(0, queue.exploreBoostSteps - 1) : queue.exploreBoostSteps,
    };
    setAnnouncement(ratingMessage ? `${ratingMessage}。${neighbor.nail.title}` : neighbor.nail.title);
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setDrag(undefined);
      showQueue(next);
      return;
    }
    advancing.current = true;
    remember(next);
    setDrag({ axis: 'y', dx: 0, dy: 0, slide: offset, nextKey: offset === 1 ? next.keys[currentIndex] : undefined });
    slideTimer.current = window.setTimeout(() => {
      advancing.current = false;
      setQueue(next);
      setDrag(undefined);
    }, SLIDE_MS);
  }

  const handleWheel = useEffectEvent((event: WheelEvent) => {
    if (!current || recipeOpen || gesture.current || event.defaultPrevented
      || event.ctrlKey || event.metaKey || event.shiftKey) return;
    const unit = event.deltaMode === WheelEvent.DOM_DELTA_LINE ? 16
      : event.deltaMode === WheelEvent.DOM_DELTA_PAGE ? feedHome.current?.clientHeight ?? window.innerHeight : 1;
    if (!event.deltaX && !event.deltaY) return;

    let active = wheelGesture.current;
    if (!active || event.timeStamp - active.time > WHEEL_IDLE_MS) {
      active = { time: event.timeStamp, dx: 0, dy: 0, stepped: false };
      wheelGesture.current = active;
    }
    active.time = event.timeStamp;
    active.dx += event.deltaX * unit;
    active.dy += event.deltaY * unit;
    if (!active.axis && Math.hypot(active.dx, active.dy) >= 12) active.axis = dominantAxis(active.dx, active.dy);
    if (active.axis !== 'y') return;
    event.preventDefault();
    if (active.stepped || Math.abs(active.dy) < WHEEL_THRESHOLD) return;
    active.stepped = true;
    step(active.dy > 0 ? 1 : -1);
  });

  useEffect(() => {
    const surface = feedHome.current;
    if (!surface) return;
    const onWheel = (event: WheelEvent) => handleWheel(event);
    surface.addEventListener('wheel', onWheel, { passive: false });
    return () => surface.removeEventListener('wheel', onWheel);
  }, []);

  function rate(action: RatedAction) {
    if (!current || advancing.current) return;
    const result = onRate(currentKey, action, performance.now() - shownAt.current);
    if (!result) {
      setDrag(undefined);
      return;
    }
    const message = result === 'like' ? '已喜欢' : result === 'dislike' ? '已标为不喜欢'
      : action === 'like' ? '已取消喜欢' : '已取消不喜欢';
    step(1, message);
  }

  function begin(event: PointerEvent<HTMLButtonElement>) {
    if (event.button !== 0 || !event.isPrimary || advancing.current) return;
    suppressClick.current = false;
    if (event.clientX < 20 || event.clientX > window.innerWidth - 20) return;
    const bounds = event.currentTarget.getBoundingClientRect();
    gesture.current = {
      pointer: event.pointerId, x: event.clientX, y: event.clientY, time: performance.now(),
      horizontalThreshold: Math.min(96, 0.24 * bounds.width),
      verticalThreshold: Math.min(84, 0.16 * bounds.height), moved: false,
    };
  }

  function move(event: PointerEvent<HTMLButtonElement>) {
    const active = gesture.current;
    if (!active || active.pointer !== event.pointerId) return;
    const dx = event.clientX - active.x, dy = event.clientY - active.y;
    if (!active.axis && Math.hypot(dx, dy) >= 12) {
      active.moved = true;
      active.axis = dominantAxis(dx, dy);
      if (active.axis) event.currentTarget.setPointerCapture(event.pointerId);
    }
    if (!active.axis) return;
    const atEdge = active.axis === 'y' && (dy > 0 ? !previous : !upcoming);
    setDrag({ dx, dy: atEdge ? clamp(dy * 0.22, -30, 30) : dy, axis: active.axis });
  }

  function end(event: PointerEvent<HTMLButtonElement>, cancelled = false) {
    const active = gesture.current;
    if (!active || active.pointer !== event.pointerId) return;
    gesture.current = undefined;
    const dx = event.clientX - active.x, dy = event.clientY - active.y;
    const horizontal = Math.abs(dx), vertical = Math.abs(dy);
    suppressClick.current = cancelled || active.moved || Math.hypot(dx, dy) >= 12;
    if (!cancelled && active.axis) {
      const duration = Math.max(1, performance.now() - active.time);
      if (active.axis === 'x' && horizontal > vertical * 1.25 && (horizontal >= active.horizontalThreshold
        || (horizontal >= 42 && duration < 260 && horizontal / duration >= 0.55))) {
        rate(dx > 0 ? 'like' : 'dislike');
        return;
      }
      if (active.axis === 'y' && vertical > horizontal * 1.35
        && (vertical >= active.verticalThreshold || (vertical >= 42 && duration < 240))) {
        step(dy < 0 ? 1 : -1);
        return;
      }
    }
    setDrag(undefined);
  }

  function open() {
    if (!current || advancing.current) return;
    hideHint();
    onOpen(current.nail, current.image);
  }

  function cardTransform(position: -1 | 0 | 1) {
    if (position === 0 && drag?.axis === 'x') {
      const rotation = clamp(drag.dx * 0.045, -12, 12);
      return `translate3d(${drag.dx}px,${drag.dy * 0.16}px,0) rotate(${rotation}deg)`;
    }
    const relative = position - (drag?.slide ?? 0);
    const delta = drag?.axis === 'y' ? drag.dy : 0;
    return `translate3d(0,calc(${relative * 100}% + ${relative * CARD_GAP + delta}px),0)`;
  }

  const currentRating = ratingFor(feedback, currentKey);
  const swipeAction: RatedAction | undefined = drag?.axis === 'x' && Math.abs(drag.dx) > 20
    ? drag.dx > 0 ? 'like' : 'dislike'
    : undefined;
  const stamp = swipeAction && drag ? {
    action: swipeAction, cancel: swipeAction === currentRating,
    opacity: clamp((Math.abs(drag.dx) - 20) / 65, 0, 1),
  } : undefined;
  const steps = profile?.effectiveSteps ?? 0;
  const preferredColor = profile && steps >= 6 ? tasteRecipe(profile).topColors[0] : undefined;
  const visibleCards = [[-1, previous], [0, current], [1, upcoming]] as const;

  return <div ref={feedHome} className="feed-home">
    <header className="feed-topbar">
      <Brand />
      <div className="feed-tools">
        <button type="button" className="button taste-toggle" aria-label="审美配方" disabled={!profile || Boolean(drag?.slide)}
          onClick={() => { hideHint(); setRecipeOpen(true); }}>
          <Sparkles size={16} /><span>{preferredColor || '审美配方'}</span>{steps < 6 && <small className="mono">{steps}/6</small>}
        </button>
        <button type="button" className="icon-button" aria-label="想做" title="想做" onClick={onWishGallery}><Heart size={20} /></button>
        {__STUDIO__ && <a className="icon-button" href="?studio=collect" aria-label="进入管理台" title="进入管理台">
          <PanelsTopLeft size={19} />
        </a>}
      </div>
    </header>

    <main className="swipe-stage" aria-label="随心选" data-current-index={queue.currentIndex}>
      {current ? <>
        <div className="swipe-stack" data-sliding={Boolean(drag?.slide) || undefined}>
          {visibleCards.map(([position, card]) => {
            if (!card) return null;
            const key = wishKey(card.nail, card.image);
            return <FeedCard key={key} card={card} position={position} vocab={vision?.vocab} rating={ratingFor(feedback, key)}
              stamp={position === 0 ? stamp : undefined} style={{ transform: cardTransform(position) }}
              dragging={Boolean(drag && !drag.slide)} onOpen={open}
              surface={position === 0 ? {
                onPointerDown: begin, onPointerMove: move, onPointerUp: end,
                onPointerCancel: event => end(event, true),
                onLostPointerCapture: event => { if (event.target === event.currentTarget) end(event, true); },
                onPointerLeave: event => { if (!gesture.current?.axis && event.pointerType === 'mouse') end(event, true); },
                onDragStart: event => event.preventDefault(),
                onClick: event => { if (!event.detail || !suppressClick.current) open(); suppressClick.current = false; },
              } : undefined} />;
          })}
          {edgeMessage && <p className="swipe-edge-message">{edgeMessage}</p>}
        </div>
        {hint && <p className="swipe-hint">↑ 下一张　↓ 上一张　← 不喜欢　→ 喜欢</p>}
      </> : <div className="feed-end">
        {!items ? (error
          ? <><h2>加载失败</h2><button type="button" className="button" onClick={onRetry}>重试</button></>
          : <p role="status">正在载入美甲</p>)
          : <h2>暂时没有可浏览的款式</h2>}
      </div>}
    </main>

    <div role="status" className="sr-only">{announcement}</div>
    <ModeDock playing onChange={onGallery} />
    {recipeOpen && profile && <Recipe profile={profile} onClose={() => setRecipeOpen(false)} onReset={() => {
      onFeedback(emptySwipeFeedback());
      showQueue({ ...queue, exploreBoostSteps: 0 });
      setRecipeOpen(false);
      setAnnouncement('已重置偏好');
    }} onExplore={() => {
      showQueue({ ...queue, exploreBoostSteps: 8 });
      setRecipeOpen(false);
      setAnnouncement('接下来八张新卡会多探索不同款式');
    }} />}
  </div>;
}
