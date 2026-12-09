export const dimensions = ['styles', 'shapes', 'moods'] as const;
export type Dimension = typeof dimensions[number];
export type Taxonomy = Record<Dimension, string[]>;
export type Catalog = Record<Dimension, { label: string; options: { label: string }[] }>;

export interface NailImage {
  src: string;
  feedSrc?: string;
  width: number;
  height: number;
  dominantColor: string;
  imageId?: string;
  wishlisted?: boolean;
}

export interface Nail {
  id: string;
  xhsNoteId: string;
  sourceUrl: string;
  sourceType: 'image' | 'video_cover';
  title: string;
  noteText: string;
  authorName: string;
  images: NailImage[];
  palette: string[];
  taxonomy: Taxonomy;
  customTags: string[];
  siteTags?: string[];
  wishlisted?: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface Library {
  version: number;
  updatedAt: string | null;
  items: Nail[];
  feedPreviewVersion?: string;
}

export interface Filters {
  taxonomy: Taxonomy;
  colors: string[];
  q: string;
  wish: boolean;
  expand?: boolean;
}

export const emptyTaxonomy = (): Taxonomy => ({ styles: [], shapes: [], moods: [] });
export const emptyFilters = (): Filters => ({ taxonomy: emptyTaxonomy(), colors: [], q: '', wish: false, expand: false });

export function asset(path: string) {
  return `${import.meta.env.BASE_URL}${path}`;
}

export function dataAsset(name: string, revision?: string) {
  return asset(`data/${name}.json${revision ? `?v=${encodeURIComponent(revision)}` : ''}`);
}

export interface DataMeta { revision: string; updatedAt: string | null }
export type NoteDetails = Pick<Nail, 'noteText' | 'authorName' | 'sourceUrl' | 'createdAt' | 'updatedAt' | 'xhsNoteId'>;

async function fetchData(name: string, signal?: AbortSignal, priority?: RequestPriority, revision?: string) {
  const url = dataAsset(name, revision);
  // The worker can claim the page while an earlier, uncontrolled request is in flight.
  const cacheDirectly = import.meta.env.PROD && !__STUDIO__ && 'caches' in window && !navigator.serviceWorker?.controller;
  const response = await fetch(url, { signal, cache: revision ? 'force-cache' : 'no-cache', priority });
  if (cacheDirectly && response.ok) {
    const copy = response.clone();
    await caches.open('yike-browse-data').then(cache => cache.put(url, copy)).catch(() => {});
  }
  return response;
}

function readResponse<T>(response: Response): Promise<T> {
  if (!response.ok) throw new Error('加载失败');
  return response.json() as Promise<T>;
}

export async function readData<T>(name: string, signal?: AbortSignal, priority?: RequestPriority, revision?: string) {
  return readResponse<T>(await fetchData(name, signal, priority, revision));
}

export async function readOptionalData<T>(name: string, signal?: AbortSignal, priority?: RequestPriority, revision?: string): Promise<T | undefined> {
  const response = await fetchData(name, signal, priority, revision);
  if (response.status === 404) return undefined;
  return readResponse<T>(response);
}

export function noteDetailsShard(nailId: string) {
  let hash = 0;
  for (const char of nailId) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  return hash % 256;
}

export function noteDetailsData(nailId: string, revision: string) {
  return `notes-detail/${revision}/${noteDetailsShard(nailId)}`;
}

export function getStored<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) as T : fallback;
  } catch {
    return fallback;
  }
}

export function setStored(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

export function filtersFromUrl(params: URLSearchParams): Filters {
  const taxonomy = emptyTaxonomy();
  for (const key of dimensions) taxonomy[key] = [...new Set(params.getAll(key).filter(Boolean))];
  return {
    taxonomy,
    colors: [...new Set(params.getAll('colors').filter(Boolean))],
    q: params.get('q') ?? '',
    wish: params.get('wish') === '1',
    expand: params.get('designs') === 'all',
  };
}

export function writeFilters(params: URLSearchParams, filters: Filters) {
  for (const key of dimensions) {
    params.delete(key);
    for (const value of filters.taxonomy[key]) params.append(key, value);
  }
  params.delete('colors');
  for (const color of filters.colors) params.append('colors', color);
  if (filters.q) params.set('q', filters.q);
  else params.delete('q');
  if (filters.wish) params.set('wish', '1');
  else params.delete('wish');
  if (filters.expand && !filters.wish) params.set('designs', 'all');
  else params.delete('designs');
}

export function matchesNail(nail: Nail, filters: Filters, photoTerms: string[] = []) {
  if (!dimensions.every(key => !filters.taxonomy[key].length ||
    filters.taxonomy[key].some(tag => nail.taxonomy[key].includes(tag)))) return false;

  const query = filters.q.trim().toLocaleLowerCase();
  if (!query) return true;
  const haystack = [
    nail.title, nail.noteText, ...nail.customTags, ...dimensions.flatMap(key => nail.taxonomy[key]), ...photoTerms,
  ].join(' ').toLocaleLowerCase();
  return query.split(/\s+/).every(word => haystack.includes(word));
}

export function imageId(image: NailImage) {
  return image.imageId || image.src;
}

export function photoAsset(image: NailImage) {
  const url = asset(image.src);
  return image.imageId ? `${url}?v=${encodeURIComponent(image.imageId)}` : url;
}

export function feedPhotoAsset(image: NailImage) {
  return image.feedSrc ? photoAsset({ ...image, src: image.feedSrc }) : photoAsset(image);
}

export function feedPreviewPath(src: string, version: string) {
  if (!/^media\/nails\/[\w-]+\/[\w.-]+\.webp$/.test(src) || !/^[\w-]+$/.test(version)) return;
  return src.replace('media/nails/', `media/feed/${version}/`);
}

export function wishedByStudio(nail: Nail, image: NailImage) {
  return Boolean(image.wishlisted || (nail.wishlisted && nail.images[0]?.src === image.src));
}

export function wishKey(nail: Nail, image: NailImage) {
  return JSON.stringify([nail.id, imageId(image)]);
}

export function toggleValue(values: string[], value: string) {
  return values.includes(value) ? values.filter(item => item !== value) : [...values, value];
}

export function wordCount(count: number) {
  return new Intl.NumberFormat('zh-CN').format(count);
}

export function updateUrl(change: (params: URLSearchParams) => void, replace = false, state: unknown = replace ? history.state : null) {
  const url = new URL(location.href);
  change(url.searchParams);
  if (url.href === location.href) return;
  if (replace) history.replaceState(state, '', url);
  else history.pushState(state, '', url);
}
