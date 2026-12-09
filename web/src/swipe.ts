import { getStored, imageId, wishedByStudio, wishKey, type Nail, type NailImage } from './data';
import {
  emptyTasteProfile, initTasteEngine, pickNextCluster, recordRating, undoSwipe,
  type ClusterCard, type RatedAction, type TasteProfileState, type VisionIndex,
} from './recommend';

export const SWIPE_FEEDBACK_KEY = 'yike-swipe-feedback-v1';
export const SWIPE_QUEUE_KEY = 'yike-swipe-queue-v1';
export const SWIPE_ENTRY_KEY = 'yike-swipe-entry-v1';
export type CardRating = 'neutral' | RatedAction;

type Prior = Pick<TasteProfileState, 'posteriors' | 'effectiveSteps' | 'seededFromWishes' | 'recentNegatives'>;

interface Rating {
  action: RatedAction;
  dwellMs: number;
  timestamp: number;
  addedWish: boolean;
}

export interface SwipeFeedback {
  version: 1;
  prior: Prior;
  ratings: Record<string, Rating>;
}

export interface SwipeQueue {
  version: 1;
  keys: string[];
  currentIndex: number;
  exploreBoostSteps: number;
  startToken?: number;
}

export interface SwipeBatch {
  items: Nail[];
  vision?: VisionIndex;
}

export interface SwipeEntryBatch extends SwipeBatch {
  firstKey: string;
  ahead?: string[];
}

export interface SwipeEntry {
  revision: string;
  updatedAt: string | null;
  catalogRevision?: string;
  batch?: SwipeEntryBatch;
  pending?: Promise<SwipeEntryBatch | undefined>;
}

declare global {
  interface Window { __yikeSwipeEntry?: SwipeEntry }
}

type CardsByPhoto = ReadonlyMap<string, ClusterCard>;

export function packSwipeBatch(cards: ClusterCard[], vision?: VisionIndex): SwipeBatch {
  const notes = new Map<string, Nail>();
  const labels: VisionIndex['items'] = {};
  for (const { nail, image, vision: label } of cards) {
    let note = notes.get(nail.id);
    if (!note) {
      note = { ...nail, noteText: '', authorName: '', sourceUrl: '', wishlisted: false, images: [] };
      notes.set(nail.id, note);
    }
    const id = imageId(image);
    if (!note.images.some(photo => imageId(photo) === id)) note.images.push({ ...image, wishlisted: wishedByStudio(nail, image) || undefined });
    if (label) labels[id] = label;
  }
  return { items: [...notes.values()], vision: vision && { ...vision, items: labels } };
}

export function emptySwipeFeedback(): SwipeFeedback {
  return { version: 1, prior: tastePrior(emptyTasteProfile()), ratings: {} };
}

export function emptySwipeQueue(): SwipeQueue {
  return { version: 1, keys: [], currentIndex: 0, exploreBoostSteps: 0 };
}

export function readSwipeFeedback() {
  const saved = getStored<SwipeFeedback | undefined>(SWIPE_FEEDBACK_KEY, undefined);
  if (saved?.version === 1 && saved.ratings && saved.prior?.posteriors &&
    Number.isSafeInteger(saved.prior.effectiveSteps) && Array.isArray(saved.prior.recentNegatives)) return saved;
  return undefined;
}

export function readSwipeQueue() {
  const saved = getStored<SwipeQueue | undefined>(SWIPE_QUEUE_KEY, undefined);
  if (saved?.version === 1 && Array.isArray(saved.keys) && saved.keys.every(key => typeof key === 'string')
    && Number.isSafeInteger(saved.currentIndex) && Number.isSafeInteger(saved.exploreBoostSteps)) {
    const { version, keys, currentIndex, exploreBoostSteps, startToken } = saved;
    return startToken === undefined
      ? { version, keys, currentIndex, exploreBoostSteps }
      : { version, keys, currentIndex, exploreBoostSteps, startToken };
  }
  return undefined;
}

function tastePrior({ posteriors, effectiveSteps, seededFromWishes, recentNegatives }: TasteProfileState): Prior {
  return { posteriors, effectiveSteps, seededFromWishes, recentNegatives };
}

