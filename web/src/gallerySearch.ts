import { dimensions, imageId, wishKey, type Catalog, type Filters, type Nail, type NailImage, type Taxonomy } from './data';
import { readPhotoVision, type PhotoVision } from './photoVision';
import type { VisionIndex } from './recommend';

const chineseWords = typeof Intl.Segmenter === 'function' ? new Intl.Segmenter('zh', { granularity: 'word' }) : undefined;

export const MANICURE_SYNONYMS: Record<string, readonly string[]> = {
  裸色: ['裸粉', '豆沙', '奶白', '米杏', '冰透', '裸透', '偏浅', '温柔'],
  裸粉: ['裸粉豆沙', '裸透', '豆沙', '蜜桃腮红'],
  豆沙: ['裸粉豆沙', '裸粉'],
  奶茶: ['奶白米杏', '奶透', '焦糖美拉德', '米杏', '燕麦'],
  奶白: ['奶白米杏', '奶透玉脂', '米杏'],
  米杏: ['奶白米杏', '奶油', '奶白'],
  果冻: ['冰透果冻', '冰透原色', '冰透', '奶透玉脂', '清透'],
  冰透: ['冰透原色', '冰透果冻', '清透', '奶透玉脂', '裸透'],
  清透: ['冰透', '冰透果冻', '极浅清透', '清透纯欲', '春夏清透'],
  纯欲: ['清透纯欲', '约会纯欲', '蜜桃腮红', '腮红'],
  显白: ['偏暖显白', '酒红车厘子', '焦糖美拉德', '猫眼'],
  黄皮: ['偏暖显白', '酒红车厘子', '焦糖美拉德'],
  酒红: ['酒红车厘子', '车厘子', '红'],
  车厘子: ['酒红车厘子', '酒红'],
  美拉德: ['焦糖美拉德', '琥珀', '棕', '咖'],
  焦糖: ['焦糖美拉德', '琥珀', '美拉德'],
  咖色: ['焦糖美拉德', '棕', '美拉德'],
  棕色: ['焦糖美拉德', '琥珀', '咖'],
  芋泥: ['芋泥灰紫', '紫'],
  紫色: ['芋泥灰紫', '芋泥', '紫'],
  雾霾蓝: ['雾霾冰蓝', '蓝'],
  蓝色: ['雾霾冰蓝', '冰蓝', '蓝'],
  抹茶: ['抹茶森绿', '绿'],
  牛油果: ['抹茶森绿', '绿'],
  绿色: ['抹茶森绿', '抹茶', '绿'],
  黑色: ['乌梅酷黑', '黑', '暗黑酷飒'],
  暗黑: ['乌梅酷黑', '暗黑酷飒', '甜酷'],
  银色: ['碎钻银灰', '银'],
  金色: ['香槟流金', '金银箔', '金'],
  香槟: ['香槟流金', '细闪'],
  多巴胺: ['多巴胺撞色', '撞色'],
  蜜桃: ['蜜桃腮红', '粉'],
  鹅黄: ['奶油鹅黄', '黄'],
  猫眼: ['玻璃珠猫眼', '丝绒宽猫眼', '猫眼极光'],
  玻璃珠: ['玻璃珠猫眼', '猫眼'],
  丝绒: ['丝绒宽猫眼', '猫眼', '磨砂'],
  极光: ['极光偏光粉', '猫眼极光', '偏光'],
  镜面: ['水光镜面', '液态金属镜面'],
  磨砂: ['哑光磨砂绒雾', '哑光', '丝绒'],
  哑光: ['哑光磨砂绒雾', '磨砂'],
  法式: ['法式微笑边', '法式经典', '法式'],
  腮红: ['腮红中心晕染', '渐变腮红', '蜜桃腮红'],
  渐变: ['渐变过渡', '渐变腮红'],
  晕染: ['晕染水彩', '水彩大理石晕染', '琥珀玳瑁晕染', '腮红中心晕染'],
  水彩: ['水彩大理石晕染', '晕染水彩'],
  大理石: ['水彩大理石晕染', '晕染'],
  琥珀: ['琥珀玳瑁晕染', '焦糖美拉德'],
  玳瑁: ['琥珀玳瑁晕染', '琥珀'],
  蝴蝶结: ['立体蝴蝶结'],
  珍珠: ['小珍珠点缀', '立体浮雕·珍珠'],
  水波纹: ['捏雕立体水波纹', '立体'],
  浮雕: ['立体浮雕·珍珠', '捏雕立体水波纹', '立体'],
  捏雕: ['捏雕立体水波纹', '立体'],
  满钻: ['大颗水钻满钻', '重工满饰华丽'],
  水钻: ['大颗水钻满钻', '细闪碎钻砂', '钻'],
  细闪: ['细闪碎钻砂', '碎钻闪粉', '碎钻'],
  碎钻: ['细闪碎钻砂', '碎钻闪粉', '碎钻银灰'],
  手绘: ['手绘花卉植物', '手绘趣味图案', '手绘插画'],
  小花: ['手绘花卉植物', '花卉'],
  格纹: ['格纹毛呢肌理'],
  小香风: ['格纹毛呢肌理', '小珍珠点缀', '富家千金'],
  豹纹: ['动物纹豹纹'],
  跳色: ['跳色搭配'],
  纯色: ['纯色单涂', '极简纯色'],
  极简: ['极简纯色', '纯色单涂'],
  短甲: ['短圆甲', '短方圆', '日常短甲', '超短齐指'],
  短款: ['短圆甲', '短方圆', '日常短甲'],
  长甲: ['修长杏仁甲', '芭蕾梯形甲', '修饰中长甲', '欧美超长甲'],
  延长: ['修长杏仁甲', '芭蕾梯形甲', '修饰中长甲'],
  杏仁: ['修长杏仁甲', '杏仁甲'],
  方圆: ['短方圆'],
  短圆: ['短圆甲'],
  芭蕾: ['芭蕾梯形甲', '长芭蕾·梯形'],
  梯形: ['芭蕾梯形甲', '长芭蕾·梯形'],
  穿戴甲: ['穿戴甲'],
  通勤: ['温柔通勤', '韩系奶油'],
  上班: ['温柔通勤', '日常短甲'],
  约会: ['约会纯欲', '清透纯欲', '蜜桃腮红'],
  新娘: ['新娘轻奢', '庆典新娘'],
  婚甲: ['新娘轻奢', '庆典新娘'],
  秋冬: ['秋冬氛围', '复古港风', '焦糖美拉德', '酒红车厘子'],
  春夏: ['春夏清透', '日系森女', '清透纯欲'],
  夏日: ['春夏清透', '冰透果冻', '雾霾冰蓝'],
};

