import { useState } from 'react';
import { Download, RotateCcw, Share2, Shuffle } from 'lucide-react';
import { photoAsset, wishKey } from './data';
import type { DetailTag } from './Detail';
import { canvasImage, canShareImageFile, downloadFile, shareImageFile } from './exportFile';
import { colorSwatches } from './photoVision';
import { tasteRecipe, type ClusterCard, type TasteProfileState, type TasteRecipe, type VisionVocab } from './recommend';
import { Photo, Swatch } from './ui';
import './feedRecipe.css';

const personaNames: Record<string, string> = {
  奶白米杏: '午后杏仁奶冻派', 裸粉豆沙: '雾粉奶茶派', 蜜桃腮红: '蜜桃日光派', 冰透原色: '冰透晨露派',
  焦糖美拉德: '暖调焦糖派', 酒红车厘子: '暮色车厘子派', 抹茶森绿: '抹茶漫步派', 雾霾冰蓝: '雨后冰蓝派',
  芋泥灰紫: '黄昏芋泥派', 奶油鹅黄: '奶油向阳派', 乌梅酷黑: '午夜乌梅派', 碎钻银灰: '银雾星屑派',
  香槟流金: '流金暮光派', 多巴胺撞色: '彩糖撞色派',
};

function makePersona(recipe: TasteRecipe, picks: ClusterCard[], vocab: VisionVocab) {
  const colors = recipe.topColors;
  const [quality] = recipe.topQualities;
  const [shape] = recipe.topShapes;
  const name = personaNames[colors[0]] ?? (quality ? `${quality}派` : '直觉试色派');
  const title = [name, shape].filter(Boolean).join(' · ');
  const signatures = [colors.length ? `${colors.slice(0, 2).join('与')}的色调` : '', quality, shape].filter(Boolean);
  const text = signatures.length ? `你的偏好里常出现${signatures.join('、')}。` : '你的偏好正在成形。挑一款灵感，看看下一次会为哪种颜色停留。';
  const fallback = picks.flatMap(card => card.vision ? [vocab.colors[card.vision.pc], vocab.colors[card.vision.sc]] : []);
  const swatches = [...new Set([...colors, ...fallback, '奶白米杏', '裸粉豆沙', '冰透原色'])]
    .filter(color => colorSwatches[color]).slice(0, 3);
  const paletteLabel = colors.length >= swatches.length ? '本命色' : colors.length ? '本命色与灵感色' : '灵感色';
  return { title, text, swatches, paletteLabel };
}

function printLines(context: CanvasRenderingContext2D, text: string, x: number, y: number, width: number, lineHeight: number, maxLines: number) {
  let line = '';
  let count = 0;
  for (const character of text) {
    if (line && context.measureText(line + character).width > width) {
      count++;
      context.fillText(count === maxLines ? `${line.slice(0, -1)}…` : line, x, y, width);
      if (count === maxLines) return;
      y += lineHeight;
      line = '';
    }
    line += character;
  }
  if (line) context.fillText(line, x, y, width);
}

