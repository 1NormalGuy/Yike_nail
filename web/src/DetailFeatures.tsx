import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { Download, Sun } from 'lucide-react';
import { getStored, imageId, photoAsset, setStored, wishKey, type Nail, type NailImage } from './data';
import { canvasImage, downloadFile } from './exportFile';
import type { PhotoVision } from './photoVision';
import type { ClusterCard } from './recommend';
import { CloseButton, Dialog, Photo, Swatch, WishButton } from './ui';
import './detailFeatures.css';

export type DetailPanel = 'designs' | 'artist' | 'try-on';

function FeatureDialog({ title, onClose, children, notice, status }: {
  title: string; onClose: () => void; children: ReactNode; notice?: ReactNode; status?: ReactNode;
}) {
  return <Dialog title={title} onClose={onClose} onEdgeBack={onClose} top={notice} className="detail-feature-dialog">
    <header className="detail-feature-header">
      <div><h2>{title}</h2>{status}</div>
      <CloseButton onClose={onClose} />
    </header>
    {children}
  </Dialog>;
}

export function DesignDrawer({ nail, cards, current, loading, onClose, onChoose, isWished, onWish, notice }: {
  nail: Nail; cards: ClusterCard[]; current: NailImage; loading: boolean; onClose: () => void;
  onChoose: (image: NailImage) => void; isWished: (image: NailImage) => boolean; onWish: (image: NailImage) => void;
  notice?: ReactNode;
}) {
  return <FeatureDialog title="本帖不同设计" onClose={onClose} notice={notice}>
    {loading ? <p className="detail-feature-body" role="status">正在加载设计…</p>
      : cards.length === 0 ? <p className="detail-feature-body">这篇笔记暂时没有平铺设计。</p>
        : <ul className="detail-design-grid">
          {cards.map(({ clusterKey, image, allImageIds }, index) => {
            const selected = allImageIds.includes(imageId(current));
            const title = `设计 ${index + 1}`;
            return <li className="detail-design-card" data-current={selected} key={clusterKey}>
              <button type="button" className="detail-design-open" aria-label={`查看${title}`} onClick={() => onChoose(image)}>
                <Photo image={image} alt={`${nail.title} · ${title}`} />
              </button>
              <div className="detail-design-caption">
                <span>{title}{selected && <small>当前款</small>}</span>
                <WishButton wished={isWished(image)} target={title} onClick={() => onWish(image)} />
              </div>
            </li>;
          })}
        </ul>}
  </FeatureDialog>;
}

const adjustmentStickers = ['保留配色', '甲型做短一点', '亮片少一点', '装饰做减法'];
const adjustmentLimit = 100;

function useScreenWakeLock() {
  const [status, setStatus] = useState<'pending' | 'active' | 'unavailable'>('pending');

  useEffect(() => {
    if (!navigator.wakeLock) { setStatus('unavailable'); return; }
    let sentinel: WakeLockSentinel | undefined;
    let stopped = false;
    let requesting = false;

    async function request() {
      if (requesting || (sentinel && !sentinel.released) || document.visibilityState !== 'visible') return;
      requesting = true;
      try {
        const lock = await navigator.wakeLock.request('screen');
        if (stopped) { await lock.release(); return; }
        sentinel = lock;
        setStatus(lock.released ? 'unavailable' : 'active');
        lock.addEventListener('release', () => { if (!stopped) setStatus('unavailable'); }, { once: true });
      } catch {
        if (!stopped) setStatus('unavailable');
      } finally {
        requesting = false;
      }
    }

    const restore = () => { void request(); };
    restore();
    document.addEventListener('visibilitychange', restore);
    return () => {
      stopped = true;
      document.removeEventListener('visibilitychange', restore);
      void sentinel?.release().catch(() => {});
    };
  }, []);

  return status;
}

type CardField = readonly [label: string, value: string];

