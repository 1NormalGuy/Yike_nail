import { memo, useCallback, useEffect, useEffectEvent, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type PointerEvent, type Ref } from 'react';
import { RotateCcw, Shuffle, Sparkles } from 'lucide-react';
import { getStored, photoAsset, setStored, wishKey, type Nail, type NailImage } from './data';
import type { DetailTag } from './Detail';
import { FeedCard } from './FeedCard';
import { buildClusterCandidates, similarClusters, tasteRecipe, VISION_VOCAB, type ClusterCard, type RatedAction, type TasteProfileState, type VisionIndex } from './recommend';
import {
  emptySwipeFeedback, emptySwipeQueue, indexPhotos, initializeSwipe, packSwipeBatch, previewNext, ratingFor,
  readSwipeQueue, reconcileSwipeQueue, SWIPE_ENTRY_KEY, SWIPE_QUEUE_KEY, tasteFromFeedback,
  type CardRating, type SwipeFeedback, type SwipeQueue,
} from './swipe';
import { BrowseHeader, CloseButton, Dialog } from './ui';

const HINT_KEY = 'yike-swipe-queue-hint-seen';
const HINT_PROGRESS_KEY = 'yike-swipe-hint-progress';
const UNDO_MS = 2500;
const ANIMATION_FALLBACK_MS = 380;
const CARD_GAP = 6;
const TAP_SLOP = 12;
const AXIS_LOCK_DISTANCE = 28;
const AXIS_DOMINANCE = 1.55;
const SWIPE_EDGE = 20;
const WHEEL_IDLE_MS = 140;
const WHEEL_THRESHOLD = 28;
const LOOKAHEAD = 4;

export interface FeedStart { nailId: string; imageId: string; token: number; similar?: boolean }
export interface FeedSession { queue?: SwipeQueue; ahead?: string[] }

type Axis = 'x' | 'y';
type Direction = -1 | 1;

interface Gesture {
  pointer: number;
  x: number;
  y: number;
  time: number;
  horizontalThreshold: number;
  verticalThreshold: number;
  moved: boolean;
  axis?: Axis;
}

type CardAnimation =
  | { phase: 'advance'; axis: Axis; direction: Direction; queue: SwipeQueue }
  | { phase: 'return'; axis: Axis };

type CardMotion = CardAnimation | { phase: 'drag'; axis: Axis; delta: number };

interface WheelGesture {
  time: number;
  dx: number;
  dy: number;
  axis?: Axis;
  stepped: boolean;
}

const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));

function dominantAxis(dx: number, dy: number): Axis | undefined {
  const x = Math.abs(dx), y = Math.abs(dy);
  if (x > AXIS_DOMINANCE * y) return 'x';
  if (y > AXIS_DOMINANCE * x) return 'y';
}

