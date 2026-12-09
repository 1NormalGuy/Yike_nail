import { emptyTaxonomy, imageId, type Nail, type NailImage, type Taxonomy } from './data';
import { ORDINAL, type VisionIndex } from './recommend';

export const colorSwatches: Record<string, string> = {
  奶白米杏: '#EFE1CD', 裸粉豆沙: '#C58E9B', 蜜桃腮红: '#EB9B89', 冰透原色: '#F2C4B7',
  焦糖美拉德: '#A66D4D', 酒红车厘子: '#781E3C', 抹茶森绿: '#6A8055', 雾霾冰蓝: '#8DAAC7',
  芋泥灰紫: '#AA8EAE', 奶油鹅黄: '#F1D585', 乌梅酷黑: '#312931', 碎钻银灰: '#B8B8C4',
  香槟流金: '#D5AA72', 多巴胺撞色: '#E45785',
};

const shapeTags: Record<string, string> = {
  短圆甲: '短圆甲', 短方圆: '短方圆', 椭圆鹅蛋甲: '椭圆甲', 修长杏仁甲: '杏仁甲', 芭蕾梯形甲: '长芭蕾·梯形',
};
const styleTags: Record<string, string> = {
  玻璃珠猫眼: '猫眼极光', 丝绒宽猫眼: '猫眼极光', 极光偏光粉: '猫眼极光', 法式微笑边: '法式经典',
  琥珀玳瑁晕染: '晕染水彩', 水彩大理石晕染: '晕染水彩', 渐变过渡: '渐变腮红', 腮红中心晕染: '渐变腮红',
  小珍珠点缀: '立体浮雕·珍珠', 立体蝴蝶结: '立体浮雕·珍珠', 捏雕立体水波纹: '立体浮雕·珍珠',
  手绘花卉植物: '手绘插画', 手绘趣味图案: '手绘插画', 大颗水钻满钻: '碎钻闪粉', 细闪碎钻砂: '碎钻闪粉',
  纯色单涂: '极简纯色', 金属星芒十字件: '千禧Y2K',
};
const moodTags: Record<string, string[]> = {
  温柔通勤: ['温柔通勤'], 清透纯欲: ['约会纯欲', '春夏清透'], 韩系奶油: ['温柔通勤'],
  新娘轻奢: ['庆典新娘'], 复古港风: ['秋冬氛围'], 日系森女: ['春夏清透'],
};

export interface PhotoVision {
  colors: string[];
  taxonomy: Taxonomy;
  shape?: string;
  luster: string[];
  craft: string[];
  vibe: string[];
  qualities: string[];
  caption: string;
  usable: boolean;
  representative: boolean;
  shotType: string;
}

export function readPhotoVision(image: NailImage, vision?: VisionIndex): PhotoVision | undefined {
  const record = vision?.items[imageId(image)];
  if (!vision || !record) return;
  const { vocab } = vision;
  const shotType = vocab.shot_type[record.s];
  const usable = record.s !== 3 && record.cid !== -1;
  const { pc, sc } = record;
  const colors = [...new Set([pc, sc].filter(index => index > 0).map(index => vocab.colors[index]).filter(Boolean))];
  const shape = vocab.shape[record.ns];
  const luster = record.lf.map(index => vocab.luster[index]).filter(Boolean);
  const craft = record.cr.map(index => vocab.craft[index]).filter(Boolean);
  const vibe = record.vb.map(index => vocab.vibe[index]).filter(Boolean);
  const qualities = [ORDINAL.cd[record.cd - 1], ORDINAL.tr[record.tr - 1], ORDINAL.ct[record.ct - 1],
    ORDINAL.nl[record.nl - 1], ORDINAL.cx[record.cx - 1]].filter(Boolean);
  const taxonomy = emptyTaxonomy();
  if (usable) {
    taxonomy.styles = [...new Set([...luster, ...craft].map(label => styleTags[label]).filter(Boolean))];
    if (shapeTags[shape]) taxonomy.shapes.push(shapeTags[shape]);
    if (shotType === 'press_on_board') taxonomy.shapes.push('穿戴甲');
    taxonomy.moods = [...new Set(vibe.flatMap(label => moodTags[label] ?? []))];
  }
  return { colors, taxonomy, shape, luster, craft, vibe, qualities, caption: record.cap, usable, representative: record.rep, shotType };
}

function getHsl(hex: string) {
  const channels = [1, 3, 5].map(offset => Number.parseInt(hex.slice(offset, offset + 2), 16) / 255);
  const [r, g, b] = channels;
  const max = Math.max(...channels);
  const min = Math.min(...channels);
  const span = max - min;
  const lightness = (max + min) / 2;
  if (!span) return { hue: 0, saturation: 0, lightness };
  const hue = max === r ? (g - b) / span : max === g ? 2 + (b - r) / span : 4 + (r - g) / span;
  return { hue: (hue / 6 + 1) % 1, saturation: span / (1 - Math.abs(2 * lightness - 1)), lightness };
}

function colorDifference(hex: string, reference: string) {
  const color = getHsl(hex);
  const target = getHsl(reference);
  const hue = Math.abs(color.hue - target.hue);
  const tone = Math.abs(color.lightness - target.lightness);
  const saturation = Math.abs(color.saturation - target.saturation);
  const chromatic = color.saturation > 0.12 && target.saturation > 0.12;
  return (chromatic ? Math.min(hue, 1 - hue) * 2 : 0) + tone + saturation * 0.42;
}

export function photoPalette(nail: Nail, image: NailImage, visual?: PhotoVision) {
  if (!visual?.usable || !visual.colors.length) return nail.palette;
  const extracted = [...new Set([image.dominantColor, ...nail.palette].filter(hex => /^#[\da-f]{6}$/i.test(hex)))];
  const colors: string[] = [];
  for (const name of visual.colors) {
    const reference = colorSwatches[name];
    if (!reference) continue;
    const closest = extracted.filter(hex => !colors.includes(hex))
      .map(hex => ({ hex, difference: colorDifference(hex, reference) }))
      .sort((first, second) => first.difference - second.difference)[0];
    colors.push(closest && closest.difference < 0.19 ? closest.hex : reference);
  }
  return colors.length ? colors : nail.palette;
}