async function savePersona(persona: ReturnType<typeof makePersona>, picks: ClusterCard[]) {
  const canvas = document.createElement('canvas');
  canvas.width = 840;
  canvas.height = picks.length ? 920 : 480;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('无法保存审美手账');
  const photos = await Promise.all(picks.map(async ({ image }) => {
    const photo = new Image();
    photo.src = photoAsset(image);
    await photo.decode();
    return photo;
  }));
  await document.fonts?.load('600 42px "Noto Serif SC"', persona.title);
  context.fillStyle = '#fbf6f1';
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.strokeStyle = '#e8d6cb';
  context.lineWidth = 2;
  context.strokeRect(24, 24, canvas.width - 48, canvas.height - 48);
  context.fillStyle = '#8e4953';
  context.font = '600 23px sans-serif';
  context.fillText('Yike Nail  ·  我的审美手账', 60, 83);
  context.fillStyle = '#352b26';
  context.font = '600 42px "Noto Serif SC", serif';
  context.fillText(persona.title, 60, 158, 720);
  context.fillStyle = '#5a4941';
  context.font = '27px sans-serif';
  printLines(context, persona.text, 60, 216, 720, 40, 2);
  context.font = '22px sans-serif';
  context.fillText(persona.paletteLabel, 60, 295);
  persona.swatches.forEach((color, i) => {
    const x = 60 + i * 236;
    const gloss = context.createLinearGradient(x, 320, x + 145, 365);
    gloss.addColorStop(0, colorSwatches[color]);
    gloss.addColorStop(0.45, '#fffdfb');
    gloss.addColorStop(0.63, colorSwatches[color]);
    context.fillStyle = gloss;
    context.beginPath();
    context.roundRect(x, 316, 141, 45, 18);
    context.fill();
    context.font = '22px sans-serif';
    context.fillStyle = '#5a4941';
    context.fillText(color, x, 398);
  });
  if (photos.length) {
    context.font = '600 34px "Noto Serif SC", serif';
    context.fillStyle = '#352b26';
    context.fillText(`还没遇见的 ${photos.length} 款灵感`, 60, 483);
  }
  for (const [index, photo] of photos.entries()) {
    const x = 60 + index * 244;
    const y = 519;
    const width = 232;
    const height = 270;
    const scale = Math.min(width / photo.naturalWidth, height / photo.naturalHeight);
    context.fillStyle = '#f3e8df';
    context.fillRect(x, y, width, height);
    context.drawImage(photo, x + (width - photo.naturalWidth * scale) / 2, y + (height - photo.naturalHeight * scale) / 2,
      photo.naturalWidth * scale, photo.naturalHeight * scale);
    context.font = '22px sans-serif';
    context.fillStyle = '#5a4941';
    printLines(context, picks[index].nail.title, x, y + 35 + height, width, 31, 2);
  }
  downloadFile(await canvasImage(canvas), 'Yike-Nail-审美手账.png');
}

async function renderPersonaBlob(persona: ReturnType<typeof makePersona>, picks: ClusterCard[]) {
  const canvas = document.createElement('canvas');
  canvas.width = 840;
  canvas.height = picks.length ? 920 : 480;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('无法保存审美手账');
  const photos = await Promise.all(picks.map(async ({ image }) => {
    const photo = new Image();
    photo.src = photoAsset(image);
    await photo.decode();
    return photo;
  }));
  await document.fonts?.load('600 42px "Noto Serif SC"', persona.title);
  context.fillStyle = '#fbf6f1';
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.strokeStyle = '#e8d6cb';
  context.lineWidth = 2;
  context.strokeRect(24, 24, canvas.width - 48, canvas.height - 48);
  context.fillStyle = '#8e4953';
  context.font = '600 23px sans-serif';
  context.fillText('Yike Nail  ·  我的审美手账', 60, 83);
  context.fillStyle = '#352b26';
  context.font = '600 42px "Noto Serif SC", serif';
  context.fillText(persona.title, 60, 158, 720);
  context.fillStyle = '#5a4941';
  context.font = '27px sans-serif';
  printLines(context, persona.text, 60, 216, 720, 40, 2);
  context.font = '22px sans-serif';
  context.fillText(persona.paletteLabel, 60, 295);
  persona.swatches.forEach((color, i) => {
    const x = 60 + i * 236;
    const gloss = context.createLinearGradient(x, 320, x + 145, 365);
    gloss.addColorStop(0, colorSwatches[color]);
    gloss.addColorStop(0.45, '#fffdfb');
    gloss.addColorStop(0.63, colorSwatches[color]);
    context.fillStyle = gloss;
    context.beginPath();
    context.roundRect(x, 316, 141, 45, 18);
    context.fill();
    context.font = '22px sans-serif';
    context.fillStyle = '#5a4941';
    context.fillText(color, x, 398);
  });
  if (photos.length) {
    context.font = '600 34px "Noto Serif SC", serif';
    context.fillStyle = '#352b26';
    context.fillText(`还没遇见的 ${photos.length} 款灵感`, 60, 483);
  }
  for (const [index, photo] of photos.entries()) {
    const x = 60 + index * 244;
    const y = 519;
    const width = 232;
    const height = 270;
    const scale = Math.min(width / photo.naturalWidth, height / photo.naturalHeight);
    context.fillStyle = '#f3e8df';
    context.fillRect(x, y, width, height);
    context.drawImage(photo, x + (width - photo.naturalWidth * scale) / 2, y + (height - photo.naturalHeight * scale) / 2,
      photo.naturalWidth * scale, photo.naturalHeight * scale);
    context.font = '22px sans-serif';
    context.fillStyle = '#5a4941';
    printLines(context, picks[index].nail.title, x, y + 35 + height, width, 31, 2);
  }
  return canvasImage(canvas);
}

