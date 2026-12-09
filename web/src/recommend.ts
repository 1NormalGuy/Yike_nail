import { getStored, imageId, setStored, wishedByStudio, wishKey, type Nail, type NailImage } from './data';

export interface VisionVocab {
  shot_type: string[];
  colors: string[];
  luster: string[];
  shape: string[];
  craft: string[];
  vibe: string[];
}

export interface CompactVisionItem {
  s: number;
  pc: number;
  sc: number;
  cd: number;
  tr: number;
  ct: number;
  lf: number[];
  nl: number;
  ns: number;
  cx: number;
  cr: number[];
  vb: number[];
  cid: number;
  rep: boolean;
  cap: string;
}

export interface VisionIndex {
  version: number;
  model: string;
  vocab: VisionVocab;
  items: Record<string, CompactVisionItem>;
}

export interface ClusterCard {
  clusterKey: string;
  nail: Nail;
  image: NailImage;
  vision?: CompactVisionItem;
  allImageIds: string[];
  meanVec: Float32Array;
  rawUnitVec: Float32Array;
}

export interface TasteRecipe {
  steps: number;
  topColors: string[];
  topQualities: string[];
  topShapes: string[];
  topCrafts: string[];
  avoidItems: string[];
}

export type RatedAction = 'like' | 'dislike';
export type SwipeAction = RatedAction | 'skip';
export interface FeaturePosterior { mu: number; tau: number }
interface RecentNegative { clusterKey: string; actionTime: number }

export interface SwipeHistoryEntry {
  clusterKey: string;
  nailId: string;
  imageId: string;
  action: SwipeAction;
  effectiveDelta: number;
  addedWish: boolean;
  previousPosteriors: Record<string, FeaturePosterior | null>;
  previousNegatives: RecentNegative[];
  previousWindow: string[];
  previousBoost: number;
  previousUpdatedAt: string;
  timestamp: number;
}

export interface TasteProfileState {
  version: 1;
  polarity: 'right-like';
  effectiveSteps: number;
  swipes: number;
  exploreBoostSteps: number;
  seededFromWishes: boolean;
  posteriors: Record<string, FeaturePosterior>;
  recentNegatives: RecentNegative[];
  consumedClusters: string[];
  skippedClusters: string[];
  recentWindowKeys: string[];
  undoStack: SwipeHistoryEntry[];
  updatedAt: string;
}

export const TASTE_KEY = 'yike-taste-profile-v1';

export const VISION_VOCAB: VisionVocab = {
  shot_type: ['single_hand', 'press_on_board', 'multi_style_collage', 'non_nail'],
  colors: ['无次色', '奶白米杏', '裸粉豆沙', '蜜桃腮红', '冰透原色', '焦糖美拉德', '酒红车厘子',
    '抹茶森绿', '雾霾冰蓝', '芋泥灰紫', '奶油鹅黄', '乌梅酷黑', '碎钻银灰', '香槟流金', '多巴胺撞色'],
  luster: ['水光镜面', '玻璃珠猫眼', '丝绒宽猫眼', '极光偏光粉', '液态金属镜面', '细闪碎钻砂', '哑光磨砂绒雾'],
  shape: ['短圆甲', '短方圆', '平直方甲', '椭圆鹅蛋甲', '修长杏仁甲', '芭蕾梯形甲', '锐利尖甲'],
  craft: ['纯色单涂', '跳色搭配', '渐变过渡', '腮红中心晕染', '法式微笑边', '琥珀玳瑁晕染',
    '水彩大理石晕染', '手绘花卉植物', '手绘趣味图案', '波点线条几何', '格纹毛呢肌理', '动物纹豹纹',
    '金银箔贝壳片', '小珍珠点缀', '立体蝴蝶结', '捏雕立体水波纹', '大颗水钻满钻', '金属星芒十字件'],
  vibe: ['温柔通勤', '清透纯欲', '复古港风', '韩系奶油', '富家千金', '暗黑酷飒', '甜酷千禧', '日系森女', '新娘轻奢', '节日氛围'],
};

