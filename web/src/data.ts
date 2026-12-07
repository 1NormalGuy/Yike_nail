export const dimensions = ['styles', 'shapes', 'moods'] as const;
export type Dimension = typeof dimensions[number];
export type Taxonomy = Record<Dimension, string[]>;
export type Catalog = Record<Dimension, { label: string; options: { label: string }[] }>;

export interface NailImage {
  src: string;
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
}

export interface Filters {
  taxonomy: Taxonomy;
  q: string;
  wish: boolean;
}

export const emptyTaxonomy = (): Taxonomy => ({ styles: [], shapes: [], moods: [] });
export const emptyFilters = (): Filters => ({ taxonomy: emptyTaxonomy(), q: '', wish: false });

export function asset(path: string) {
  return `${import.meta.env.BASE_URL}${path}`;
}

export async function readData<T>(name: string, signal?: AbortSignal, priority?: RequestPriority): Promise<T> {
  const response = await fetch(asset(`data/${name}.json`), { signal, cache: 'no-cache', priority });
  if (!response.ok) throw new Error('加载失败');
  return response.json() as Promise<T>;
}

export async function readOptionalData<T>(name: string, signal?: AbortSignal, priority?: RequestPriority): Promise<T | undefined> {
  const response = await fetch(asset(`data/${name}.json`), { signal, cache: 'no-cache', priority });
  if (response.status === 404) return undefined;
  if (!response.ok) throw new Error('加载失败');
  return response.json() as Promise<T>;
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
  return { taxonomy, q: params.get('q') ?? '', wish: params.get('wish') === '1' };
}

export function writeFilters(params: URLSearchParams, filters: Filters) {
  for (const key of dimensions) {
    params.delete(key);
    for (const value of filters.taxonomy[key]) params.append(key, value);
  }
  if (filters.q) params.set('q', filters.q);
  else params.delete('q');
  if (filters.wish) params.set('wish', '1');
  else params.delete('wish');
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