export default function FeedRecipe({ profile, vocab, picks, onClose, onExplore, onReset, onTag, onPick }: {
  profile: TasteProfileState; vocab: VisionVocab; picks: ClusterCard[]; onClose: () => void; onExplore: () => void;
  onReset: () => void; onTag: (tag: DetailTag) => void; onPick: (card: ClusterCard) => void;
}) {
  const [confirming, setConfirming] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveMessage, setSaveMessage] = useState('');
  const recipe = tasteRecipe(profile);
  const persona = makePersona(recipe, picks, vocab);
  const rows = [
    ['偏爱色系', recipe.topColors], ['深浅与质感', recipe.topQualities], ['理想甲型', recipe.topShapes],
    ['心动工艺', recipe.topCrafts], ['较少推荐', recipe.avoidItems],
  ] as const;
  const tag = (label: string): DetailTag => ({ label, dimension: vocab.colors.includes(label) ? 'colors'
    : vocab.shape.includes(label) ? 'shapes'
    : vocab.luster.includes(label) || vocab.craft.includes(label) ? 'styles' : undefined });

  async function save(share = false) {
    setSaving(true);
    setSaveMessage('');
    try {
      if (share) {
        const blob = await renderPersonaBlob(persona, picks);
        if (await shareImageFile(blob, 'Yike-Nail-审美手账.png', `${persona.title} · 我的审美手账`)) {
          setSaveMessage('已打开分享面板');
          return;
        }
      }
      await savePersona(persona, picks);
      setSaveMessage('手账图片已生成');
    } catch (error) {
      if (error instanceof Error && error.name === 'AbortError') return;
      setSaveMessage('手账保存失败，请重试');
    } finally {
      setSaving(false);
    }
  }

  return <>
    <div className="taste-recipe-content">
      {recipe.steps < 6
      ? <><p className="taste-intro">再表态 {6 - recipe.steps} 张，即可生成专属审美手账（已评 {recipe.steps} / 6）</p>
        <div className="taste-progress" aria-hidden="true">{Array.from({ length: 6 }, (_, index) => (
          <span key={index} data-filled={index < recipe.steps || undefined} />
        ))}</div></>
      : <>
        <section className="taste-persona" aria-label="我的审美手账">
          <h3>{persona.title}</h3>
          <p>{persona.text}</p>
          <h4 className="taste-persona-palette-label">{persona.paletteLabel}</h4>
          <ul className="taste-persona-colors" aria-label={persona.paletteLabel}>
            {persona.swatches.map(color => <li key={color}><Swatch color={colorSwatches[color]} />{color}</li>)}
          </ul>
          {picks.length > 0 && <div className="taste-persona-picks">
            <h4>还没遇见的 {picks.length} 款灵感</h4>
            <ul>{picks.map(card => <li key={wishKey(card.nail, card.image)}>
              <button className="taste-persona-pick" type="button" onClick={() => { onClose(); onPick(card); }}>
                <Photo image={card.image} preferPreview alt="" /> <span>{card.nail.title}</span>
              </button>
            </li>)}</ul>
          </div>}
          <div className="taste-persona-save">
            <button type="button" className="text-button" disabled={saving} onClick={() => void save(false)}>
              <Download size={16} />{saving ? '正在生成图片…' : '保存手账图片'}
            </button>
            {canShareImageFile() && <button type="button" className="text-button" disabled={saving} onClick={() => void save(true)}>
              <Share2 size={15} />分享手账
            </button>}
            <p role="status">{saveMessage}</p>
          </div>
        </section>
        <dl className="taste-values">
          {rows.map(([name, values]) => <div key={name} data-negative={name === '较少推荐' || undefined}>
            <dt>{name}</dt><dd>{values.length ? values.map(value => name === '较少推荐'
              ? <span key={value}>{value}</span>
              : <button key={value} type="button" onClick={() => { onClose(); onTag(tag(value)); }}>{value}</button>) : '待发现'}</dd>
          </div>)}
        </dl>
      </>}
    </div>
    <footer className="taste-recipe-footer">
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
    </footer>
  </>;
}