const SINGLE_PREFIX_ALIASES: Record<string, readonly string[]> = {
  白: ['奶白米杏', '奶白', '白'],
  红: ['酒红车厘子', '酒红', '蜜桃腮红', '红'],
  粉: ['裸粉豆沙', '蜜桃腮红', '粉'],
  紫: ['芋泥灰紫', '芋泥', '紫'],
  蓝: ['雾霾冰蓝', '冰蓝', '蓝'],
  绿: ['抹茶森绿', '抹茶', '绿'],
  黑: ['乌梅酷黑', '黑'],
  黄: ['奶油鹅黄', '黄'],
  金: ['香槟流金', '金银箔', '金'],
  银: ['碎钻银灰', '银'],
  短: ['短圆甲', '短方圆', '日常短甲', '超短齐指'],
  长: ['修长杏仁甲', '芭蕾梯形甲', '修饰中长甲', '欧美超长甲'],
};

const FILLER_TERMS = new Set(['美甲', '指甲', '款式', '合集']);
const DICT_TERMS = Object.keys(MANICURE_SYNONYMS).sort((a, b) => b.length - a.length);

function splitDomainSlice(text: string): string[] | undefined {
  if (!text) return [];
  for (const term of DICT_TERMS) {
    if (!text.startsWith(term)) continue;
    const rest = splitDomainSlice(text.slice(term.length));
    if (rest) return [term, ...rest];
  }
  for (const filler of FILLER_TERMS) {
    if (!text.startsWith(filler)) continue;
    const rest = splitDomainSlice(text.slice(filler.length));
    if (rest) return [filler, ...rest];
  }
  const first = text[0];
  if (first in SINGLE_PREFIX_ALIASES && text.length > 1) {
    const rest = splitDomainSlice(text.slice(1));
    if (rest) return [first, ...rest];
  }
  return undefined;
}

function expandTerm(term: string): string[] {
  const aliases = SINGLE_PREFIX_ALIASES[term] ?? MANICURE_SYNONYMS[term];
  return aliases ? [...new Set([term, ...aliases])] : [term];
}

export function tokenizeNailQuery(query: string): string[][] {
  const normalized = query.trim().toLocaleLowerCase();
  if (!normalized) return [];
  const rawTokens = normalized.split(/\s+/).filter(Boolean).flatMap(token => {
    const domain = splitDomainSlice(token);
    if (domain?.length) {
      const meaningful = domain.filter(part => !FILLER_TERMS.has(part));
      return meaningful.length ? meaningful : [token];
    }
    if (!chineseWords || !/^\p{Script=Han}+$/u.test(token)) return [token];
    const words = Array.from(chineseWords.segment(token), part => part.segment);
    return words.every(word => word.length > 1) ? words : [token];
  });
  return rawTokens.map(expandTerm);
}

interface GalleryPhoto {
  image: NailImage;
  key: string;
  clusterId: number;
  visual?: PhotoVision;
  labels?: Taxonomy;
  search: string;
}

interface GalleryNote {
  nail: Nail;
  photos: GalleryPhoto[];
  cover: GalleryPhoto;
  clusters: GalleryPhoto[];
  search: string;
}