function Recipe({ profile, vocab, onClose, onExplore, onReset, onTag }: {
  profile: TasteProfileState; vocab: typeof VISION_VOCAB; onClose: () => void; onExplore: () => void; onReset: () => void;
  onTag: (tag: DetailTag) => void;
}) {
  const [confirming, setConfirming] = useState(false);
  const recipe = tasteRecipe(profile);
  const rows = [
    ['偏爱色系', recipe.topColors], ['深浅与质感', recipe.topQualities], ['理想甲型', recipe.topShapes],
    ['心动工艺', recipe.topCrafts], ['较少推荐', recipe.avoidItems],
  ] as const;
  const tag = (label: string): DetailTag => ({ label, dimension: vocab.colors.includes(label) ? 'colors'
    : vocab.shape.includes(label) ? 'shapes'
    : vocab.luster.includes(label) || vocab.craft.includes(label) ? 'styles' : undefined });
  return <Dialog title="我的审美配方" className="taste-recipe" onClose={onClose}>
    <CloseButton onClose={onClose} />
    <h2><Sparkles size={21} /> 我的审美配方</h2>
    {recipe.steps < 6
      ? <><p className="taste-intro">已有 {recipe.steps} / 6 张评价。左右滑表态可生成审美配方。</p>
        <div className="taste-progress" aria-hidden="true">{Array.from({ length: 6 }, (_, index) => (
          <span key={index} data-filled={index < recipe.steps || undefined} />
        ))}</div></>
      : <dl className="taste-values">
        {rows.map(([name, values]) => <div key={name} data-negative={name === '较少推荐' || undefined}>
          <dt>{name}</dt><dd>{values.length ? values.map(value => name === '较少推荐'
            ? <span key={value}>{value}</span>
            : <button key={value} type="button" onClick={() => { onClose(); onTag(tag(value)); }}>{value}</button>) : '待发现'}</dd>
        </div>)}
      </dl>}
    {confirming ? <div className="taste-confirm" role="group" aria-label="确认重置偏好">
      <p>重置后会重新开始推荐，「想做」中的收藏会保留。</p>
      <div className="taste-actions">
        <button type="button" className="button" onClick={() => setConfirming(false)}>取消</button>
        <button type="button" className="button primary" onClick={onReset}>确认重置</button>
      </div>
    </div> : <div className="taste-actions">
      <button type="button" className="button" disabled={!recipe.steps} onClick={onExplore}><Shuffle size={15} />换换口味</button>
      <button type="button" className="button" disabled={!recipe.steps} onClick={() => setConfirming(true)}><RotateCcw size={15} />重置偏好</button>
    </div>}
  </Dialog>;
}