function textLines(context: CanvasRenderingContext2D, text: string, width: number, limit: number) {
  const lines: string[] = [];
  let line = '';
  for (const character of text) {
    if (character !== '\n' && context.measureText(line + character).width <= width) { line += character; continue; }
    if (lines.length === limit - 1) {
      while (context.measureText(`${line}…`).width > width) line = line.slice(0, -1);
      return [...lines, `${line}…`];
    }
    lines.push(line);
    line = character === '\n' ? '' : character;
  }
  return [...lines, line];
}

async function exportInquiry(nail: Nail, image: NailImage, fields: CardField[], notes: string) {
  const photo = new Image();
  photo.src = photoAsset(image);
  await photo.decode();
  const canvas = document.createElement('canvas');
  canvas.width = 1080;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('画布不可用');
  const font = '-apple-system, BlinkMacSystemFont, "PingFang SC", "Noto Sans SC", sans-serif';
  const margin = 56;
  const area = canvas.width - margin * 2;
  const ratio = Math.min(area / photo.naturalWidth, 760 / photo.naturalHeight);
  const photoWidth = photo.naturalWidth * ratio;
  const photoHeight = photo.naturalHeight * ratio;
  context.font = `600 41px ${font}`;
  const title = textLines(context, nail.title, area, 2);
  context.font = `32px ${font}`;
  const fieldsText = fields.map(([label, value]) => [label, textLines(context, value, area / 2 - 34, 3)] as const);
  const filledNotes = notes.split('\n').map(line => line.trim()).filter(Boolean).join('\n');
  const noteLines = filledNotes ? textLines(context, filledNotes, area, Infinity) : [];
  const rowHeights = [0, 2].map(index => 68 + 43 * Math.max(fieldsText[index][1].length, fieldsText[index + 1][1].length));
  const photoTop = 114 + title.length * 54;
  const fieldsTop = photoTop + photoHeight + 42;
  const noteTop = fieldsTop + rowHeights[0] + rowHeights[1] + 10;
  canvas.height = Math.ceil(noteTop + (noteLines.length ? 48 + noteLines.length * 43 : 0) + 36);
  context.fillStyle = '#fffdfb';
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.textBaseline = 'top';
  context.fillStyle = '#8a333b';
  context.font = `600 29px ${font}`;
  context.fillText('Yike Nail · 到店沟通卡', margin, 42);
  context.fillStyle = '#2c211d';
  context.font = `600 41px ${font}`;
  title.forEach((line, index) => context.fillText(line, margin, 88 + index * 54));
  context.fillStyle = '#f4eae1';
  context.fillRect(margin, photoTop, area, photoHeight);
  context.drawImage(photo, (canvas.width - photoWidth) / 2, photoTop, photoWidth, photoHeight);
  for (const [index, [label, values]] of fieldsText.entries()) {
    const x = margin + (index % 2) * (area / 2 + 14);
    const y = fieldsTop + (index >= 2 ? rowHeights[0] : 0);
    context.fillStyle = '#8a333b';
    context.font = `600 28px ${font}`;
    context.fillText(label, x, y);
    context.fillStyle = '#2c211d';
    context.font = `32px ${font}`;
    values.forEach((line, lineIndex) => context.fillText(line, x, y + 43 + lineIndex * 43));
  }
  if (noteLines.length) {
    context.fillStyle = '#8a333b';
    context.font = `600 28px ${font}`;
    context.fillText('我的微调', margin, noteTop);
    context.fillStyle = '#2c211d';
    context.font = `32px ${font}`;
    noteLines.forEach((line, index) => context.fillText(line, margin, noteTop + 44 + index * 43));
  }
  downloadFile(await canvasImage(canvas), 'Yike-Nail-到店询价.png');
}

