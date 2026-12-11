import { lazy, memo, Suspense, useCallback, useEffect, useEffectEvent, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type PointerEvent, type Ref } from 'react';
import { Compass, Sparkles, X } from 'lucide-react';
import { feedPhotoAsset, getStored, setStored, wishKey, type Nail, type NailImage } from './data';
import type { DetailTag } from './Detail';
import { FeedCard } from './FeedCard';
import { useFeedMedia } from './feedMedia';
import { feedScenarios, scenarioCandidates, type FeedScenario } from './feedScenarios';
import { colorSwatches } from './photoVision';
import { buildClusterCandidates, explainCardMatch, similarClusters, tasteRecipe, topTasteMatches, VISION_VOCAB, type ClusterCard, type RatedAction, type VisionIndex } from './recommend';
import {
  emptySwipeFeedback, emptySwipeQueue, indexPhotos, initializeSwipe, packSwipeBatch, previewNext, ratingFor,
  readSwipeQueue, reconcileSwipeQueue, SWIPE_ENTRY_KEY, SWIPE_QUEUE_KEY, tasteFromFeedback,
  type CardRating, type SwipeFeedback, type SwipeQueue,
} from './swipe';
import { BrowseHeader, CloseButton, Dialog, IconSwap, Swatch, ToolBoundary, ToolLoading } from './ui';
import './feed.css';

const FeedRecipe = lazy(() => import('./FeedRecipe'));

const HINT_KEY = 'yike-swipe-queue-hint-seen';
const HINT_PROGRESS_KEY = 'yike-swipe-hint-progress';
const ANIMATION_FALLBACK_MS = 250;
const TOUCH_ANIMATION_FALLBACK_MS = 210;
const SWIPE_WAIT_MS = 1600;
const CARD_GAP = 6;
const TAP_SLOP = 12;
const AXIS_LOCK_DISTANCE = 28;
const AXIS_DOMINANCE = 1.55;
const SWIPE_EDGE = 20;
const WHEEL_IDLE_MS = 140;
const WHEEL_THRESHOLD = 28;
const LOOKAHEAD = 12;
const BACKBUFFER = 6;

export interface FeedStart { nailId: string; imageId: string; token: number; similar?: boolean }
export interface FeedSession { queue?: SwipeQueue; ahead?: string[] }

type Axis = 'x' | 'y';
type Direction = -1 | 1;
type SwipeRating = { direction: Direction; message: string };

interface PendingStep {
  key: string;
  offset: Direction;
  rating?: SwipeRating;
}

interface Gesture {
  pointer: number;
  x: number;
  y: number;
  baseRawX?: number;
  baseRawY?: number;
  baseCross?: number;
  caughtReturn?: boolean;
  time: number;
  horizontalThreshold: number;
  verticalThreshold: number;
  moved: boolean;
  pivot: { x: number; y: number };
  axis?: Axis;
  preview?: ClusterCard;
  previewOffset?: Direction;
  afterSlide?: string;
}

interface CrossAxis { cross: number; pivot: Gesture['pivot'] }

interface DragPreview { card?: ClusterCard; offset: Direction }
type StampOverlay = { action: RatedAction; cancel: boolean; opacity: number };

type CardAnimation =
  | { phase: 'advance'; axis: Axis; direction: Direction; queue: SwipeQueue; touch?: CrossAxis; stamp?: StampOverlay }
  | { phase: 'return'; axis: Axis; touch?: CrossAxis; preview: DragPreview; stamp?: StampOverlay };

type CardMotion = CardAnimation | { phase: 'drag'; axis: Axis; delta: number; touch: CrossAxis; preview: DragPreview };

interface WheelGesture {
  time: number;
  dx: number;
  dy: number;
  axis?: Axis;
  stepped: boolean;
  lastAbsDy: number;
  decayed: boolean;
}

const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));

function rubberBandEdge(distance: number, max = 56, coeff = 0.32) {
  const abs = Math.abs(distance);
  return Math.sign(distance) * (max * (1 - 1 / ((abs * coeff) / max + 1)));
}

function invertRubberBandEdge(rendered: number, max = 56, coeff = 0.32) {
  const abs = Math.min(max - 0.5, Math.abs(rendered));
  return Math.sign(rendered) * ((max * abs) / (coeff * (max - abs)));
}

function dominantAxis(dx: number, dy: number): Axis | undefined {
  const x = Math.abs(dx), y = Math.abs(dy);
  if (x > AXIS_DOMINANCE * y) return 'x';
  if (y > AXIS_DOMINANCE * x) return 'y';
}