export const Feed = memo(function Feed({ items, vision, catalogReady, entryCard, entryAhead, entryRevision, onFirstPhoto, wishes,
  feedback, onFeedback, onRate, session, start, error, onRetry, onOpen, onWishGallery, onNotice, onTag, onHome, shuffleRef }: {
  items?: Nail[]; vision?: VisionIndex; wishes: string[]; feedback?: SwipeFeedback;
  catalogReady: boolean; entryCard?: string; entryAhead?: string[]; entryRevision?: string; onFirstPhoto: () => void;
  onFeedback: (feedback: SwipeFeedback) => void;
  onRate: (key: string, action: RatedAction, dwellMs: number) => { rating: CardRating; undo: () => boolean } | undefined;
  session: FeedSession; start?: FeedStart; error: boolean; onRetry: () => void;
  onOpen: (nail: Nail, image: NailImage) => void; onWishGallery: () => void;
  onNotice: (message: string, undo?: () => void, duration?: number) => void;
  onTag: (tag: DetailTag) => void; onHome: () => void;
  shuffleRef: Ref<() => boolean>;
}) {
  const candidates = useMemo(() => buildClusterCandidates(items ?? [], vision), [items, vision]);
  const cards = useMemo(() => indexPhotos(candidates, vision), [candidates, vision]);
  const [queue, setQueue] = useState(() => {
    const saved = session.queue ?? readSwipeQueue() ?? emptySwipeQueue();
    return saved.keys.length || !entryCard ? saved : { ...saved, keys: [entryCard] };
  });
  const [previewKeys, setPreviewKeys] = useState(() => session.ahead ?? entryAhead ?? []);
  const [firstPhotoReady, setFirstPhotoReady] = useState(false);
  const markFirstPhotoReady = useCallback(() => {
    setFirstPhotoReady(true);
    onFirstPhoto();
  }, [onFirstPhoto]);
  const [motion, setMotion] = useState<CardMotion>();
  const [recipeOpen, setRecipeOpen] = useState(false);
  const [wishPulse, setWishPulse] = useState(0);
  const [hint, setHint] = useState(() => getStored(HINT_KEY, false) ? 3 : getStored(HINT_PROGRESS_KEY, 0));
  const [announcement, setAnnouncement] = useState('');
  const [edgeMessage, setEdgeMessage] = useState('');
  const feedHome = useRef<HTMLDivElement>(null);
  const gesture = useRef<Gesture | undefined>(undefined);
  const wheelGesture = useRef<WheelGesture | undefined>(undefined);
  const suppressClick = useRef(false);
  const animating = useRef(false);
  const undoRating = useRef<{ run: () => void; until: number } | undefined>(undefined);
  const animationTimer = useRef<number | undefined>(undefined);
  const edgeTimer = useRef<number | undefined>(undefined);
  const shownAt = useRef(0);
  const preloaded = useRef(new Map<string, HTMLImageElement>());
  const currentKey = queue.keys[queue.currentIndex];
  const current = cards.get(currentKey);
  const previous = cards.get(queue.keys[queue.currentIndex - 1]);
  const profile = useMemo(() => feedback && tasteFromFeedback(feedback, cards), [feedback, cards]);
  const drag = motion?.phase === 'drag' ? motion : undefined;
  const animation = motion?.phase !== 'drag' ? motion : undefined;
  const previews = useMemo(() => {
    const seen = new Set(queue.keys.map(key => cards.get(key)?.clusterKey));
    const result: ClusterCard[] = [];
    for (const key of previewKeys) {
      const card = cards.get(key);
      if (!card || seen.has(card.clusterKey)) continue;
      seen.add(card.clusterKey);
      result.push(card);
    }
    return result;
  }, [cards, previewKeys, queue.keys]);
  // A new rating can change the preview. Keep the preloaded destination through the slide.
  const nextKey = (animation?.phase === 'advance' ? animation.queue : queue).keys[queue.currentIndex + 1];
  const upcoming = useMemo(() => nextKey ? cards.get(nextKey) : previews[0]
    ?? (current && profile && feedback ? previewNext(queue, candidates, cards, profile, feedback) : undefined),
  [nextKey, previews, queue, cards, candidates, current, profile, feedback]);
  const forward = useMemo(() => {
    const history = queue.keys.slice(queue.currentIndex + 1, queue.currentIndex + 1 + LOOKAHEAD)
      .flatMap(key => { const card = cards.get(key); return card ? [card] : []; });
    return [...history, ...(previews.length ? previews : !history.length && upcoming ? [upcoming] : [])].slice(0, LOOKAHEAD);
  }, [queue.currentIndex, queue.keys, cards, previews, upcoming]);

  useEffect(() => {
    if (!firstPhotoReady || !current || !profile || !feedback || animation) return;
    const needed = LOOKAHEAD - (queue.keys.length - queue.currentIndex - 1);
    if (previews.length >= needed) return;
    const fill = () => {
      const staged = previews.length ? previews : !nextKey && upcoming ? [upcoming] : [];
      const keys = staged.map(card => wishKey(card.nail, card.image));
      const projected: SwipeQueue = { ...queue, keys: [...queue.keys, ...keys], currentIndex: queue.keys.length + keys.length - 1 };
      while (keys.length < needed) {
        const next = previewNext(projected, candidates, cards, profile, feedback);
        if (!next) break;
        const key = wishKey(next.nail, next.image);
        keys.push(key);
        projected.keys.push(key);
        projected.currentIndex++;
        projected.exploreBoostSteps = Math.max(0, projected.exploreBoostSteps - 1);
      }
      if (previewKeys.length === keys.length && previewKeys.every((key, index) => key === keys[index])) return;
      session.ahead = keys;
      setPreviewKeys(keys);
    };
    const idle = window.requestIdleCallback?.(fill, { timeout: 200 });
    if (idle !== undefined) return () => window.cancelIdleCallback(idle);
    const timer = window.setTimeout(fill, 0);
    return () => window.clearTimeout(timer);
  }, [firstPhotoReady, current, profile, feedback, animation, queue, previews, previewKeys, nextKey, upcoming, candidates, cards, session]);

  useEffect(() => {
    if (!firstPhotoReady) return;
    const urls = forward.map(card => photoAsset(card.image));
    const keep = new Set(urls);
    if (current) keep.add(photoAsset(current.image));
    if (previous) keep.add(photoAsset(previous.image));
    for (const url of preloaded.current.keys()) {
      if (!keep.has(url)) preloaded.current.delete(url);
    }
    for (const url of urls) {
      if (preloaded.current.has(url)) continue;
      const image = new Image();
      image.fetchPriority = 'low';
      image.decoding = 'async';
      image.src = url;
      preloaded.current.set(url, image);
      void image.decode?.().catch(() => {
        if (preloaded.current.get(url) === image) preloaded.current.delete(url);
      });
    }
  }, [firstPhotoReady, forward, current, previous]);

  useEffect(() => {
    if (!firstPhotoReady || !entryRevision || !current || animation) return;
    const batch = packSwipeBatch(previous ? [current, previous, ...forward] : [current, ...forward], vision);
    setStored(SWIPE_ENTRY_KEY, { revision: entryRevision, ...batch, ahead: forward.map(card => wishKey(card.nail, card.image)) });
  }, [firstPhotoReady, entryRevision, current, previous, forward, vision, animation]);

  function remember(next: SwipeQueue) {
    session.queue = next;
    setStored(SWIPE_QUEUE_KEY, next);
  }

  function showQueue(next: SwipeQueue) {
    remember(next);
    setQueue(next);
  }

  useLayoutEffect(() => {
    if (!items || animating.current) return;
    let next = session.queue ?? queue;
    let preferences = feedback;
    if (!preferences) {
      if (catalogReady) {
        const migrated = initializeSwipe(items, vision, wishes, candidates);
        preferences = migrated.feedback;
        if (!next.keys.length) next = migrated.queue;
      } else {
        preferences = emptySwipeFeedback();
      }
      onFeedback(preferences);
    }
    if (catalogReady) next = reconcileSwipeQueue(next, cards);
    if (start && start.token !== next.startToken && (!start.similar || catalogReady)) {
      const key = JSON.stringify([start.nailId, start.imageId]);
      const anchor = cards.get(key);
      if (anchor) {
        const knownIndex = next.keys.indexOf(key);
        const currentIndex = knownIndex >= 0 ? knownIndex : Math.min(next.currentIndex + 1, next.keys.length);
        const keys = [...next.keys];
        if (knownIndex < 0) keys.splice(currentIndex, 0, key);
        if (start.similar) {
          const recommendations = similarClusters(anchor, candidates).map(card => wishKey(card.nail, card.image));
          const recommended = new Set(recommendations);
          const prefix = keys.slice(0, currentIndex).filter(key => !recommended.has(key));
          const tail = keys.slice(currentIndex + 1).filter(key => !recommended.has(key));
          next = { ...next, keys: [...prefix, key, ...recommendations, ...tail], currentIndex: prefix.length };
          session.ahead = [];
          setPreviewKeys([]);
        } else next = { ...next, keys, currentIndex };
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
      setMotion(undefined);
    }
    if (next !== queue || !session.queue) showQueue(next);
  }, [items, cards, catalogReady, start?.token, feedback, motion?.phase]);

  useLayoutEffect(() => { shownAt.current = performance.now(); }, [currentKey]);

  useEffect(() => () => {
    window.clearTimeout(animationTimer.current);
    window.clearTimeout(edgeTimer.current);
  }, []);

  function completeHint(axis: Axis) {
    const next = hint | (axis === 'x' ? 1 : 2);
    if (next === hint) return;
    setHint(next);
    setStored(HINT_PROGRESS_KEY, next);
    if (next === 3) setStored(HINT_KEY, true);
  }

  useImperativeHandle(shuffleRef, () => () => {
    if (!current || !profile || !feedback || animating.current || gesture.current) return false;
    const alternatives = candidates.filter(card => card.clusterKey !== upcoming?.clusterKey);
    const pick = (from: SwipeQueue) => previewNext(from, alternatives, cards, profile, feedback)
      ?? previewNext(from, candidates, cards, profile, feedback);
    let from = queue;
    let next = previews.find(card => card.clusterKey !== upcoming?.clusterKey) ?? pick(from);
    if (!next && catalogReady) {
      from = { ...queue, keys: [currentKey], currentIndex: 0 };
      next = pick(from);
    }
    if (!next) return false;

    const currentIndex = from.currentIndex + 1;
    const keys = [...from.keys];
    keys.splice(currentIndex, 0, wishKey(next.nail, next.image));
    setEdgeMessage('');
    setAnnouncement(`已换顺序。${next.nail.title}`);
    session.ahead = [];
    setPreviewKeys([]);
    showQueue({ ...from, keys, currentIndex, exploreBoostSteps: Math.max(0, from.exploreBoostSteps - 1) });
    return true;
  });

  function announceEdge(offset: Direction, ratingMessage?: string) {
    const text = offset < 0 ? '已经是第一张'
      : catalogReady ? '已经是最后一张' : '更多款式正在加载';
    setEdgeMessage(text);
    setAnnouncement(ratingMessage ? `${ratingMessage}。${text}` : text);
    window.clearTimeout(edgeTimer.current);
    edgeTimer.current = window.setTimeout(() => setEdgeMessage(''), 1400);
  }

  function finishAnimation(finished: CardAnimation) {
    window.clearTimeout(animationTimer.current);
    animating.current = false;
    if (finished.phase === 'advance') setQueue(finished.queue);
    setMotion(undefined);
  }

  function animate(next: CardAnimation) {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
      finishAnimation(next);
      return;
    }
    animating.current = true;
    setMotion(next);
    animationTimer.current = window.setTimeout(() => finishAnimation(next), ANIMATION_FALLBACK_MS);
  }

  function returnCard() {
    if (drag) animate({ phase: 'return', axis: drag.axis });
  }

  function step(offset: Direction, rating?: { direction: Direction; message: string }) {
    if (animating.current) return;
    const neighbor = offset === 1 ? upcoming : previous;
    if (!neighbor) {
      returnCard();
      if (offset === 1 && !catalogReady && error) onRetry();
      announceEdge(offset, rating?.message);
      return;
    }
    if (!rating) completeHint('y');
    setEdgeMessage('');
    const currentIndex = queue.currentIndex + offset;
    const firstView = currentIndex === queue.keys.length;
    const next: SwipeQueue = {
      ...queue, currentIndex,
      keys: firstView ? [...queue.keys, wishKey(neighbor.nail, neighbor.image)] : queue.keys,
      exploreBoostSteps: firstView ? Math.max(0, queue.exploreBoostSteps - 1) : queue.exploreBoostSteps,
    };
    setAnnouncement(rating ? `${rating.message}。${neighbor.nail.title}` : neighbor.nail.title);
    remember(next);
    animate({ phase: 'advance', axis: rating ? 'x' : 'y', direction: rating?.direction ?? offset, queue: next });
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
    if (!active.axis && Math.hypot(active.dx, active.dy) >= TAP_SLOP) active.axis = dominantAxis(active.dx, active.dy);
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
    let touchOrigin: Touch | undefined;
    function startTouch(event: TouchEvent) {
      const target = event.target;
      const inFeed = target instanceof Element && target.closest('.feed-home, .browse-dock.is-feed') && !target.closest('dialog');
      touchOrigin = inFeed && event.touches.length === 1 ? event.touches[0] : undefined;
    }
    function preventPagePan(event: TouchEvent) {
      const touch = event.touches[0];
      if (!event.cancelable || event.touches.length !== 1 || !touchOrigin || touch.identifier !== touchOrigin.identifier) return;
      const dx = Math.abs(touch.clientX - touchOrigin.clientX);
      const dy = Math.abs(touch.clientY - touchOrigin.clientY);
      const atEdge = touchOrigin.clientX < SWIPE_EDGE || touchOrigin.clientX > window.innerWidth - SWIPE_EDGE;
      // Safari can still pull to refresh from outside the gesture stage.
      if (Math.max(dx, dy) >= 4 && (!atEdge || dy > dx)) event.preventDefault();
    }
    surface.addEventListener('wheel', onWheel, { passive: false });
    document.addEventListener('touchstart', startTouch, { passive: true });
    document.addEventListener('touchmove', preventPagePan, { passive: false });
    return () => {
      surface.removeEventListener('wheel', onWheel);
      document.removeEventListener('touchstart', startTouch);
      document.removeEventListener('touchmove', preventPagePan);
    };
  }, []);

  function rate(action: RatedAction) {
    if (!current || animating.current) return;
    const change = onRate(currentKey, action, performance.now() - shownAt.current);
    if (!change) {
      returnCard();
      return;
    }
    completeHint('x');
    const result = change.rating;
    const message = result === 'like' ? '已喜欢' : result === 'dislike' ? '已标为不喜欢'
      : action === 'like' ? '已取消喜欢' : '已取消不喜欢';
    if (result === 'like') setWishPulse(value => value + 1);
    step(1, { direction: action === 'like' ? 1 : -1, message });
    undoRating.current = undefined;
    if (result === 'dislike') {
      const run = () => {
        undoRating.current = undefined;
        if (!change.undo()) return;
        window.clearTimeout(animationTimer.current);
        animating.current = false;
        setMotion(undefined);
        const currentQueue = session.queue ?? queue;
        const index = currentQueue.keys.indexOf(currentKey);
        if (index >= 0) showQueue({ ...currentQueue, currentIndex: index });
        onNotice('已撤回不喜欢');
      };
      undoRating.current = { run, until: performance.now() + UNDO_MS };
      onNotice('已减少此类推荐', run, UNDO_MS);
    }
  }

  const handleKey = useEffectEvent((event: KeyboardEvent) => {
    const target = event.target;
    if (!current || event.defaultPrevented || event.isComposing || event.altKey || event.ctrlKey || event.metaKey
      || document.querySelector('dialog[open]') || (target instanceof Element &&
        target.closest('input, textarea, select, [contenteditable]:not([contenteditable="false"])'))) return;
    const key = event.key.toLowerCase();
    if ((key === 'enter' || key === ' ') && target instanceof Element && target.closest('button, a, summary')) return;
    const actions: Record<string, () => void> = {
      arrowright: () => rate('like'), l: () => rate('like'),
      arrowleft: () => rate('dislike'), x: () => rate('dislike'),
      arrowup: () => step(1), k: () => step(1), arrowdown: () => step(-1), j: () => step(-1),
      enter: open, ' ': open,
      z: undoOrBack, backspace: undoOrBack,
    };
    function undoOrBack() {
      const pending = undoRating.current;
      if (pending && pending.until >= performance.now()) pending.run();
      else step(-1);
    }
    const run = Object.hasOwn(actions, key) ? actions[key] : undefined;
    if (!run) return;
    event.preventDefault();
    if (!event.repeat) run();
  });

  useEffect(() => {
    const listener = (event: KeyboardEvent) => handleKey(event);
    window.addEventListener('keydown', listener);
    return () => window.removeEventListener('keydown', listener);
  }, []);

  function begin(event: PointerEvent<HTMLElement>) {
    if (!current || event.button !== 0 || !event.isPrimary || animating.current) return;
    suppressClick.current = false;
    if (event.clientX < SWIPE_EDGE || event.clientX > window.innerWidth - SWIPE_EDGE) return;
    const bounds = event.currentTarget.querySelector('.swipe-card[data-position="0"] .swipe-picture')?.getBoundingClientRect()
      ?? event.currentTarget.getBoundingClientRect();
    gesture.current = {
      pointer: event.pointerId, x: event.clientX, y: event.clientY, time: performance.now(),
      horizontalThreshold: Math.min(96, 0.24 * bounds.width),
      verticalThreshold: Math.min(84, 0.16 * bounds.height), moved: false,
    };
  }

  function move(event: PointerEvent<HTMLElement>) {
    const active = gesture.current;
    if (!active || active.pointer !== event.pointerId) return;
    const dx = event.clientX - active.x, dy = event.clientY - active.y;
    const distance = Math.hypot(dx, dy);
    if (distance >= TAP_SLOP) active.moved = true;
    if (!active.axis && distance >= AXIS_LOCK_DISTANCE) {
      active.axis = dominantAxis(dx, dy);
      if (active.axis) event.currentTarget.setPointerCapture(event.pointerId);
    }
    if (!active.axis) return;
    const atEdge = active.axis === 'y' && (dy > 0 ? !previous : !upcoming);
    const delta = active.axis === 'x' ? dx : dy;
    setMotion({ phase: 'drag', axis: active.axis, delta: atEdge ? clamp(delta * 0.22, -30, 30) : delta });
  }

  function end(event: PointerEvent<HTMLElement>, cancelled = false) {
    const active = gesture.current;
    if (!active || active.pointer !== event.pointerId) return;
    gesture.current = undefined;
    const dx = event.clientX - active.x, dy = event.clientY - active.y;
    const horizontal = Math.abs(dx), vertical = Math.abs(dy);
    suppressClick.current = cancelled || active.moved || Math.hypot(dx, dy) >= TAP_SLOP;
    if (!cancelled && active.axis && active.axis === dominantAxis(dx, dy)) {
      const duration = Math.max(1, performance.now() - active.time);
      if (active.axis === 'x' && (horizontal >= active.horizontalThreshold
        || (horizontal >= 42 && duration < 260 && horizontal / duration >= 0.55))) {
        rate(dx > 0 ? 'like' : 'dislike');
        return;
      }
      if (active.axis === 'y' && (vertical >= active.verticalThreshold || (vertical >= 42 && duration < 240))) {
        step(dy < 0 ? 1 : -1);
        return;
      }
    }
    returnCard();
  }

  function open() {
    if (!current || animating.current) return;
    onOpen(current.nail, current.image);
  }

  function cardStyle(position: -1 | 0 | 1): CSSProperties {
    if (motion?.axis === 'x') {
      const delta = drag?.delta ?? 0;
      if (position === 0) {
        const distance = motion.phase === 'advance'
          ? `calc(${motion.direction} * (100% + 12vh))` : `${delta}px`;
        const rotation = motion.phase === 'advance' ? motion.direction * 12 : clamp(delta * 0.045, -12, 12);
        return { transform: `translate3d(${distance},0,0) rotate(${rotation}deg)` };
      }
      if (position === 1) {
        const reveal = motion.phase === 'advance' ? 1 : clamp(Math.abs(delta) / 140, 0, 1);
        return { transform: `scale(${0.97 + reveal * 0.03})`, opacity: 0.86 + reveal * 0.14 };
      }
    }
    const slide = animation?.phase === 'advance' && animation.axis === 'y' ? animation.direction : 0;
    const relative = position - slide;
    const delta = drag?.axis === 'y' ? drag.delta : 0;
    return { transform: `translate3d(0,calc(${relative * 100}% + ${relative * CARD_GAP + delta}px),0)` };
  }

  const currentRating = ratingFor(feedback, currentKey);
  const swipeAction: RatedAction | undefined = drag?.axis === 'x' && Math.abs(drag.delta) > 20
    ? drag.delta > 0 ? 'like' : 'dislike'
    : undefined;
  const stamp = swipeAction && drag ? {
    action: swipeAction, cancel: swipeAction === currentRating,
    opacity: clamp((Math.abs(drag.delta) - 20) / 65, 0, 1),
  } : undefined;
  const steps = profile?.effectiveSteps ?? 0;
  const preferredColor = profile && steps >= 6 ? tasteRecipe(profile).topColors[0] : undefined;
  const visibleCards = [[-1, previous], [0, current], [1, upcoming]] as const;

  return <div ref={feedHome} className="feed-home">
    <BrowseHeader wishCount={wishes.length} wishPulse={wishPulse} onWish={onWishGallery} onHome={onHome}>
      <button type="button" className="taste-toggle" aria-label="审美配方"
        aria-description={steps < 6 ? `已评价 ${steps} / 6 张` : preferredColor}
        disabled={!profile || Boolean(animation)} onClick={() => setRecipeOpen(true)}>
        <span className="taste-chip">
          <Sparkles size={15} aria-hidden="true" /><span>{preferredColor || '审美配方'}</span>
          {steps < 6 && <small className="mono" aria-hidden="true">{steps}/6</small>}
        </span>
      </button>
    </BrowseHeader>

    <main className="swipe-stage" aria-label="随心选" data-current-index={queue.currentIndex} data-catalog-ready={catalogReady}
      onPointerDown={begin} onPointerMove={move} onPointerUp={end}
      onPointerCancel={event => end(event, true)}
      onLostPointerCapture={event => { if (event.target === event.currentTarget) end(event, true); }}
      onPointerLeave={event => { if (!gesture.current?.axis && event.pointerType === 'mouse') end(event, true); }}
      onDragStart={event => event.preventDefault()}
      onClickCapture={event => {
        if (event.detail && suppressClick.current) {
          event.preventDefault();
          event.stopPropagation();
        }
        suppressClick.current = false;
      }}>
      {current ? <>
        <div className="swipe-stack" data-sliding={Boolean(animation) || undefined}
          onTransitionEnd={event => {
            if (animation && animating.current && event.propertyName === 'transform'
              && event.target instanceof HTMLElement && event.target.matches('.swipe-card[data-position="0"]')) {
              finishAnimation(animation);
            }
          }}>
          {visibleCards.map(([position, card]) => {
            if (!card) return null;
            const key = wishKey(card.nail, card.image);
            return <FeedCard key={key} card={card} position={position} vocab={vision?.vocab} rating={ratingFor(feedback, key)}
              stamp={position === 0 ? stamp : undefined} style={cardStyle(position)}
              dragging={Boolean(drag)} onOpen={open} onRate={rate} catalogReady={catalogReady} loadPhoto={firstPhotoReady}
              onPhotoSettled={position === 0 && !firstPhotoReady ? markFirstPhotoReady : undefined} />;
          })}
          {edgeMessage && <p className="swipe-edge-message">{edgeMessage}</p>}
        </div>
        {hint !== 3 && <p className="swipe-hint">
          {!(hint & 2) && '↑ 下一张　↓ 上一张'}{hint === 0 && '　'}{!(hint & 1) && '← 不喜欢　→ 喜欢'}
        </p>}
      </> : <div className="feed-end">
        {!items ? (error
          ? <><h2>加载失败</h2><button type="button" className="button" onClick={onRetry}>重试</button></>
          : <p role="status">正在载入美甲</p>)
          : <h2>暂时没有可浏览的款式</h2>}
      </div>}
    </main>

    <div role="status" className="sr-only">{announcement}</div>
    {recipeOpen && profile && <Recipe profile={profile} vocab={vision?.vocab ?? VISION_VOCAB} onTag={onTag}
      onClose={() => setRecipeOpen(false)} onReset={() => {
      session.ahead = [];
      undoRating.current = undefined;
      setPreviewKeys([]);
      onFeedback(emptySwipeFeedback());
      showQueue({ ...queue, exploreBoostSteps: 0 });
      setRecipeOpen(false);
      onNotice('已重置偏好，想做清单已保留');
    }} onExplore={() => {
      session.ahead = [];
      setPreviewKeys([]);
      showQueue({ ...queue, keys: queue.keys.slice(0, queue.currentIndex + 1), exploreBoostSteps: 8 });
      setRecipeOpen(false);
      onNotice('已开启探索模式，接下来 8 张将多看不同风格');
    }} />}
  </div>;
});
