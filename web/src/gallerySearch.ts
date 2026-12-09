import { dimensions, wishKey, type Catalog, type Filters, type Nail, type NailImage, type Taxonomy } from './data';
import { readPhotoVision, type PhotoVision } from './photoVision';
import type { VisionIndex } from './recommend';

const chineseWords = typeof Intl.Segmenter === 'function' ? new Intl.Segmenter('zh', { granularity: 'word' }) : undefined;

interface GalleryPhoto {
  image: NailImage;
  key: string;
  visual?: PhotoVision;
  labels?: Taxonomy;
  search: string;
}

interface GalleryNote {
  nail: Nail;
  photos: GalleryPhoto[];
  cover: GalleryPhoto;
  search: string;
}

export function extendGalleryCatalog(catalog: Catalog, vision?: VisionIndex): Catalog {
  if (!vision) return catalog;
  const labels = { styles: [...vision.vocab.luster, ...vision.vocab.craft], shapes: vision.vocab.shape, moods: vision.vocab.vibe };
  return {
    styles: extend('styles'), shapes: extend('shapes'), moods: extend('moods'),
  };

  function extend(group: keyof Catalog) {
    const options = [...new Set([...catalog[group].options.map(option => option.label), ...labels[group]])].map(label => ({ label }));
    return { ...catalog[group], options };
  }
}

export function buildGalleryIndex(items: Nail[], vision?: VisionIndex, noteSearch?: Record<string, string>): GalleryNote[] {
  return items.flatMap(nail => {
    const photos = nail.images.map(image => {
      const key = wishKey(nail, image);
      const visual = readPhotoVision(image, vision);
      if (!visual?.usable) return { image, key, visual, search: '' };
      const labels = {
        styles: [...visual.taxonomy.styles, ...visual.luster, ...visual.craft],
        shapes: visual.shape ? [...visual.taxonomy.shapes, visual.shape] : visual.taxonomy.shapes,
        moods: [...visual.taxonomy.moods, ...visual.vibe],
      };
      const search = [visual.caption, ...visual.colors, ...visual.qualities, ...dimensions.flatMap(group => labels[group])]
        .join(' ').toLocaleLowerCase();
      return { image, key, visual, labels, search };
    });
    if (!photos.length) return [];
    const cover = photos.find(photo => !photo.visual || (photo.visual.usable && photo.visual.shotType !== 'multi_style_collage'))
      ?? photos.find(photo => photo.visual?.usable) ?? photos[0];
    const search = [nail.title, noteSearch?.[nail.id] ?? nail.noteText, ...nail.customTags, ...(nail.siteTags ?? []),
      ...dimensions.flatMap(group => nail.taxonomy[group])].join(' ').toLocaleLowerCase();
    return [{ nail, photos, cover, search }];
  });
}

export function galleryMatches(index: GalleryNote[], filters: Filters, wishes: ReadonlySet<string>) {
  const query = filters.q.trim().toLocaleLowerCase();
  const tokens = query.split(/\s+/).filter(Boolean).flatMap(token => {
    if (!chineseWords || !/^\p{Script=Han}+$/u.test(token)) return [token];
    const words = Array.from(chineseWords.segment(token), part => part.segment);
    return words.every(word => word.length > 1) ? words : [token];
  });
  const hasFilters = tokens.length > 0 || filters.colors.length > 0 || dimensions.some(group => filters.taxonomy[group].length > 0);
  const matches: Array<GalleryPhoto & { nail: Nail }> = [];
  for (const note of index) {
    const { nail, photos, cover, search } = note;
    if (!filters.wish && !hasFilters) {
      matches.push({ ...cover, nail });
      continue;
    }
    let bestPhoto: GalleryPhoto | undefined;
    let bestScore = -Infinity;
    const noteTokens = tokens.filter(token => !search.includes(token));
    for (const photo of photos) {
      if (filters.wish ? !wishes.has(photo.key) : photo.visual && !photo.visual.usable) continue;
      if (!noteTokens.every(token => photo.search.includes(token))) continue;
      const colors = photo.visual?.usable ? photo.visual.colors : [];
      if (filters.colors.length && !filters.colors.some(label => colors.includes(label))) continue;
      let photoDimensions = 0;
      const qualifies = dimensions.every(group => {
        const selected = filters.taxonomy[group];
        if (!selected.length) return true;
        if (selected.some(label => photo.labels?.[group].includes(label))) {
          photoDimensions++;
          return true;
        }
        return selected.some(label => nail.taxonomy[group].includes(label));
      });
      if (!qualifies) continue;
      if (filters.wish) {
        matches.push({ ...photo, nail });
        continue;
      }
      const visualTokens = tokens.filter(token => photo.search.includes(token)).length;
      const primaryColor = colors[0] && filters.colors.includes(colors[0]);
      const quality = photo.visual?.shotType === 'multi_style_collage' ? 0 : 1;
      const score = photoDimensions * 8 + visualTokens * 8 + (primaryColor ? 4 : 0)
        + (query && photo.search.includes(query) ? 4 : 0) + quality * 2 + (photo.visual?.representative ? 1 : 0);
      if (score > bestScore) {
        bestPhoto = photo;
        bestScore = score;
      }
    }
    if (bestPhoto) matches.push({ ...bestPhoto, nail });
  }
  return matches;
}