export const Feed = memo(function Feed({ items, vision, catalogReady, entryCard, entryAhead, entryRevision, onFirstPhoto, wishes,
  feedback, onFeedback, onRate, onSavePhoto, session, start, error, onRetry, onOpen, onWishGallery, onNotice, onTag, onHome, shuffleRef }: {
  items?: Nail[]; vision?: VisionIndex; wishes: string[]; feedback?: SwipeFeedback;
  catalogReady: boolean; entryCard?: string; entryAhead?: string[]; entryRevision?: string; onFirstPhoto: () => void;
  onFeedback: (feedback: SwipeFeedback) => void;
  onRate: (key: string, action: RatedAction, dwellMs: number) => CardRating | undefined;
  onSavePhoto: (nail: Nail, image: NailImage) => void;
  session: FeedSession; start?: FeedStart; error: boolean; onRetry: () => void;
  onOpen: (nail: Nail, image: NailImage) => void; onWishGallery: () => void;
  onNotice: (message: string, undo?: () => void, duration?: number) => void;
  onTag: (tag: DetailTag) => void; onHome: () => void;
  shuffleRef: Ref<() => boolean>;
}) {
  const candidates = useMemo(() => buildClusterCandidates(items ?? [], vision), [items, vision]);
  const cards = useMemo(() => indexPhotos(candidates, vision), [candidates, vision]);
  const vocab = vision?.vocab ?? VISION_VOCAB;
  const [scenario, setScenario] = useState<FeedScenario>();
  const [scenarioOpen, setScenarioOpen] = useState(false);
  const [scenarioClosing, setScenarioClosing] = useState(false);
  const [scenarioRatings, setScenarioRatings] = useState<Record<string, RatedAction>>({});
  const regularBrowse = useRef<{ queue: SwipeQueue; previews: string[] }>(undefined);
  const scenarioControl = useRef<HTMLDivElement>(null);
  const scenarioTrigger = useRef<HTMLButtonElement>(null);
  const scenarioCloseTimer = useRef<number | undefined>(undefined);
  const scopedCandidates = useMemo(() => scenario ? scenarioCandidates(candidates, scenario, vocab) : candidates,
    [candidates, scenario, vocab]);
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
  const [pending, setPending] = useState<PendingStep>();
  const [recipeOpen, setRecipeOpen] = useState(false);
  const [wishPulse, setWishPulse] = useState(0);
  const [similarTail, setSimilarTail] = useState<string[]>([]);
  const [hint, setHint] = useState(() => getStored(HINT_KEY, false) ? 3 : getStored(HINT_PROGRESS_KEY, 0));
  const [announcement, setAnnouncement] = useState('');
  const [edgeMessage, setEdgeMessage] = useState('');
  const feedHome = useRef<HTMLDivElement>(null);
  const aura = useRef<HTMLDivElement>(null);
  const gesture = useRef<Gesture | undefined>(undefined);
  const queuedVertical = useRef<{ key: string; offset: Direction } | undefined>(undefined);
  const wheelGesture = useRef<WheelGesture | undefined>(undefined);
  const suppressClick = useRef(false);
  const animating = useRef(false);
  const flight = useRef<Animation>(undefined);
  const bounce = useRef<Animation>(undefined);
  const animationTimer = useRef<number | undefined>(undefined);
  const edgeTimer = useRef<number | undefined>(undefined);
  const shownAt = useRef(0);
  const currentKey = queue.keys[queue.currentIndex];
  const current = cards.get(currentKey);
  function ratingAt(key: string) {
    return scenario ? scenarioRatings[key] ?? 'neutral' : ratingFor(feedback, key);
  }
  const currentRating = ratingAt(currentKey);
  const auraColor = current?.image.dominantColor;
  useLayoutEffect(() => {
    const surface = aura.current;
    if (!surface || !auraColor) return;
    const active = surface.dataset.layer;
    if (active && surface.style.getPropertyValue(`--aura-${active}`) === auraColor) return;
    const next = active === 'base' ? 'top' : 'base';
    surface.style.setProperty(`--aura-${next}`, auraColor);
    surface.dataset.layer = next;
  }, [auraColor]);
  const previous = cards.get(queue.keys[queue.currentIndex - 1]);
  const profile = useMemo(() => feedback && tasteFromFeedback(feedback, cards), [feedback, cards]);
  const personaPicks = useMemo(() => {
    if (!recipeOpen || !profile || profile.effectiveSteps < 6) return [];
    const seen = new Set([...queue.keys, ...(regularBrowse.current?.queue.keys ?? []), ...wishes, ...Object.keys(feedback?.ratings ?? {})]
      .flatMap(key => { const card = cards.get(key); return card ? [card.clusterKey] : []; }));
    return topTasteMatches(candidates, profile, seen);
  }, [cards, candidates, feedback, profile, queue.keys, recipeOpen, wishes]);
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
    ?? (current && profile && feedback ? previewNext(queue, scopedCandidates, cards, profile, feedback) : undefined),
  [nextKey, previews, queue, cards, scopedCandidates, current, profile, feedback]);
  const forward = useMemo(() => {
    const history = queue.keys.slice(queue.currentIndex + 1, queue.currentIndex + 1 + LOOKAHEAD)
      .flatMap(key => { const card = cards.get(key); return card ? [card] : []; });
    return [...history, ...(previews.length ? previews : !history.length && upcoming ? [upcoming] : [])].slice(0, LOOKAHEAD);
  }, [queue.currentIndex, queue.keys, cards, previews, upcoming]);
  const mediaCards = useMemo(() => {
    const historyBack: ClusterCard[] = [];
    for (let offset = 1; offset <= BACKBUFFER; offset++) {
      if (queue.currentIndex - offset < 0) break;
      const card = cards.get(queue.keys[queue.currentIndex - offset]);
      if (card) historyBack.push(card);
    }
    return [...new Map([current, upcoming, previous, ...forward.slice(0, 4), ...historyBack, ...forward.slice(4)]
      .flatMap(card => card ? [[wishKey(card.nail, card.image), card] as const] : [])).values()];
  }, [cards, current, forward, previous, queue.currentIndex, queue.keys, upcoming]);
  const mediaSources = useMemo(() => mediaCards.map(card => feedPhotoAsset(card.image)), [mediaCards]);
  const activeSource = current && feedPhotoAsset(current.image);
  const { media, settle: settlePhoto, retry: retryPhotos } = useFeedMedia(mediaSources, activeSource, firstPhotoReady);
  const activeMediaState = activeSource ? media.get(activeSource)?.state : undefined;

  useEffect(() => {
    if (!firstPhotoReady && (activeMediaState === 'loaded' || activeMediaState === 'failed')) markFirstPhotoReady();
  }, [activeMediaState, firstPhotoReady, markFirstPhotoReady]);

  useEffect(() => {
    if (!firstPhotoReady || !current || !profile || !feedback || animation) return;
    const needed = LOOKAHEAD - (queue.keys.length - queue.currentIndex - 1);
    if (previews.length >= needed) return;
    const fill = () => {
      const staged = previews.length ? previews : !nextKey && upcoming ? [upcoming] : [];
      const keys = staged.map(card => wishKey(card.nail, card.image));
      const projected: SwipeQueue = { ...queue, keys: [...queue.keys, ...keys], currentIndex: queue.keys.length + keys.length - 1 };
      while (keys.length < needed && keys.length < staged.length + 5) {
        const next = previewNext(projected, scopedCandidates, cards, profile, feedback);
        if (!next) break;
        const key = wishKey(next.nail, next.image);
        keys.push(key);
        projected.keys.push(key);
        projected.currentIndex++;
        projected.exploreBoostSteps = Math.max(0, projected.exploreBoostSteps - 1);
      }
      if (previewKeys.length === keys.length && previewKeys.every((key, index) => key === keys[index])) return;
      if (!scenario) session.ahead = keys;
      setPreviewKeys(keys);
    };
    const idle = window.requestIdleCallback?.(fill, { timeout: 200 });
    if (idle !== undefined) return () => window.cancelIdleCallback(idle);
    const timer = window.setTimeout(fill, 0);
    return () => window.clearTimeout(timer);
  }, [firstPhotoReady, current, profile, feedback, animation, queue, previews, previewKeys, nextKey, upcoming, scopedCandidates, cards, session, scenario]);

  useEffect(() => {
    if (!firstPhotoReady || !entryRevision || !current || animation || scenario) return;
    const batch = packSwipeBatch(previous ? [current, previous, ...forward] : [current, ...forward], vision);
    setStored(SWIPE_ENTRY_KEY, { revision: entryRevision, ...batch, ahead: forward.map(card => wishKey(card.nail, card.image)) });
  }, [firstPhotoReady, entryRevision, current, previous, forward, vision, animation, scenario]);

  function remember(next: SwipeQueue) {
    if (scenario) return;
    session.queue = next;
    setStored(SWIPE_QUEUE_KEY, next);
  }

  function showQueue(next: SwipeQueue) {
    remember(next);
    setQueue(next);
  }

  useLayoutEffect(() => {
    if (!items || animating.current) return;
    if (scenario) {
      if (start && start.token !== regularBrowse.current?.queue.startToken) closeScenario();
      return;
    }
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
          setSimilarTail(recommendations);
          session.ahead = [];
          setPreviewKeys([]);
        } else {
          setSimilarTail([]);
          next = { ...next, keys, currentIndex };
        }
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
  }, [items, cards, catalogReady, start?.token, feedback, motion?.phase, scenario]);

  useLayoutEffect(() => {
    shownAt.current = performance.now();
  }, [currentKey]);

  useEffect(() => () => {
    window.clearTimeout(animationTimer.current);
    window.clearTimeout(edgeTimer.current);
    window.clearTimeout(scenarioCloseTimer.current);
    flight.current?.cancel();
    bounce.current?.cancel();
  }, []);

  function toggleScenarioMenu(next?: boolean) {
    const open = next ?? (!scenarioOpen || scenarioClosing);
    window.clearTimeout(scenarioCloseTimer.current);
    if (open) {
      setScenarioClosing(false);
      setScenarioOpen(true);
      return;
    }
    if (!scenarioOpen) return;
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setScenarioOpen(false);
      setScenarioClosing(false);
      return;
    }
    setScenarioClosing(true);
    scenarioCloseTimer.current = window.setTimeout(() => {
      setScenarioOpen(false);
      setScenarioClosing(false);
    }, 135);
  }

  useEffect(() => {
    if (!scenarioOpen) return;
    const dismiss = (event: Event) => {
      if (!scenarioControl.current?.contains(event.target as Node)) toggleScenarioMenu(false);
    };
    document.addEventListener('pointerdown', dismiss);
    return () => document.removeEventListener('pointerdown', dismiss);
  }, [scenarioOpen]);

  function chooseScenario(next: FeedScenario) {
    if (!profile || !feedback || animating.current) return;
    const results = scenarioCandidates(candidates, next, vocab);
    const round = { ...emptySwipeQueue(), startToken: queue.startToken };
    const first = previewNext(round, results, cards, profile, feedback);
    if (!first) {
      onNotice('暂时没有符合这个场景的款式');
      return;
    }
    regularBrowse.current ??= { queue, previews: previewKeys };
    window.clearTimeout(scenarioCloseTimer.current);
    setScenario(next);
    setScenarioClosing(false);
    setScenarioOpen(false);
    setScenarioRatings({});
    setPreviewKeys([]);
    setEdgeMessage('');
    setQueue({ ...round, keys: [wishKey(first.nail, first.image)] });
    setAnnouncement(`${next.label}。${first.nail.title}`);
    scenarioTrigger.current?.focus();
  }

  function closeScenario() {
    const regular = regularBrowse.current;
    if (!regular) return;
    regularBrowse.current = undefined;
    window.clearTimeout(scenarioCloseTimer.current);
    setScenario(undefined);
    setScenarioClosing(false);
    setScenarioOpen(false);
    setScenarioRatings({});
    setEdgeMessage('');
    setQueue(regular.queue);
    setPreviewKeys(regular.previews);
    scenarioTrigger.current?.focus();
  }

  function completeHint(axis: Axis) {
    const next = hint | (axis === 'x' ? 1 : 2);
    if (next === hint) return;
    setHint(next);
    setStored(HINT_PROGRESS_KEY, next);
    if (next === 3) setStored(HINT_KEY, true);
  }

  useImperativeHandle(shuffleRef, () => () => {
    if (!current || !profile || !feedback || animating.current || gesture.current) return false;
    const alternatives = scopedCandidates.filter(card => card.clusterKey !== upcoming?.clusterKey);
    const pick = (from: SwipeQueue) => previewNext(from, alternatives, cards, profile, feedback)
      ?? previewNext(from, scopedCandidates, cards, profile, feedback);
    let from = queue;
    let next = previews.find(card => card.clusterKey !== upcoming?.clusterKey) ?? pick(from);
    if (!next && catalogReady) {
      from = { ...queue, keys: [currentKey], currentIndex: 0 };
      next = pick(from);
    }
    if (!next) return false;

    const currentIndex = from.currentIndex + 1;
    const keys = [...from.keys];
    const insertedKey = wishKey(next.nail, next.image);
    keys.splice(currentIndex, 0, insertedKey);
    setEdgeMessage('');
    setAnnouncement(`已换顺序。${next.nail.title}`);
    if (!scenario) session.ahead = [];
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
    const timeout = next.phase === 'advance' && matchMedia('(pointer: coarse)').matches
      ? TOUCH_ANIMATION_FALLBACK_MS : ANIMATION_FALLBACK_MS;
    animationTimer.current = window.setTimeout(() => finishAnimation(next), timeout);
  }

  function dragStampFor(axis: Axis, delta: number, targetOpacity?: number): StampOverlay | undefined {
    if (axis !== 'x' || Math.abs(delta) <= 20) return undefined;
    const action: RatedAction = delta > 0 ? 'like' : 'dislike';
    return {
      action,
      cancel: action === currentRating,
      opacity: targetOpacity ?? clamp((Math.abs(delta) - 20) / 65, 0, 1),
    };
  }

  function returnCard() {
    if (drag) animate({
      phase: 'return', axis: drag.axis, touch: drag.touch, preview: drag.preview,
      stamp: dragStampFor(drag.axis, drag.delta, 0),
    });
  }

  function advance(neighbor: ClusterCard, offset: Direction, rating?: SwipeRating) {
    if (!rating) completeHint('y');
    window.clearTimeout(edgeTimer.current);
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
    const stamp = rating && drag?.axis === 'x' ? dragStampFor('x', drag.delta, 1) : undefined;
    animate({ phase: 'advance', axis: rating ? 'x' : 'y', direction: rating?.direction ?? offset, queue: next, touch: drag?.touch, stamp });
  }

  function readyNeighbor(offset: Direction, preferred?: ClusterCard) {
    const planned = offset === 1 ? upcoming : previous;
    if (preferred && media.get(feedPhotoAsset(preferred.image))?.state === 'loaded'
      && (preferred === planned || (offset === 1 && !queue.keys[queue.currentIndex + 1] && forward.includes(preferred)))) {
      return preferred;
    }
    if (planned && media.get(feedPhotoAsset(planned.image))?.state === 'loaded') return planned;
    // Recorded queue positions, including a return to the last photo, are never skipped.
    if (offset === 1 && !queue.keys[queue.currentIndex + 1]) {
      return forward.find(card => media.get(feedPhotoAsset(card.image))?.state === 'loaded');
    }
  }

  function step(offset: Direction, rating?: SwipeRating, preferred?: ClusterCard) {
    if (animating.current || pending) return;
    const planned = offset === 1 ? upcoming : previous;
    if (!planned) {
      returnCard();
      if (offset === 1 && !catalogReady && error) onRetry();
      announceEdge(offset, rating?.message);
      return;
    }
    const ready = readyNeighbor(offset, preferred);
    if (ready) {
      advance(ready, offset, rating);
      return;
    }
    retryPhotos();
    returnCard();
    window.clearTimeout(edgeTimer.current);
    const notice = '正在准备图片…';
    setEdgeMessage(notice);
    setAnnouncement(rating ? `${rating.message}。${notice}` : notice);
    setPending({ key: currentKey, offset, rating });
  }

  const resolvePending = useEffectEvent(() => {
    if (!pending) return;
    if (pending.key !== currentKey) { setPending(undefined); return; }
    if (animating.current) return;
    const ready = readyNeighbor(pending.offset);
    if (!ready) return;
    setPending(undefined);
    advance(ready, pending.offset, pending.rating);
  });

  useEffect(() => { resolvePending(); }, [animation, currentKey, media, pending, upcoming]);

  const replayVertical = useEffectEvent(() => {
    const queued = queuedVertical.current;
    if (!queued || animating.current) return;
    queuedVertical.current = undefined;
    if (queued.key === currentKey) step(queued.offset);
  });

  useEffect(() => { replayVertical(); }, [animation, currentKey]);

  useEffect(() => {
    if (!pending) return;
    const timer = window.setTimeout(() => {
      setPending(undefined);
      const notice = '图片还在加载，稍后再滑';
      setEdgeMessage(notice);
      setAnnouncement(notice);
      edgeTimer.current = window.setTimeout(() => setEdgeMessage(''), 1800);
    }, SWIPE_WAIT_MS);
    return () => window.clearTimeout(timer);
  }, [pending]);

  const handleWheel = useEffectEvent((event: WheelEvent) => {
    if (!current || recipeOpen || scenarioOpen || gesture.current || event.defaultPrevented
      || event.ctrlKey || event.metaKey || event.shiftKey) return;
    const unit = event.deltaMode === WheelEvent.DOM_DELTA_LINE ? 16
      : event.deltaMode === WheelEvent.DOM_DELTA_PAGE ? feedHome.current?.clientHeight ?? window.innerHeight : 1;
    if (!event.deltaX && !event.deltaY) return;

    const deltaY = event.deltaY * unit;
    let active = wheelGesture.current;
    const reversed = Boolean(active?.stepped && active.dy && deltaY && Math.sign(deltaY) !== Math.sign(active.dy) && Math.abs(deltaY) >= 16);
    const reTriggered = Boolean(active?.stepped && active.decayed && Math.abs(deltaY) > Math.max(26, active.lastAbsDy * 2.2));
    if (!active || event.timeStamp - active.time > WHEEL_IDLE_MS || (!animating.current && (reversed || reTriggered))) {
      active = { time: event.timeStamp, dx: 0, dy: 0, stepped: false, lastAbsDy: 0, decayed: false };
      wheelGesture.current = active;
    }
    if (active.stepped && Math.abs(deltaY) < active.lastAbsDy * 0.7 && Math.abs(deltaY) < 20) active.decayed = true;
    active.lastAbsDy = Math.abs(deltaY);
    active.time = event.timeStamp;
    active.dx += event.deltaX * unit;
    active.dy += deltaY;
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

  function celebrateLike(card: ClusterCard) {
    const home = feedHome.current;
    if (!home || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const origin = home.querySelector('.swipe-card[data-position="0"] .swipe-like')?.getBoundingClientRect();
    const destination = home.querySelector('.header-wish')?.getBoundingClientRect();
    const bead = home.querySelector<HTMLElement>('.wish-flight');
    if (!origin || !destination || !bead) return;
    const from = [origin.x + origin.width / 2, origin.y + origin.height / 2];
    const to = [destination.x + destination.width / 2, destination.y + destination.height / 2];
    const bend = [(from[0] + to[0]) * 0.5 + 30, Math.max(16, to[1] - 50)];
    const color = card.vision && colorSwatches[vocab.colors[card.vision.pc]];
    bead.style.setProperty('--swatch', color || card.image.dominantColor);
    flight.current?.cancel();
    const frames = Array.from({ length: 9 }, (_, index) => {
      const t = index / 8;
      const point = from.map((value, i) => (1 - t) ** 2 * value + 2 * (1 - t) * t * bend[i] + t ** 2 * to[i]);
      return {
        transform: `translate3d(${point[0]}px,${point[1]}px,0) translate(-50%,-50%) rotate(${t * 48 - 25}deg) scale(${1 - t * 0.7})`,
        opacity: t < 0.8 ? Math.min(1, 0.2 + t * 6) : (1 - t) * 5,
      };
    });
    flight.current = bead.animate(frames, { duration: 420, easing: 'cubic-bezier(.3,.1,.6,1)' });
    navigator.vibrate?.(10);
  }

  function bounceCurrentCard(direction: Direction) {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const card = feedHome.current?.querySelector<HTMLElement>('.swipe-card[data-position="0"]');
    if (!card) return;
    bounce.current?.cancel();
    bounce.current = card.animate([
      { transform: 'translate3d(0, 0, 0) rotate(0deg)' },
      { transform: `translate3d(${direction * 22}px, 0, 0) rotate(${direction * 1.6}deg)`, offset: 0.38 },
      { transform: `translate3d(${direction * -4}px, 0, 0) rotate(${direction * -0.3}deg)`, offset: 0.76 },
      { transform: 'translate3d(0, 0, 0) rotate(0deg)' },
    ], { duration: 220, easing: 'cubic-bezier(.22, .78, .35, 1)' });
  }

  function rate(action: RatedAction, preferred?: ClusterCard) {
    if (!current || animating.current || pending) return;
    const result = scenario ? ratingAt(currentKey) === action ? 'neutral' : action
      : onRate(currentKey, action, performance.now() - shownAt.current);
    if (!result) {
      returnCard();
      return;
    }
    if (scenario) {
      setScenarioRatings(ratings => {
        const next = { ...ratings };
        if (result === 'neutral') delete next[currentKey];
        else next[currentKey] = result;
        return next;
      });
      if (result === 'like' && !wishes.includes(currentKey)) onSavePhoto(current.nail, current.image);
    }
    completeHint('x');
    const message = result === 'like' ? '已喜欢' : result === 'dislike' ? '已标为不喜欢'
      : action === 'like' ? '已取消喜欢' : '已取消不喜欢';
    if (result === 'like') {
      setWishPulse(value => value + 1);
      if (!wishes.includes(currentKey)) celebrateLike(current);
    }
    const direction: Direction = action === 'like' ? 1 : -1;
    if (result === 'neutral') {
      window.clearTimeout(edgeTimer.current);
      setEdgeMessage('');
      setAnnouncement(message);
      if (drag) returnCard();
      else bounceCurrentCard(direction);
      return;
    }
    step(1, { direction, message }, preferred);
  }

  const handleKey = useEffectEvent((event: KeyboardEvent) => {
    const target = event.target;
    if (!current || event.defaultPrevented || event.isComposing || event.altKey || event.ctrlKey || event.metaKey
      || document.querySelector('dialog[open]') || (target instanceof Element &&
        target.closest('input, textarea, select, [contenteditable]:not([contenteditable="false"])'))) return;
    const key = event.key.toLowerCase();
    if (scenarioOpen) {
      if (key === 'escape') {
        toggleScenarioMenu(false);
        scenarioTrigger.current?.focus();
      }
      return;
    }
    if ((key === 'enter' || key === ' ') && target instanceof Element && target.closest('button, a, summary')) return;
    const actions: Record<string, () => void> = {
      arrowright: () => rate('like'), l: () => rate('like'),
      arrowleft: () => rate('dislike'), x: () => rate('dislike'),
      arrowup: () => step(1), k: () => step(1), arrowdown: () => step(-1), j: () => step(-1),
      enter: open, ' ': open,
      z: () => step(-1), backspace: () => step(-1),
    };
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
    const interruptingReturn = animating.current && animation?.phase === 'return' ? animation : undefined;
    const afterSlide = animation?.phase === 'advance' && animation.axis === 'y' && event.pointerType === 'touch'
      ? animation.queue.keys[animation.queue.currentIndex] : undefined;
    if (!current || event.button !== 0 || !event.isPrimary || (animating.current && !afterSlide && !interruptingReturn) || pending) return;
    suppressClick.current = false;
    if (event.clientX < SWIPE_EDGE || event.clientX > window.innerWidth - SWIPE_EDGE) return;
    const card = event.currentTarget.querySelector('.swipe-card[data-position="0"]');
    const pivot = card?.getBoundingClientRect() ?? event.currentTarget.getBoundingClientRect();
    const bounds = card?.querySelector('.swipe-picture')?.getBoundingClientRect() ?? pivot;
    const computedPivot = {
      x: clamp((event.clientX - pivot.left) / pivot.width, 0, 1),
      y: clamp((event.clientY - pivot.top) / pivot.height, 0, 1),
    };
    if (interruptingReturn) {
      window.clearTimeout(animationTimer.current);
      animating.current = false;
      bounce.current?.cancel();
      const matrix = card ? new DOMMatrixReadOnly(getComputedStyle(card).transform) : undefined;
      const touchPivot = interruptingReturn.touch?.pivot ?? computedPivot;
      let liveX = matrix?.m41 ?? 0;
      let liveY = matrix?.m42 ?? 0;
      if (matrix && card instanceof HTMLElement && card.clientWidth && card.clientHeight) {
        const ox = (touchPivot.x - 0.5) * card.clientWidth;
        const oy = (touchPivot.y - 0.5) * card.clientHeight;
        liveX = matrix.m41 - ox + (ox * matrix.a + oy * matrix.c);
        liveY = matrix.m42 - oy + (ox * matrix.b + oy * matrix.d);
      }
      const liveDelta = interruptingReturn.axis === 'x' ? liveX : liveY;
      const horizontalThreshold = Math.min(96, 0.24 * bounds.width);
      const verticalThreshold = Math.min(84, 0.16 * bounds.height);
      const locked = Math.abs(liveDelta) >= 2;
      const cancelKnee = horizontalThreshold * 0.65;
      const cancelingLive = interruptingReturn.axis === 'x' && (liveDelta >= 0 ? 'like' : 'dislike') === currentRating;
      const baseRawX = locked && interruptingReturn.axis === 'x'
        ? (cancelingLive && Math.abs(liveDelta) > cancelKnee
          ? Math.sign(liveDelta) * (cancelKnee + (Math.abs(liveDelta) - cancelKnee) / 0.42)
          : liveDelta)
        : 0;
      const atEdgeReturn = interruptingReturn.axis === 'y' && !interruptingReturn.preview.card;
      const baseRawY = locked && interruptingReturn.axis === 'y'
        ? (atEdgeReturn ? invertRubberBandEdge(liveDelta) : liveDelta)
        : 0;
      const baseCross = locked && interruptingReturn.axis === 'x' ? clamp(liveY, -42, 42) : 0;
      gesture.current = {
        pointer: event.pointerId,
        x: event.clientX,
        y: event.clientY,
        baseRawX,
        baseRawY,
        baseCross,
        caughtReturn: true,
        time: performance.now(),
        horizontalThreshold,
        verticalThreshold,
        moved: Math.abs(liveDelta) >= TAP_SLOP,
        pivot: touchPivot,
        axis: locked ? interruptingReturn.axis : undefined,
        preview: locked ? interruptingReturn.preview.card : undefined,
        previewOffset: locked ? interruptingReturn.preview.offset : undefined,
      };
      if (locked) {
        event.currentTarget.setPointerCapture(event.pointerId);
        setMotion({
          phase: 'drag', axis: interruptingReturn.axis, delta: liveDelta,
          touch: { cross: baseCross, pivot: touchPivot },
          preview: interruptingReturn.preview,
        });
      } else {
        setMotion(undefined);
      }
      return;
    }
    gesture.current = {
      pointer: event.pointerId, x: event.clientX, y: event.clientY, time: performance.now(),
      horizontalThreshold: Math.min(96, 0.24 * bounds.width),
      verticalThreshold: Math.min(84, 0.16 * bounds.height), moved: false,
      pivot: computedPivot, afterSlide,
    };
  }

  function move(event: PointerEvent<HTMLElement>) {
    const active = gesture.current;
    if (!active || active.pointer !== event.pointerId) return;
    const freshDx = event.clientX - active.x, freshDy = event.clientY - active.y;
    const distance = Math.hypot(freshDx, freshDy);
    if (distance >= TAP_SLOP) active.moved = true;
    if (!active.axis && distance >= AXIS_LOCK_DISTANCE) {
      active.axis = dominantAxis(freshDx, freshDy);
      if (active.axis) event.currentTarget.setPointerCapture(event.pointerId);
    }
    if (!active.axis || animating.current || (active.afterSlide && active.axis === 'x')) return;
    const rawDx = (active.baseRawX ?? 0) + freshDx;
    const rawDy = (active.baseRawY ?? 0) + freshDy;
    const offset = active.axis === 'y' && rawDy > 0 ? -1 : 1;
    if (!active.preview || active.previewOffset !== offset) active.preview = readyNeighbor(offset);
    active.previewOffset = offset;
    const atEdge = active.axis === 'y' && !active.preview;
    let delta = active.axis === 'x' ? rawDx : rawDy;
    const cancelingDrag = active.axis === 'x' && (rawDx >= 0 ? 'like' : 'dislike') === currentRating;
    const cancelKnee = active.horizontalThreshold * 0.65;
    if (cancelingDrag && Math.abs(rawDx) > cancelKnee) {
      delta = Math.sign(rawDx) * (cancelKnee + (Math.abs(rawDx) - cancelKnee) * 0.42);
    }
    setMotion({ phase: 'drag', axis: active.axis, delta: atEdge ? rubberBandEdge(delta) : delta,
      touch: { cross: clamp((active.baseCross ?? 0) + freshDy * 0.18, -42, 42), pivot: active.pivot },
      preview: { card: active.preview, offset } });
  }

  function end(event: PointerEvent<HTMLElement>, cancelled = false) {
    const active = gesture.current;
    if (!active || active.pointer !== event.pointerId) return;
    gesture.current = undefined;
    const freshDx = event.clientX - active.x, freshDy = event.clientY - active.y;
    const freshDistance = Math.hypot(freshDx, freshDy);
    const rawDx = (active.baseRawX ?? 0) + freshDx;
    const rawDy = (active.baseRawY ?? 0) + freshDy;
    const horizontal = Math.abs(rawDx), vertical = Math.abs(rawDy);
    const freshHorizontal = Math.abs(freshDx), freshVertical = Math.abs(freshDy);
    suppressClick.current = cancelled || active.moved || freshDistance >= TAP_SLOP;
    if (active.caughtReturn && freshDistance < TAP_SLOP) {
      returnCard();
      return;
    }
    if (!cancelled && active.axis) {
      const duration = Math.max(1, performance.now() - active.time);
      const axisValid = active.caughtReturn
        ? Math.abs(active.axis === 'x' ? freshDx : freshDy) >= TAP_SLOP
        : active.axis === dominantAxis(rawDx, rawDy);
      if (axisValid && active.axis === 'x' && !active.afterSlide) {
        const passedDistance = horizontal >= active.horizontalThreshold
          && (!active.caughtReturn || (freshHorizontal >= TAP_SLOP && Math.sign(freshDx) === Math.sign(rawDx)));
        const passedVelocity = freshHorizontal >= 42 && duration < 260 && freshHorizontal / duration >= 0.55
          && dominantAxis(freshDx, freshDy) === 'x' && Math.sign(freshDx) === Math.sign(rawDx);
        if (passedDistance || passedVelocity) {
          rate(rawDx > 0 ? 'like' : 'dislike', active.preview);
          return;
        }
      }
      if (axisValid && active.axis === 'y') {
        const passedDistance = vertical >= active.verticalThreshold
          && (!active.caughtReturn || (freshVertical >= TAP_SLOP && Math.sign(freshDy) === Math.sign(rawDy)));
        const passedVelocity = freshVertical >= 42 && duration < 240
          && dominantAxis(freshDx, freshDy) === 'y' && Math.sign(freshDy) === Math.sign(rawDy);
        if (passedDistance || passedVelocity) {
          const offset = rawDy < 0 ? 1 : -1;
          if (active.afterSlide && (animating.current || active.afterSlide !== currentKey)) {
            queuedVertical.current = { key: active.afterSlide, offset };
          } else step(offset, undefined, active.preview);
          return;
        }
      }
    }
    returnCard();
  }

  function open() {
    if (!current || animating.current) return;
    onOpen(current.nail, current.image);
  }

  function closeRecipe() {
    setRecipeOpen(false);
  }

  function resetRecipe() {
    const resetQueue = { ...(regularBrowse.current?.queue ?? queue), exploreBoostSteps: 0 };
    if (scenario) closeScenario();
    session.ahead = [];
    session.queue = resetQueue;
    setStored(SWIPE_QUEUE_KEY, resetQueue);
    setPreviewKeys([]);
    onFeedback(emptySwipeFeedback());
    setQueue(resetQueue);
    closeRecipe();
    onNotice('已重置偏好，想做清单已保留');
  }

  function exploreRecipe() {
    if (!scenario) session.ahead = [];
    setPreviewKeys([]);
    showQueue({ ...queue, keys: queue.keys.slice(0, queue.currentIndex + 1), exploreBoostSteps: 8 });
    closeRecipe();
    onNotice('已开启探索模式，接下来 8 张将多看不同风格');
  }

  function cardStyle(position: -1 | 0 | 1): CSSProperties {
    if (motion?.axis === 'x') {
      const delta = drag?.delta ?? 0;
      if (position === 0) {
        const distance = motion.phase === 'advance'
          ? `calc(${motion.direction} * (100% + 12vh))` : `${delta}px`;
        const touch = motion.touch;
        const rotation = (touch && touch.pivot.y < 0.5 ? -1 : 1)
          * (motion.phase === 'advance' ? motion.direction * 12 : clamp(delta * 0.045, -12, 12));
        const cross = motion.phase === 'return' ? 0 : touch?.cross ?? 0;
        return {
          transform: `translate3d(${distance},${cross}px,0) rotate(${rotation}deg)`,
          transformOrigin: touch && `${touch.pivot.x * 100}% ${touch.pivot.y * 100}%`,
        };
      }
      if (position === 1) {
        const canceling = drag ? (drag.delta >= 0 ? 'like' : 'dislike') === currentRating : false;
        const reveal = motion.phase === 'advance' ? 1 : canceling ? 0 : clamp(Math.abs(delta) / 140, 0, 1);
        return { transform: `scale(${0.97 + reveal * 0.03})`, opacity: 0.86 + reveal * 0.14 };
      }
    }
    const slide = animation?.phase === 'advance' && animation.axis === 'y' ? animation.direction : 0;
    const relative = position - slide;
    const delta = drag?.axis === 'y' ? drag.delta : 0;
    return { transform: `translate3d(0,calc(${relative * 100}% + ${relative * CARD_GAP + delta}px),0)` };
  }

  const stamp = drag ? dragStampFor(drag.axis, drag.delta) : animation?.stamp;
  const steps = profile?.effectiveSteps ?? 0;
  const preferredColor = profile && steps >= 6 ? tasteRecipe(profile).topColors[0] : undefined;
  const preview = motion?.phase === 'drag' || motion?.phase === 'return' ? motion.preview : undefined;
  const visibleCards = [[-1, preview?.offset === -1 ? preview.card : previous], [0, current],
    [1, preview?.offset === 1 ? preview.card : upcoming]] as const;
  const displayed = new Set(visibleCards.flatMap(([, card]) => card ? [wishKey(card.nail, card.image)] : []));
  const buffer = mediaCards.filter(card => !displayed.has(wishKey(card.nail, card.image))
    && media.has(feedPhotoAsset(card.image)));
  const mountedCards = [...visibleCards, ...buffer.map(card => ['buffer', card] as const)];

  return <div ref={feedHome} className="feed-home" data-interacting={Boolean(motion) || undefined}>
    <div ref={aura} className="feed-aura" aria-hidden="true" />
    <BrowseHeader wishCount={wishes.length} wishPulse={wishPulse} onWish={onWishGallery} onHome={onHome}>
      <div className="feed-header-actions">
        <div className="feed-scene" ref={scenarioControl}>
          <button ref={scenarioTrigger} type="button" className="icon-button feed-scene-trigger" aria-expanded={scenarioOpen && !scenarioClosing}
            aria-label={scenario ? `场景灵感 · ${scenario.label}` : '场景灵感'} aria-controls="feed-scenes" title="场景灵感"
            data-active={Boolean(scenario) || undefined} disabled={!catalogReady || !profile || Boolean(animation)}
            onClick={() => toggleScenarioMenu()}>
            <IconSwap second={Boolean(scenario)} firstIcon={<Compass size={18} />} secondIcon={<span>{scenario?.emoji ?? '✨'}</span>} />
            {scenario && <span className="feed-scene-name" aria-hidden="true">{scenario.label}</span>}
          </button>
          {scenarioOpen && <div id="feed-scenes" className="feed-scenes" role="group" aria-label="场景灵感"
            data-closing={scenarioClosing || undefined} inert={scenarioClosing || undefined}>
            <p>只挑当下场合的灵感，不打乱你的日常配方</p>
            <div className="feed-scene-options">{feedScenarios.map(option => <button type="button" key={option.id}
              className="pill" aria-pressed={scenario?.id === option.id} onClick={() => chooseScenario(option)}>
              <span aria-hidden="true">{option.emoji}</span> {option.label}
            </button>)}</div>
            {scenario && <button className="text-button" type="button" onClick={closeScenario}><X size={15} />结束场景</button>}
          </div>}
        </div>
        <button type="button" className="taste-toggle" aria-label="审美配方"
          aria-description={steps < 6 ? `已评价 ${steps} / 6 张` : preferredColor}
          disabled={!profile || Boolean(animation)} onClick={() => { toggleScenarioMenu(false); setRecipeOpen(true); }}>
          <span className="taste-chip">
            <Sparkles size={15} aria-hidden="true" /><span>{preferredColor ? `配方 · ${preferredColor}` : '审美配方'}</span>
            {steps < 6 && <small className="mono" aria-hidden="true">{steps}/6</small>}
          </span>
        </button>
      </div>
    </BrowseHeader>
    <Swatch color="#C58E9B" className="wish-flight" />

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
        <div className="swipe-stack" data-sliding={animation?.phase}
          onTransitionEnd={event => {
            if (animation && animating.current && event.propertyName === 'transform'
              && event.target instanceof HTMLElement && event.target.matches('.swipe-card[data-position="0"]')) {
              finishAnimation(animation);
            }
          }}>
          {mountedCards.map(([position, card]) => {
            if (!card) return null;
            const key = wishKey(card.nail, card.image);
            const reason = position === 0 ? explainCardMatch(card, profile, vocab, {
              scenarioLabel: scenario?.label,
              similar: similarTail.includes(key),
              explore: !scenario && queue.exploreBoostSteps > 0,
            }) : undefined;
            return <FeedCard key={key} card={card} position={position} vocab={vocab}
              rating={position === 'buffer' ? 'neutral' : ratingAt(key)}
              stamp={position === 0 ? stamp : undefined} style={position === 'buffer' ? undefined : cardStyle(position)}
              dragging={position === 'buffer' ? undefined : Boolean(drag)}
              matchReason={reason}
              onStepBack={position === 0 ? () => step(-1) : undefined}
              canStepBack={position === 0 ? Boolean(previous) && !animating.current && !pending : false}
              onOpen={position === 0 ? open : undefined} onRate={position === 0 ? rate : undefined} catalogReady={catalogReady}
              loadPhoto={media.has(feedPhotoAsset(card.image))} onPhotoSettled={settlePhoto} />;
          })}
          {edgeMessage && <p className="swipe-edge-message">{edgeMessage}</p>}
        </div>
        {hint !== 3 && <p className="swipe-hint">
          {!(hint & 2) && '↑ 下一张　↓ 上一张'}{hint === 0 && '　'}{!(hint & 1) && '← 不喜欢　→ 喜欢'}
        </p>}
      </> : <div className="feed-end">
        {!items ? (error
          ? <><h2>加载失败</h2><button type="button" className="button" onClick={onRetry}>重试</button></>
          : <p role="status">正在铺开今日灵感…</p>)
          : <h2>暂时没有可浏览的款式</h2>}
      </div>}
    </main>

    <div role="status" className="sr-only">{announcement}</div>
    {recipeOpen && profile && <Dialog title="我的审美配方" className="taste-recipe" onClose={closeRecipe}>
      <header className="taste-recipe-header">
        <h2><Sparkles size={21} /> 我的审美配方</h2>
        <CloseButton onClose={closeRecipe} />
      </header>
      <ToolBoundary onClose={closeRecipe} inline>
        <Suspense fallback={<ToolLoading onClose={closeRecipe} inline />}>
          <FeedRecipe profile={profile} vocab={vocab} onTag={onTag} picks={personaPicks} onClose={closeRecipe}
            onPick={({ nail, image }) => onOpen(nail, image)} onReset={resetRecipe} onExplore={exploreRecipe} />
        </Suspense>
      </ToolBoundary>
    </Dialog>}
  </div>;
});