export const ORDINAL = {
  cd: ['极浅清透', '偏浅柔亮', '中等明度', '偏深浓郁', '极深暗调'],
  tr: ['冰透果冻', '奶透玉脂', '实色柔和', '浓郁高饱和'],
  ct: ['偏冷清冷', '中性百搭', '偏暖显白'],
  nl: ['超短齐指', '日常短甲', '修饰中长甲', '欧美超长甲'],
  cx: ['极简纯色', '轻巧微点缀', '精致有层次', '重工满饰华丽'],
};

const COLORS = VISION_VOCAB.colors.slice(1);
const GROUPS = {
  pc: { labels: COLORS, weight: 0.26 },
  sc: { labels: COLORS, weight: 0.26 },
  cd: { labels: ORDINAL.cd, weight: 0.20 },
  tr: { labels: ORDINAL.tr, weight: 0.20 },
  ct: { labels: ORDINAL.ct, weight: 0.20 },
  nl: { labels: ORDINAL.nl, weight: 0.18 },
  ns: { labels: VISION_VOCAB.shape, weight: 0.18 },
  cx: { labels: ORDINAL.cx, weight: 0.22 },
  lf: { labels: VISION_VOCAB.luster, weight: 0.22 },
  cr: { labels: VISION_VOCAB.craft, weight: 0.22 },
  vb: { labels: VISION_VOCAB.vibe, weight: 0.06 },
  season: { labels: ['春夏', '秋冬'], weight: 0.08 },
};
type Group = keyof typeof GROUPS;
type Tags = Partial<Record<Group, number[]>>;

const groups = Object.keys(GROUPS) as Group[];
export const FEATURE_NAMES: string[] = [];
const weights: number[] = [];
const quickDislike: boolean[] = [];
const groupOffset = {} as Record<Group, number>;
for (const group of groups) {
  groupOffset[group] = FEATURE_NAMES.length;
  for (const label of GROUPS[group].labels) {
    FEATURE_NAMES.push(`${group}:${label}`);
    weights.push(GROUPS[group].weight);
    quickDislike.push(['pc', 'sc', 'cd', 'nl', 'cx'].includes(group));
  }
}
export const CHANNEL_WEIGHTS = Float32Array.from(weights);
const similarityWeights = CHANNEL_WEIGHTS.map(Math.sqrt);
const ORDINAL_SIGMA = 0.85;
const FORGET = 0.99;

function ordinalKernel(value: number, length: number) {
  const values = Array.from({ length }, (_, level) => Math.exp(-((value - level) ** 2) / (2 * ORDINAL_SIGMA ** 2)));
  const norm = Math.hypot(...values);
  return values.map(value => value / norm);
}

function tagIndices(group: Group, names: readonly (string | undefined)[]) {
  const { labels } = GROUPS[group];
  const result = new Set<number>();
  for (const name of names) {
    if (name === undefined) continue;
    const index = labels.indexOf(name);
    if (index >= 0) result.add(index);
  }
  return [...result];
}

function visionTags(record: CompactVisionItem, vocab: VisionVocab): Tags {
  return {
    pc: tagIndices('pc', [vocab.colors[record.pc]]),
    sc: tagIndices('sc', [vocab.colors[record.sc]]),
    cd: [record.cd - 1], tr: [record.tr - 1], ct: [record.ct - 1], nl: [record.nl - 1], cx: [record.cx - 1],
    ns: tagIndices('ns', [vocab.shape[record.ns]]),
    lf: tagIndices('lf', record.lf.map(index => vocab.luster[index])),
    cr: tagIndices('cr', record.cr.map(index => vocab.craft[index])),
    vb: tagIndices('vb', record.vb.map(index => vocab.vibe[index])),
  };
}

