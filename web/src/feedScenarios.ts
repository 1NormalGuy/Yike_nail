import { ORDINAL, VISION_VOCAB, type ClusterCard, type VisionVocab } from './recommend';

export const feedScenarios = [
  { id: 'work', label: '日常通勤', emoji: '☕', tags: ['温柔通勤', '短圆甲', '短方圆', '奶白米杏', '裸粉豆沙', '极简纯色'] },
  { id: 'date', label: '周末约会', emoji: '✨', tags: ['清透纯欲', '约会纯欲', '蜜桃腮红', '渐变过渡', '小珍珠点缀', '玻璃珠猫眼'] },
  { id: 'autumn', label: '秋冬显白', emoji: '🍂', tags: ['秋冬氛围', '焦糖美拉德', '酒红车厘子', '乌梅酷黑', '偏深浓郁', '琥珀玳瑁'] },
  { id: 'beach', label: '海岛度假', emoji: '🏖️', tags: ['雾霾冰蓝', '清透果冻', '冰透果冻', '多巴胺撞色', '极光偏光粉', '水波纹', '春夏清透'] },
  { id: 'new-year', label: '过年喜庆', emoji: '🧧', tags: ['酒红车厘子', '节日氛围', '香槟流金', '金银箔贝壳片', '细闪碎钻砂', '重工满饰华丽'] },
] as const;

export type FeedScenario = typeof feedScenarios[number];

export function scenarioCandidates(cards: ClusterCard[], scenario: FeedScenario, vocab: VisionVocab = VISION_VOCAB) {
  const ranked = cards.map(card => {
    const visual = card.vision;
    const { taxonomy, title } = card.nail;
    const traits = [title, ...taxonomy.styles, ...taxonomy.shapes, ...taxonomy.moods];
    if (visual) traits.push(visual.cap, vocab.colors[visual.pc], vocab.colors[visual.sc], vocab.shape[visual.ns],
      ORDINAL.cd[visual.cd - 1], ORDINAL.tr[visual.tr - 1], ORDINAL.cx[visual.cx - 1],
      ...visual.lf.map(label => vocab.luster[label]), ...visual.cr.map(label => vocab.craft[label]),
      ...visual.vb.map(label => vocab.vibe[label]));
    const score = scenario.tags.filter(tag => traits.some(trait => trait?.includes(tag))).length;
    return { card, score };
  });
  const best = ranked.reduce((maximum, item) => Math.max(maximum, item.score), 0);
  return ranked.filter(item => item.score >= Math.max(1, best - 2)).map(item => item.card);
}