export interface GalleryMatch extends GalleryPhoto {
  nail: Nail;
  relevance: number;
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
      const id = imageId(image);
      const clusterId = vision?.items[id]?.cid ?? -1;
      const visual = readPhotoVision(image, vision);
      if (!visual?.usable) return { image, key, clusterId, visual, search: '' };
      const labels = {
        styles: [...visual.taxonomy.styles, ...visual.luster, ...visual.craft],
        shapes: visual.shape ? [...visual.taxonomy.shapes, visual.shape] : visual.taxonomy.shapes,
        moods: [...visual.taxonomy.moods, ...visual.vibe],
      };
      const search = [visual.caption, ...visual.colors, ...visual.qualities, ...dimensions.flatMap(group => labels[group])]
        .join(' ').toLocaleLowerCase();
      return { image, key, clusterId, visual, labels, search };
    });
    if (!photos.length) return [];
    const cover = photos.find(photo => !photo.visual || (photo.visual.usable && photo.visual.shotType !== 'multi_style_collage'))
      ?? photos.find(photo => photo.visual?.usable) ?? photos[0];
    const clusterMap = new Map<number, GalleryPhoto>();
    const unclustered: GalleryPhoto[] = [];
    for (const photo of photos) {
      if (photo.visual && !photo.visual.usable) continue;
      if (photo.clusterId < 0) {
        if (!photo.visual) unclustered.push(photo);
        continue;
      }
      const existing = clusterMap.get(photo.clusterId);
      if (!existing
        || (photo.visual?.representative && !existing.visual?.representative)
        || (existing.visual?.shotType === 'multi_style_collage' && photo.visual?.shotType !== 'multi_style_collage')) {
        clusterMap.set(photo.clusterId, photo);
      }
    }
    const clusters = clusterMap.size || unclustered.length ? [...clusterMap.values(), ...unclustered] : [cover];
    const search = [nail.title, noteSearch?.[nail.id] ?? nail.noteText, ...nail.customTags, ...(nail.siteTags ?? []),
      ...dimensions.flatMap(group => nail.taxonomy[group])].join(' ').toLocaleLowerCase();
    return [{ nail, photos, cover, clusters, search }];
  });
}

function matchesGroup(haystack: string, aliases: readonly string[]) {
  return aliases.some(alias => haystack.includes(alias));
}

export function galleryMatches(index: GalleryNote[], filters: Filters, wishes: ReadonlySet<string>): GalleryMatch[] {
  const query = filters.q.trim().toLocaleLowerCase();
  const termGroups = tokenizeNailQuery(query);
  const expandClusters = Boolean(filters.expand && !filters.wish);
  const hasFilters = termGroups.length > 0 || filters.colors.length > 0 || dimensions.some(group => filters.taxonomy[group].length > 0);
  const matches: GalleryMatch[] = [];
  for (const note of index) {
    const { nail, photos, cover, clusters, search } = note;
    if (!filters.wish && !hasFilters) {
      if (expandClusters) {
        for (const design of clusters) matches.push({ ...design, nail, relevance: 0 });
      } else {
        matches.push({ ...cover, nail, relevance: 0 });
      }
      continue;
    }
    const noteGroups = termGroups.filter(aliases => !matchesGroup(search, aliases));
    const perCluster = new Map<string, { photo: GalleryPhoto; score: number; visualHits: number }>();
    let bestPhoto: GalleryPhoto | undefined;
    let bestScore = -Infinity;
    for (const photo of photos) {
      if (filters.wish ? !wishes.has(photo.key) : photo.visual && !photo.visual.usable) continue;
      if (!noteGroups.every(aliases => matchesGroup(photo.search, aliases))) continue;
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
        matches.push({ ...photo, nail, relevance: 0 });
        continue;
      }
      const visualHits = termGroups.filter(aliases => matchesGroup(photo.search, aliases)).length;
      const titleHits = termGroups.filter(aliases => matchesGroup(nail.title.toLocaleLowerCase(), aliases)).length;
      const primaryColor = colors[0] && filters.colors.includes(colors[0]);
      const quality = photo.visual?.shotType === 'multi_style_collage' ? 0 : 1;
      const score = visualHits * 16 + photoDimensions * 12 + titleHits * 8 + (primaryColor ? 6 : 0)
        + (query && photo.search.includes(query) ? 6 : 0) + quality * 2 + (photo.visual?.representative ? 1 : 0);
      if (expandClusters) {
        const bucket = photo.clusterId >= 0 ? `cid:${photo.clusterId}` : `img:${photo.key}`;
        const existing = perCluster.get(bucket);
        if (!existing || score > existing.score) perCluster.set(bucket, { photo, score, visualHits });
      } else if (score > bestScore) {
        bestPhoto = photo;
        bestScore = score;
      }
    }
    if (expandClusters) {
      const clustersMatched = [...perCluster.values()];
      const maxVisualHits = termGroups.length
        ? clustersMatched.reduce((best, item) => Math.max(best, item.visualHits), 0)
        : 0;
      for (const { photo, score, visualHits } of clustersMatched) {
        if (maxVisualHits > 0 && visualHits !== maxVisualHits) continue;
        matches.push({ ...photo, nail, relevance: score });
      }
    } else if (bestPhoto) {
      matches.push({ ...bestPhoto, nail, relevance: bestScore });
    }
  }
  return matches;
}