function oklab(hex: string): [number, number, number] | undefined {
  if (!/^#[\da-f]{6}$/i.test(hex)) return undefined;
  const rgb = [1, 3, 5].map(offset => parseInt(hex.slice(offset, offset + 2), 16) / 255);
  const [r, g, b] = rgb.map(c => c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [
    0.2104542553 * l + 0.7936177850 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.4285922050 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.8086757660 * s,
  ];
}

const COLOR_PROTOTYPES = ['#eee0cb', '#c28b96', '#f29c81', '#edbbae', '#9e6148', '#751e3a',
  '#60774b', '#8daac7', '#9b809f', '#efd17c', '#242126', '#a9a9ae']
  .map(hex => oklab(hex)!);

const SHAPES: Record<string, string> = {
  '短方圆': '短方圆', '短圆甲': '短圆甲', '杏仁甲': '修长杏仁甲',
  '椭圆甲': '椭圆鹅蛋甲', '长芭蕾·梯形': '芭蕾梯形甲',
};
const STYLE_CRAFTS: Record<string, string> = {
  '法式经典': '法式微笑边', '晕染水彩': '水彩大理石晕染', '渐变腮红': '渐变过渡',
  '立体浮雕·珍珠': '小珍珠点缀', '手绘插画': '手绘趣味图案', '碎钻闪粉': '大颗水钻满钻',
  '极简纯色': '纯色单涂', '千禧Y2K': '金属星芒十字件',
};
const STYLE_LUSTERS: Record<string, string> = { '猫眼极光': '玻璃珠猫眼', '碎钻闪粉': '细闪碎钻砂' };
const MOOD_VIBES: Record<string, string> = {
  '温柔通勤': '温柔通勤', '约会纯欲': '清透纯欲', '春夏清透': '清透纯欲',
  '秋冬氛围': '复古港风', '度假海岛': '日系森女', '庆典新娘': '新娘轻奢',
};

function fallbackTags(nail: Nail, image: NailImage) {
  const { styles, shapes, moods } = nail.taxonomy;
  const tags: Tags = {
    ns: tagIndices('ns', shapes.map(shape => SHAPES[shape])),
    cr: tagIndices('cr', styles.map(style => STYLE_CRAFTS[style])),
    lf: tagIndices('lf', styles.map(style => STYLE_LUSTERS[style])),
    vb: tagIndices('vb', moods.map(mood => MOOD_VIBES[mood])),
  };
  if (shapes.some(shape => shape.startsWith('短'))) tags.nl = [1];
  else if (shapes.some(shape => SHAPES[shape])) tags.nl = [2];
  if (styles.includes('极简纯色')) tags.cx = [0];
  else if (styles.includes('立体浮雕·珍珠')) tags.cx = [2];
  else if (styles.length) tags.cx = [1];

  let lab = oklab(image.dominantColor);
  const nearBlack = !lab || lab[0] < 0.24;
  if (nearBlack) lab = nail.palette.map(oklab).find(color => color && color[0] >= 0.36) ?? lab;
  if (lab) {
    const [lightness, a, b] = lab;
    let closest = 0;
    let best = Infinity;
    COLOR_PROTOTYPES.forEach(([l2, a2, b2], index) => {
      const distance = (lightness - l2) ** 2 + (a - a2) ** 2 + (b - b2) ** 2;
      if (distance < best) { best = distance; closest = index; }
    });
    tags.pc = [closest];
    tags.cd = [Math.min(4, Math.max(0, Math.floor((1 - lightness) * 6)))];
    tags.tr = [lightness > 0.82 ? 0 : lightness > 0.69 ? 1 : Math.hypot(a, b) > 0.16 ? 3 : 2];
    tags.ct = [b < -0.025 ? 0 : b > 0.04 ? 2 : 1];
  }
  return { tags, colorScale: nearBlack ? 0.40 : 0.70 };
}

function seasonTags(nail: Nail) {
  const text = [nail.title, ...nail.taxonomy.moods, ...nail.customTags, ...(nail.siteTags ?? [])].join(' ');
  const values: number[] = [];
  if (/春夏|春日|夏日|夏天/.test(text)) values.push(0);
  if (/秋冬|秋天|冬日|冬天|圣诞|跨年/.test(text)) values.push(1);
  return values;
}

interface EncodedImage {
  image: NailImage;
  vision?: CompactVisionItem;
  tags: Tags;
  colorScale: number;
}

function encodeImage(tags: Tags, colorScale: number, collage: boolean, idf: Float32Array, sum: Float32Array) {
  for (const group of groups) {
    const values = tags[group];
    if (!values?.length) continue;
    const { labels } = GROUPS[group];
    const offset = groupOffset[group];
    if (group in ORDINAL) {
      if (values[0] < 0 || values[0] >= labels.length) continue;
      const kernel = ordinalKernel(values[0], labels.length);
      const scale = ['cd', 'tr', 'ct'].includes(group) ? colorScale : 1;
      for (let i = 0; i < kernel.length; i++) sum[offset + i] += scale * kernel[i];
    } else {
      const colorGroup = group === 'pc' || group === 'sc';
      const scale = (group === 'sc' ? 0.45 : 1) * (colorGroup ? colorScale : 1)
        * (collage && (colorGroup || group === 'cr') ? 0.75 : 1);
      let squareSum = 0;
      for (const value of values) squareSum += idf[offset + value] ** 2;
      const factor = scale / Math.sqrt(squareSum);
      for (const value of values) sum[offset + value] += idf[offset + value] * factor;
    }
  }
}

function dot(a: Float32Array, b: Float32Array) {
  let result = 0;
  for (let i = 0; i < a.length; i++) result += a[i] * b[i];
  return result;
}

export function similarClusters(anchor: ClusterCard, candidates: ClusterCard[], limit = 5) {
  const seen = new Set([anchor.nail.id]);
  const selected: ClusterCard[] = [];
  const ranked = candidates.filter(card => card.nail.id !== anchor.nail.id)
    .map(card => ({ card, similarity: dot(card.rawUnitVec, anchor.rawUnitVec) }))
    .sort((a, b) => b.similarity - a.similarity);
  for (const { card } of ranked) {
    if (seen.has(card.nail.id)) continue;
    selected.push(card);
    seen.add(card.nail.id);
    if (selected.length === limit) break;
  }
  return selected;
}

const vectorsByCatalog = new WeakMap<ClusterCard[], Map<string, Float32Array>>();
const cachedCandidates = new WeakMap<Nail[], Map<VisionIndex | undefined, ClusterCard[]>>();

function catalogVectors(candidates: ClusterCard[]) {
  const existing = vectorsByCatalog.get(candidates);
  if (existing) return existing;
  const vectors = new Map(candidates.map(card => [card.clusterKey, card.rawUnitVec]));
  vectorsByCatalog.set(candidates, vectors);
  return vectors;
}

export function buildClusterCandidates(items: Nail[], visionIndex?: VisionIndex) {
  const useVision = visionIndex?.version === 1 && visionIndex.items && visionIndex.vocab ? visionIndex : undefined;
  if (items.length > 1) {
    const hit = cachedCandidates.get(items)?.get(useVision);
    if (hit) return hit;
  }
  const df = new Float32Array(FEATURE_NAMES.length);
  let imageCount = 0;
  const grouped: { nail: Nail; clusterKey: string; members: EncodedImage[] }[] = [];
  for (const nail of items) {
    const perNote = new Map<string, EncodedImage[]>();
    const season = seasonTags(nail);
    for (const image of nail.images) {
      const id = imageId(image);
      const vision = useVision?.items[id];
      if (vision?.s === 3 || vision?.cid === -1) continue;
      const key = vision && vision.cid >= 0 ? `${nail.id}::${vision.cid}` : `${nail.id}::img::${id}`;
      const labels = vision && useVision
        ? { tags: visionTags(vision, useVision.vocab), colorScale: 1 }
        : fallbackTags(nail, image);
      labels.tags.season = season;
      for (const group of groups) {
        if (group in ORDINAL) continue;
        for (const value of labels.tags[group] ?? []) df[groupOffset[group] + value]++;
      }
      imageCount++;
      const member = { image, vision, ...labels };
      const cluster = perNote.get(key);
      if (cluster) cluster.push(member);
      else perNote.set(key, [member]);
    }
    for (const [clusterKey, members] of perNote) grouped.push({ nail, clusterKey, members });
  }
  const idf = df.map(count => Math.log1p(imageCount / (1 + count)));
  const result = grouped.map(({ nail, clusterKey, members }): ClusterCard => {
    const representative = members.find(member => member.vision?.rep) ?? members[0];
    const meanVec = new Float32Array(FEATURE_NAMES.length);
    for (const member of members) encodeImage(member.tags, member.colorScale, member.vision?.s === 2, idf, meanVec);
    for (let i = 0; i < meanVec.length; i++) meanVec[i] /= members.length;
    const rawUnitVec = meanVec.map((value, i) => value * similarityWeights[i]);
    const norm = Math.sqrt(dot(rawUnitVec, rawUnitVec));
    if (norm) for (let i = 0; i < rawUnitVec.length; i++) rawUnitVec[i] /= norm;
    return {
      clusterKey, nail, image: representative.image, vision: representative.vision,
      allImageIds: members.map(member => imageId(member.image)), meanVec, rawUnitVec,
    };
  });
  if (items.length > 1) {
    let byVision = cachedCandidates.get(items);
    if (!byVision) cachedCandidates.set(items, byVision = new Map());
    byVision.set(useVision, result);
  }
  return result;
}

export function emptyTasteProfile(): TasteProfileState {
  return {
    version: 1, polarity: 'right-like', effectiveSteps: 0, swipes: 0, exploreBoostSteps: 0,
    seededFromWishes: false, posteriors: {}, recentNegatives: [], consumedClusters: [], skippedClusters: [],
    recentWindowKeys: [], undoStack: [], updatedAt: '',
  };
}

function loadTasteProfile() {
  const saved = getStored<TasteProfileState | undefined>(TASTE_KEY, undefined);
  if (saved?.version !== 1 || saved.polarity !== 'right-like' || !Number.isSafeInteger(saved.effectiveSteps)
    || !Number.isSafeInteger(saved.swipes) || !saved.posteriors
    || ![saved.recentNegatives, saved.consumedClusters, saved.skippedClusters, saved.recentWindowKeys, saved.undoStack]
      .every(Array.isArray)) return undefined;
  return saved;
}

export function saveTasteProfile(profile: TasteProfileState) {
  // Keep the whole current round in memory. Cap the saved history on disk.
  return setStored(TASTE_KEY, { ...profile, consumedClusters: profile.consumedClusters.slice(-600) });
}

function updatePosterior(profile: TasteProfileState, vector: Float32Array, reward: number, confidence: number,
  rapidDislike: boolean, seeded = false) {
  const previous: SwipeHistoryEntry['previousPosteriors'] = {};
  const decay = seeded ? 1 : FORGET;
  const prior = FORGET ** profile.effectiveSteps;
  for (let i = 0; i < vector.length; i++) {
    const key = FEATURE_NAMES[i];
    const old = profile.posteriors[key];
    const x = vector[i];
    if (!old && !x) continue;
    const mu = old?.mu ?? 0;
    const tau = old?.tau ?? prior;
    const protective = reward < 0 && mu > 0.20 && tau > 2.2 ? 0.35 : 1;
    const weight = protective * confidence * (rapidDislike && quickDislike[i] ? 1.15 : 1);
    const precision = decay * tau + weight * x * x;
    previous[key] = old ?? null;
    profile.posteriors[key] = { mu: (decay * tau * mu + weight * reward * x) / precision, tau: precision };
  }
  return previous;
}

export function initTasteEngine(items: Nail[], visionIndex: VisionIndex | undefined, wishes: readonly string[],
  candidates = buildClusterCandidates(items, visionIndex)) {
  const saved = loadTasteProfile();
  if (saved) return saved;
  const profile = emptyTasteProfile();
  const localWishes = new Set(wishes);
  for (const candidate of candidates) {
    const ids = new Set(candidate.allImageIds);
    if (candidate.nail.images.some(image => ids.has(imageId(image)) &&
      (localWishes.has(wishKey(candidate.nail, image)) || wishedByStudio(candidate.nail, image)))) {
      updatePosterior(profile, candidate.meanVec, 1, 0.45, false, true);
      profile.seededFromWishes = true;
    }
  }
  return profile;
}

export function pickNextCluster(candidates: ClusterCard[], profile: TasteProfileState,
  excludeKeys: Iterable<string> = [], random = Math.random, lastAction = profile.undoStack.at(-1)?.action) {
  const excluded = new Set(excludeKeys);
  const unavailable = new Set([...profile.consumedClusters, ...profile.skippedClusters, ...excluded]);
  const available = candidates.filter(card => !unavailable.has(card.clusterKey));
  if (!available.length) return undefined;

  const byKey = catalogVectors(candidates);
  const vectors = (keys: Iterable<string>) => [...keys].flatMap(key => {
    const vector = byKey.get(key);
    return vector ? [vector] : [];
  });
  const maxSimilarity = (vector: Float32Array, other: Float32Array[]) =>
    other.reduce((best, neighbor) => Math.max(best, dot(vector, neighbor)), 0);

  if (profile.effectiveSteps < 5 && !profile.seededFromWishes) {
    const seeds = vectors(new Set([
      ...profile.undoStack.slice(-5).map(entry => entry.clusterKey), ...profile.recentWindowKeys, ...[...excluded].slice(-5),
    ]));
    const first = Math.floor(random() * available.length);
    let selected = available[first];
    let best = seeds.length ? maxSimilarity(selected.rawUnitVec, seeds) : 0;
    if (!seeds.length) return selected;
    for (const candidate of available) {
      const similarity = maxSimilarity(candidate.rawUnitVec, seeds);
      if (similarity < best) { best = similarity; selected = candidate; }
    }
    return selected;
  }

  const beta = profile.exploreBoostSteps > 0 ? 0.75 : 0.12 + 0.73 * Math.exp(-profile.effectiveSteps / 8);
  const prior = FORGET ** profile.effectiveSteps;
  const means = CHANNEL_WEIGHTS.map((weight, i) => weight * (profile.posteriors[FEATURE_NAMES[i]]?.mu ?? 0));
  const variances = CHANNEL_WEIGHTS.map((weight, i) => weight / (profile.posteriors[FEATURE_NAMES[i]]?.tau ?? prior));
  const negatives = [...profile.recentNegatives].reverse().flatMap(({ clusterKey }, i) => {
    const vector = byKey.get(clusterKey);
    return vector ? [{ vector, penalty: 0.65 * 0.92 ** i }] : [];
  });
  const scored = available.map(card => {
    let mean = 0, variance = 0;
    for (let i = 0; i < card.meanVec.length; i++) {
      const x = card.meanVec[i];
      mean += means[i] * x;
      variance += variances[i] * x * x;
    }
    return { card, score: mean + beta * Math.sqrt(variance) };
  }).sort((left, right) => right.score - left.score);
  const penalize = ({ card, score }: (typeof scored)[number]) => {
    let penalty = 0;
    for (const negative of negatives) {
      if (penalty >= 0.45 * negative.penalty) break;
      const similarity = Math.min(1, dot(card.rawUnitVec, negative.vector));
      penalty = Math.max(penalty, negative.penalty * (similarity - 0.55));
    }
    return { card, score: score - penalty };
  };
  if (profile.swipes > 0 && profile.swipes % 12 === 0 && lastAction !== 'dislike') {
    const ranked = scored.map(penalize).sort((left, right) => right.score - left.score);
    const start = Math.floor(ranked.length * 0.20);
    const end = Math.max(start + 1, Math.ceil(ranked.length * 0.45));
    return ranked[start + Math.floor(random() * (end - start))].card;
  }

  // The unpenalized score is an upper bound, so only contenders need negative-neighbor comparisons.
  const shortlist: typeof scored = [];
  for (const item of scored) {
    const cutoff = shortlist.length === 25 ? shortlist[24].score : -Infinity;
    if (item.score <= cutoff) break;
    const adjusted = penalize(item);
    if (adjusted.score <= cutoff) continue;
    const index = shortlist.findIndex(other => other.score < adjusted.score);
    if (index < 0) shortlist.push(adjusted);
    else shortlist.splice(index, 0, adjusted);
    if (shortlist.length > 25) shortlist.pop();
  }

  const window = vectors(profile.recentWindowKeys);
  let best = -Infinity;
  let selected = shortlist[0].card;
  for (const { card, score } of shortlist) {
    const mmr = 0.78 * score - 0.22 * maxSimilarity(card.rawUnitVec, window);
    if (mmr > best) { best = mmr; selected = card; }
  }
  return selected;
}

export function recordRating(profile: TasteProfileState, cluster: ClusterCard, action: RatedAction,
  dwellMs: number, timestamp: number) {
  const confidence = action === 'like' && dwellMs > 2500 ? 1.20 : 1;
  const reward = action === 'like' ? confidence : -0.70;
  const previous = updatePosterior(profile, cluster.meanVec, reward, confidence, action === 'dislike' && dwellMs < 800);
  if (action === 'dislike') {
    profile.recentNegatives = [...profile.recentNegatives, { clusterKey: cluster.clusterKey, actionTime: timestamp }].slice(-15);
  }
  profile.effectiveSteps++;
  profile.updatedAt = new Date(timestamp).toISOString();
  return previous;
}

export function commitSwipe(profile: TasteProfileState, cluster: ClusterCard, action: SwipeAction,
  dwellMs: number, wishes: string[]) {
  const { clusterKey, nail, image } = cluster;
  const key = wishKey(nail, image);
  const addedWish = action === 'like' && !wishes.includes(key);
  const timestamp = Date.now();
  const entry: SwipeHistoryEntry = {
    clusterKey, nailId: nail.id, imageId: imageId(image), action, effectiveDelta: action === 'skip' ? 0 : 1,
    addedWish, previousPosteriors: {},
    previousNegatives: profile.recentNegatives, previousWindow: profile.recentWindowKeys,
    previousBoost: profile.exploreBoostSteps, previousUpdatedAt: profile.updatedAt, timestamp,
  };
  if (action === 'skip') profile.skippedClusters.push(clusterKey);
  else {
    profile.consumedClusters.push(clusterKey);
    entry.previousPosteriors = recordRating(profile, cluster, action, dwellMs, timestamp);
  }
  profile.recentWindowKeys = [...profile.recentWindowKeys, clusterKey].slice(-3);
  profile.undoStack = [...profile.undoStack, entry].slice(-10);
  profile.swipes++;
  profile.exploreBoostSteps = Math.max(0, profile.exploreBoostSteps - 1);
  profile.updatedAt = new Date(timestamp).toISOString();
  return { addedWish, wishes: addedWish ? [...wishes, key] : wishes };
}

export function undoSwipe(profile: TasteProfileState, wishes: string[]) {
  const entry = profile.undoStack.pop();
  if (!entry) return undefined;
  for (const [key, previous] of Object.entries(entry.previousPosteriors)) {
    if (previous) profile.posteriors[key] = previous;
    else delete profile.posteriors[key];
  }
  const applied = entry.action === 'skip' ? profile.skippedClusters : profile.consumedClusters;
  const index = applied.lastIndexOf(entry.clusterKey);
  if (index >= 0) applied.splice(index, 1);
  profile.recentNegatives = entry.previousNegatives;
  profile.recentWindowKeys = entry.previousWindow;
  profile.exploreBoostSteps = entry.previousBoost;
  profile.updatedAt = entry.previousUpdatedAt;
  profile.effectiveSteps -= entry.effectiveDelta;
  profile.swipes--;
  const key = JSON.stringify([entry.nailId, entry.imageId]);
  return { clusterKey: entry.clusterKey, wishes: entry.addedWish ? wishes.filter(wish => wish !== key) : wishes };
}

export function tasteRecipe(profile: TasteProfileState): TasteRecipe {
  function rank(included: Group[], limit: number, avoid = false) {
    const direction = avoid ? -1 : 1;
    const labels = included.flatMap(group => GROUPS[group].labels.map(label => ({
      label, score: direction * (profile.posteriors[`${group}:${label}`]?.mu ?? 0),
    })));
    labels.sort((a, b) => b.score - a.score);
    return [...new Set(labels.filter(item => item.score > 0.12).map(item => item.label))].slice(0, limit);
  }
  return {
    steps: profile.effectiveSteps, topColors: rank(['pc', 'sc'], 3), topQualities: rank(['cd', 'tr', 'lf', 'cx'], 4),
    topShapes: rank(['nl', 'ns'], 3), topCrafts: rank(['cr'], 3),
    avoidItems: rank(['pc', 'cd', 'lf', 'nl', 'ns', 'cx', 'cr'], 5, true),
  };
}

export function topTasteMatches(candidates: ClusterCard[], profile: TasteProfileState, seen: ReadonlySet<string>) {
  const means = CHANNEL_WEIGHTS.map((weight, i) => weight * (profile.posteriors[FEATURE_NAMES[i]]?.mu ?? 0));
  const ranked = candidates.filter(card => !seen.has(card.clusterKey))
    .map(card => ({ card, affinity: dot(card.meanVec, means) }))
    .sort((a, b) => b.affinity - a.affinity);
  const notes = new Set<string>();
  const matches: ClusterCard[] = [];
  for (const { card } of ranked) {
    if (notes.has(card.nail.id)) continue;
    notes.add(card.nail.id);
    matches.push(card);
    if (matches.length === 3) break;
  }
  return matches;
}

export function explainCardMatch(
  card: ClusterCard,
  profile: TasteProfileState | undefined,
  vocab: VisionVocab = VISION_VOCAB,
  context?: { scenarioLabel?: string; explore?: boolean; similar?: boolean },
): string | undefined {
  if (context?.scenarioLabel) return `${context.scenarioLabel}灵感`;
  if (context?.similar) return '相似风格推荐';
  if (context?.explore) return '探索不同风格';
  if (!profile || profile.effectiveSteps < 4) return undefined;
  const candidateLabels = new Set<string>();
  if (card.vision) {
    if (card.vision.pc > 0) candidateLabels.add(vocab.colors[card.vision.pc]);
    if (card.vision.sc > 0) candidateLabels.add(vocab.colors[card.vision.sc]);
    if (vocab.shape[card.vision.ns]) candidateLabels.add(vocab.shape[card.vision.ns]);
    for (const index of card.vision.lf) if (vocab.luster[index]) candidateLabels.add(vocab.luster[index]);
    for (const index of card.vision.cr) if (vocab.craft[index]) candidateLabels.add(vocab.craft[index]);
  } else {
    for (const label of [...card.nail.taxonomy.styles, ...card.nail.taxonomy.shapes]) candidateLabels.add(label);
  }
  const scored: Array<{ label: string; score: number }> = [];
  for (let i = 0; i < FEATURE_NAMES.length; i++) {
    const mu = profile.posteriors[FEATURE_NAMES[i]]?.mu ?? 0;
    if (mu <= 0.14 || card.meanVec[i] <= 0) continue;
    const label = FEATURE_NAMES[i].split(':')[1];
    if (!candidateLabels.has(label)) continue;
    scored.push({ label, score: mu * CHANNEL_WEIGHTS[i] * card.meanVec[i] });
  }
  scored.sort((a, b) => b.score - a.score);
  const matched = [...new Set(scored.map(item => item.label))].slice(0, 2);
  return matched.length ? `契合偏爱 · ${matched.join(' · ')}` : undefined;
}