export function initializeSwipe(nails: Nail[], vision: VisionIndex | undefined, wishes: string[], candidates: ClusterCard[]) {
  const legacy = initTasteEngine(nails, vision, wishes, candidates);
  const queue = emptySwipeQueue();
  const ratings: SwipeFeedback['ratings'] = {};
  // The old history knows the photo and action, but does not retain its dwell time.
  // Rewind those recoverable votes so they can be replayed and edited individually.
  if (legacy.undoStack.every(entry => entry.previousPosteriors && Array.isArray(entry.previousNegatives))) {
    for (const entry of legacy.undoStack) {
      const key = JSON.stringify([entry.nailId, entry.imageId]);
      if (!queue.keys.includes(key)) queue.keys.push(key);
      if (entry.action !== 'skip') {
        delete ratings[key];
        ratings[key] = {
          action: entry.action, timestamp: entry.timestamp, dwellMs: 1500,
          addedWish: entry.addedWish && wishes.includes(key),
        };
      }
    }
    queue.exploreBoostSteps = legacy.exploreBoostSteps;
    while (legacy.undoStack.length) undoSwipe(legacy, []);
    queue.currentIndex = Math.max(0, queue.keys.length - 1);
  }
  const feedback: SwipeFeedback = { version: 1, prior: tastePrior(legacy), ratings };
  return { feedback, queue };
}

export function indexPhotos(candidates: ClusterCard[], vision?: VisionIndex): CardsByPhoto {
  const result = new Map<string, ClusterCard>();
  const photosByNote = new Map<string, Map<string, NailImage>>();
  for (const candidate of candidates) {
    const { nail, image, allImageIds } = candidate;
    let photos = photosByNote.get(nail.id);
    if (!photos) {
      photos = new Map(nail.images.map(photo => [imageId(photo), photo]));
      photosByNote.set(nail.id, photos);
    }
    for (const id of allImageIds) {
      const photo = photos.get(id);
      if (!photo) continue;
      result.set(wishKey(nail, photo), photo === image
        ? candidate : { ...candidate, image: photo, vision: vision?.items[id] });
    }
  }
  return result;
}

export function reconcileSwipeQueue(queue: SwipeQueue, cards: CardsByPhoto): SwipeQueue {
  const keys = queue.keys.filter(key => cards.has(key));
  const index = queue.keys.slice(0, queue.currentIndex + 1).filter(key => cards.has(key)).length - 1;
  const currentIndex = Math.max(0, Math.min(keys.length - 1, index));
  if (keys.length === queue.keys.length && currentIndex === queue.currentIndex) return queue;
  return { ...queue, keys, currentIndex };
}

export function ratingFor(feedback: SwipeFeedback | undefined, key: string): CardRating {
  return feedback?.ratings[key]?.action ?? 'neutral';
}

export function toggleSwipeRating(feedback: SwipeFeedback, key: string, action: RatedAction,
  dwellMs: number, wishes: string[], timestamp = Date.now()) {
  const previous = feedback.ratings[key];
  const rating: CardRating = previous?.action === action ? 'neutral' : action;
  const addedWish = rating === 'like' && !wishes.includes(key);
  const ratings = { ...feedback.ratings };
  delete ratings[key];
  if (rating !== 'neutral') ratings[key] = { action: rating, dwellMs, timestamp, addedWish };
  const nextWishes = addedWish ? [...wishes, key]
    : previous?.addedWish && wishes.includes(key) ? wishes.filter(wish => wish !== key) : wishes;
  return { feedback: { ...feedback, ratings }, rating, wishes: nextWishes };
}

export function releaseSwipeWish(feedback: SwipeFeedback, key: string) {
  const rating = feedback.ratings[key];
  if (!rating?.addedWish) return feedback;
  return { ...feedback, ratings: { ...feedback.ratings, [key]: { ...rating, addedWish: false } } };
}

export function tasteFromFeedback(feedback: SwipeFeedback, cards: CardsByPhoto) {
  const profile = { ...emptyTasteProfile(), ...feedback.prior, posteriors: { ...feedback.prior.posteriors } };
  const ratedClusters = new Map<string, { card: ClusterCard; rating: Rating }>();
  // A photo may become a member of the same cluster as another rated photo after reindexing.
  for (const [key, rating] of Object.entries(feedback.ratings)) {
    const card = cards.get(key);
    if (!card) continue;
    ratedClusters.delete(card.clusterKey);
    ratedClusters.set(card.clusterKey, { card, rating });
  }
  for (const { card, rating } of ratedClusters.values()) {
    recordRating(profile, card, rating.action, rating.dwellMs, rating.timestamp);
  }
  return profile;
}

export function previewNext(queue: SwipeQueue, candidates: ClusterCard[], cards: CardsByPhoto,
  profile: TasteProfileState, feedback: SwipeFeedback, random = Math.random) {
  const seen = queue.keys.flatMap(key => {
    const card = cards.get(key);
    return card ? [card.clusterKey] : [];
  });
  const current = queue.keys[queue.currentIndex];
  return pickNextCluster(candidates, {
    ...profile, recentWindowKeys: seen.slice(-3), swipes: seen.length, exploreBoostSteps: queue.exploreBoostSteps,
  }, seen, random, feedback.ratings[current]?.action);
}