export function NailArtistCard({ nail, image, visual, palette, onClose }: {
  nail: Nail; image: NailImage; visual?: PhotoVision; palette: string[];
  onClose: () => void;
}) {
  const lock = useScreenWakeLock();
  const draftKey = `yike-artist-card-draft-v1:${wishKey(nail, image)}`;
  const [notes, setNotes] = useState(() => getStored(draftKey, ''));
  const [saving, setSaving] = useState(false);
  const [result, setResult] = useState('');
  const fields: CardField[] = [
    ['色系', visual?.colors.join('、') || '比照原图'],
    ['甲型', visual?.shape || nail.taxonomy.shapes[0] || '到店确认'],
    ['光泽', visual?.luster.join('、') || '到店确认'],
    ['工艺', visual?.craft.join('、') || nail.taxonomy.styles[0] || '到店确认'],
  ];

  function updateNotes(next: string) {
    setNotes(next);
    setStored(draftKey, next);
  }

  function toggleSticker(sticker: string) {
    const parts = notes.split(/\n/);
    if (parts.includes(sticker)) updateNotes(parts.filter(part => part !== sticker).join('\n'));
    else if (notes.length + sticker.length + Number(Boolean(notes)) <= adjustmentLimit) {
      updateNotes(notes ? `${notes}\n${sticker}` : sticker);
    }
  }

  async function save() {
    setSaving(true);
    setResult('');
    try {
      await exportInquiry(nail, image, fields, notes.trim());
      setResult('已生成询价图');
    } catch {
      setResult('保存失败，请确认原图已加载后重试');
    } finally {
      setSaving(false);
    }
  }

  return <FeatureDialog title="到店美甲师沟通卡" onClose={onClose}
    status={<p className="artist-wake-lock" role="status"><Sun size={14} aria-hidden="true" />
      {lock === 'active' ? '屏幕常亮中' : lock === 'pending' ? '正在开启屏幕常亮…' : '此设备暂无法保持常亮'}
    </p>}>
    <article className="detail-feature-body artist-card">
      <Photo image={image} alt={nail.title} eager />
      <section className="artist-specs" aria-label="施工参考">
        <h3>{nail.title}</h3>
        <p className="artist-field-source">{visual ? 'AI 施工参考' : '施工参考'}</p>
        <dl>{fields.map(([label, value]) => <div key={label}>
          <dt>{label}</dt><dd>{label === '色系' && palette.slice(0, 2).map((color, index) =>
            <Swatch key={`${color}-${index}`} color={color} />)} {value}</dd>
        </div>)}</dl>
      </section>
      <div className="artist-adjustment">
        <label htmlFor="artist-adjustment">我的微调</label>
        <div className="pills" role="group" aria-label="微调贴纸">
          {adjustmentStickers.map(sticker => {
            const applied = notes.split('\n').includes(sticker);
            return <button type="button" className="pill" key={sticker} aria-pressed={applied}
              disabled={!applied && notes.length + sticker.length + Number(Boolean(notes)) > adjustmentLimit}
              onClick={() => toggleSticker(sticker)}>{sticker}</button>;
          })}
        </div>
        <textarea id="artist-adjustment" value={notes} rows={3} maxLength={adjustmentLimit}
          placeholder="例如，无名指留一枚蝴蝶结" onChange={event => updateNotes(event.target.value)} />
        {notes.length >= adjustmentLimit && <span className="muted">已达 {adjustmentLimit} 字</span>}
      </div>
      <div className="artist-export">
        <button type="button" className="button primary" disabled={saving} onClick={() => void save()}>
          <Download size={17} aria-hidden="true" />{saving ? '正在生成…' : '保存询价图'}
        </button>
        <p role="status">{result}</p>
      </div>
    </article>
  </FeatureDialog>;
}

const skinTones = [
  { label: '冷白肤', color: '#efd0cb' }, { label: '暖白肤', color: '#ebbd9e' },
  { label: '自然暖肤', color: '#cb9170' }, { label: '小麦肤', color: '#ab7256' },
];
const lights = ['自然日光', '室内暖光'];
const fingers = ['index', 'middle', 'ring'];
const clampLight = (value: number) => Math.max(0, Math.min(100, value));

export function NailTryOn({ color, catEye, onClose }: { color: string; catEye: boolean; onClose: () => void }) {
  const [tone, setTone] = useState(1);
  const [light, setLight] = useState(0);
  const [position, setPosition] = useState(50);
  const [tilt, setTilt] = useState<'off' | 'on' | 'unavailable'>('off');
  const pointer = useRef<number>(undefined);

  useEffect(() => {
    if (tilt !== 'on') return;
    const deadline = window.setTimeout(() => setTilt('unavailable'), 3000);
    const follow = (event: DeviceOrientationEvent) => {
      if (event.gamma === null) return;
      window.clearTimeout(deadline);
      setPosition(clampLight(Math.round(50 + event.gamma * 1.45)));
    };
    window.addEventListener('deviceorientation', follow);
    return () => { window.clearTimeout(deadline); window.removeEventListener('deviceorientation', follow); };
  }, [tilt]);

  async function enableTilt() {
    if (tilt === 'on') { setTilt('off'); return; }
    const sensor = window.DeviceOrientationEvent as (typeof DeviceOrientationEvent & {
      requestPermission?: () => Promise<'granted' | 'denied'>;
    }) | undefined;
    try {
      setTilt(sensor && (!sensor.requestPermission || await sensor.requestPermission() === 'granted') ? 'on' : 'unavailable');
    } catch {
      setTilt('unavailable');
    }
  }

  function drag(element: HTMLElement, x: number) {
    const bounds = element.getBoundingClientRect();
    if (bounds.width) setPosition(clampLight(Math.round(100 * (x - bounds.left) / bounds.width)));
  }

  return <FeatureDialog title="肤色与双光源试色镜" onClose={onClose}>
    <div className="detail-feature-body try-on">
      <div className="trial-preview" data-cat-eye={catEye} data-warm={light === 1}
        style={{ '--tone-color': skinTones[tone].color, '--polish': color, '--light-position': `${position}%` } as CSSProperties}
        onPointerDown={event => {
          if (!event.isPrimary || event.button !== 0) return;
          pointer.current = event.pointerId;
          setTilt('off');
          event.currentTarget.setPointerCapture(event.pointerId);
          drag(event.currentTarget, event.clientX);
        }} onPointerMove={event => { if (pointer.current === event.pointerId) drag(event.currentTarget, event.clientX); }}
        onLostPointerCapture={() => { pointer.current = undefined; }}>
        <div className="trial-fingertips" role="img" aria-label={`${skinTones[tone].label} · ${lights[light]} · ${catEye ? '猫眼' : '甲油'}试色示意`}>
          {fingers.map(finger => <div className={`trial-finger trial-${finger}`} key={finger}><span /></div>)}
        </div>
      </div>
      <fieldset className="trial-choice"><legend>肤色</legend><div className="pills">
        {skinTones.map(({ label, color }, index) => <button type="button" className="pill" key={label}
          aria-pressed={tone === index} onClick={() => setTone(index)}><Swatch color={color} />{label}</button>)}
      </div></fieldset>
      <fieldset className="trial-choice"><legend>光源</legend><div className="pills">
        {lights.map((label, index) => <button type="button" className="pill" key={label}
          aria-pressed={light === index} onClick={() => setLight(index)}>{label}</button>)}
      </div></fieldset>
      <div className="trial-light-controls">
        <label>{catEye ? '猫眼光带' : '光线位置'}
          <input type="range" min={0} max={100} value={position} onChange={event => {
            setPosition(Number(event.target.value)); setTilt('off');
          }} />
        </label>
        <button type="button" className="text-button" aria-pressed={tilt === 'on'} onClick={() => void enableTilt()}>
          {tilt === 'on' ? '关闭倾斜追光' : '开启倾斜追光'}
        </button>
      </div>
      {tilt === 'unavailable' && <p className="muted" role="status">此设备无法倾斜追光，可拖动预览调整光线。</p>}
      <p className="muted">拖动指尖上的光线。实际色泽随甲油和光源变化。</p>
    </div>
  </FeatureDialog>;
}
