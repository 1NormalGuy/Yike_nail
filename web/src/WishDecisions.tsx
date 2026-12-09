import { useEffect, useRef, useState, type CSSProperties, type PointerEvent } from 'react';
import { ArrowLeftRight, Crown, Download, PanelsTopLeft, Sparkles } from 'lucide-react';
import { getStored, photoAsset, setStored, type Nail, type NailImage } from './data';
import { canvasImage, downloadFile } from './exportFile';
import { CloseButton, Dialog, Photo } from './ui';
import './wishDecisions.css';

export const WISH_PRIORITY_KEY = 'yike-wish-priority-v1';
export const WISH_PRIORITY_EVENT = 'yike-wish-priority-change';

export interface WishPhoto { key: string; nail: Nail; image: NailImage }
export type WishDecisionPanel = 'compare' | 'mix';

export function useWishPriority() {
  const [priority, setPriority] = useState(() => getStored<string>(WISH_PRIORITY_KEY, ''));
  useEffect(() => {
    const sync = () => setPriority(getStored<string>(WISH_PRIORITY_KEY, ''));
    const onStorage = (event: StorageEvent) => { if (!event.key || event.key === WISH_PRIORITY_KEY) sync(); };
    window.addEventListener(WISH_PRIORITY_EVENT, sync);
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener(WISH_PRIORITY_EVENT, sync);
      window.removeEventListener('storage', onStorage);
    };
  }, []);
  return {
    priority,
    pin: (key: string) => {
      setPriority(key);
      if (setStored(WISH_PRIORITY_KEY, key)) window.dispatchEvent(new Event(WISH_PRIORITY_EVENT));
    },
  };
}

function drawEntrants(photos: WishPhoto[]) {
  const remaining = [...photos];
  const count = Math.min(remaining.length, 5);
  for (let index = 0; index < count; index++) {
    const target = index + Math.floor(Math.random() * (remaining.length - index));
    [remaining[index], remaining[target]] = [remaining[target], remaining[index]];
  }
  return remaining.slice(0, count);
}

export function WishDecisions({ photos, onPin, panel, onPanelChange }: {
  photos: WishPhoto[]; onPin: (photo: WishPhoto) => void;
  panel?: WishDecisionPanel; onPanelChange?: (panel?: WishDecisionPanel) => void;
}) {
  const close = () => onPanelChange?.();
  return <>
    {photos.length >= 4 && <button type="button" className="button wish-tools-button decision-entry"
      onClick={() => onPanelChange?.('compare')}>
      <Sparkles size={16} aria-hidden="true" />30 秒二选一
    </button>}
    {photos.length >= 2 && <button type="button" className="button wish-tools-button" onClick={() => onPanelChange?.('mix')}>
      <PanelsTopLeft size={16} aria-hidden="true" />拼配卡
    </button>}
    {panel === 'compare' && photos.length >= 4 && <WishTournament photos={photos} onClose={close} onPin={onPin} />}
    {panel === 'mix' && photos.length >= 2 && <WishMix photos={photos} onClose={close} />}
  </>;
}

const centered = { x: 50, y: 50 };
const clampOrigin = (percent: number) => Math.max(0, Math.min(100, percent));

function WishTournament({ photos, onClose, onPin }: { photos: WishPhoto[]; onClose: () => void; onPin: (photo: WishPhoto) => void }) {
  const [entrants] = useState(() => drawEntrants(photos));
  const [leader, setLeader] = useState(entrants[0]);
  const [round, setRound] = useState(1);
  const [zoom, setZoom] = useState(1);
  const [origin, setOrigin] = useState(centered);
  const drag = useRef<{ id: number; x: number; y: number; origin: typeof centered }>(undefined);
  const resultButton = useRef<HTMLButtonElement>(null);
  const challenger = entrants[round];

  useEffect(() => { if (!challenger) resultButton.current?.focus({ preventScroll: true }); }, [challenger]);

  function select(photo: WishPhoto) {
    drag.current = undefined;
    setOrigin(centered);
    setZoom(1);
    setLeader(photo);
    setRound(round + 1);
    if (round === entrants.length - 1) onPin(photo);
  }

  function beginPan(event: PointerEvent<HTMLDivElement>) {
    if (zoom === 1 || !event.isPrimary || event.button !== 0) return;
    drag.current = { id: event.pointerId, x: event.clientX, y: event.clientY, origin };
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  function pan(event: PointerEvent<HTMLDivElement>) {
    const start = drag.current;
    if (!start || start.id !== event.pointerId || zoom === 1) return;
    const { width, height } = event.currentTarget.getBoundingClientRect();
    setOrigin({
      x: clampOrigin(start.origin.x - (event.clientX - start.x) / (width * (zoom - 1)) * 100),
      y: clampOrigin(start.origin.y - (event.clientY - start.y) / (height * (zoom - 1)) * 100),
    });
  }

  return <Dialog title="30 秒二选一" className="wish-tool-dialog wish-compare-dialog" onClose={onClose} onEdgeBack={onClose}>
    <header className="wish-dialog-heading">
      <h2>30 秒二选一</h2>
      <CloseButton onClose={onClose} />
    </header>
    {challenger ? <>
      <p className="wish-dialog-meta" role="status"><span>随机抽出 {entrants.length} 张收藏</span><span className="mono">第 {round} / {entrants.length - 1} 轮</span></p>
      <div className="wish-comparison">
        {[leader, challenger].map(photo => <section className="wish-comparison-choice" key={photo.key} aria-label={photo.nail.title}>
          <div className="wish-comparison-frame" data-zoomed={zoom > 1 || undefined}
            style={{ '--zoom': zoom, '--zoom-x': `${origin.x}%`, '--zoom-y': `${origin.y}%` } as CSSProperties}
            onPointerDown={beginPan} onPointerMove={pan} onLostPointerCapture={() => { drag.current = undefined; }}>
            <Photo image={photo.image} alt={photo.nail.title} eager />
          </div>
          <button type="button" className="button" aria-label={`更想做这张 · ${photo.nail.title}`} onClick={() => select(photo)}>
            更想做这张
          </button>
        </section>)}
      </div>
      <label className="wish-zoom-control">
        <span>同步放大</span>
        <input type="range" min="1" max="3" step="0.25" value={zoom} aria-label="同步放大两张图"
          onChange={event => { setZoom(Number(event.target.value)); setOrigin(centered); }} />
        <output className="mono">{zoom}×</output>
      </label>
    </> : <div className="wish-comparison-result">
      <p className="wish-first-choice"><Crown size={16} aria-hidden="true" />本次预约首选</p>
      <Photo image={leader.image} alt={leader.nail.title} eager />
      <h3>{leader.nail.title}</h3>
      <button type="button" className="button primary" ref={resultButton} onClick={onClose}>完成</button>
    </div>}
  </Dialog>;
}

const mixLabels = { hands: ['左手款', '右手款'], accent: ['主款', '跳色款'] } as const;
const MIX_PAGE_SIZE = 24;

function loadPicture(image: NailImage) {
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const picture = new Image();
    picture.onload = () => resolve(picture);
    picture.onerror = reject;
    picture.src = photoAsset(image);
  });
}

async function saveMix(photos: WishPhoto[], labels: readonly string[]) {
  const pictures = await Promise.all(photos.map(photo => loadPicture(photo.image)));
  const canvas = document.createElement('canvas');
  canvas.width = 1080;
  canvas.height = 820;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('图片导出失败');

  context.fillStyle = '#fbf6f1';
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.fillStyle = '#2c211d';
  context.textAlign = 'center';
  context.font = '600 39px "Songti SC", serif';
  context.fillText('Yike Nail · 拼配卡', 540, 65);
  pictures.forEach((picture, index) => {
    const x = 36 + 514 * index;
    const y = 102;
    const frameWidth = 494;
    const frameHeight = 590;
    const scale = Math.min(frameWidth / picture.naturalWidth, frameHeight / picture.naturalHeight);
    const width = picture.naturalWidth * scale;
    const height = picture.naturalHeight * scale;
    context.fillStyle = '#fffdfb';
    context.beginPath();
    context.roundRect(x, y, frameWidth, frameHeight + 92, 22);
    context.fill();
    context.save();
    context.clip();
    context.drawImage(picture, x + (frameWidth - width) / 2, y + (frameHeight - height) / 2, width, height);
    context.restore();
    context.fillStyle = '#943b46';
    context.font = '600 26px sans-serif';
    context.fillText(labels[index], x + frameWidth / 2, 726);
    context.fillStyle = '#2c211d';
    context.font = '20px sans-serif';
    const title = photos[index].nail.title;
    const short = [...title].length > 23 ? `${[...title].slice(0, 22).join('')}…` : title;
    context.fillText(short, x + frameWidth / 2, 752, frameWidth - 24);
  });
  downloadFile(await canvasImage(canvas), 'Yike-Nail-拼配卡.png');
}

function WishMix({ photos, onClose }: { photos: WishPhoto[]; onClose: () => void }) {
  const [keys, setKeys] = useState<string[]>([]);
  const [mode, setMode] = useState<keyof typeof mixLabels>('hands');
  const [limit, setLimit] = useState(MIX_PAGE_SIZE);
  const [status, setStatus] = useState('');
  const [saving, setSaving] = useState(false);
  const lookup = new Map(photos.map(photo => [photo.key, photo]));
  const picked = keys.flatMap(key => { const photo = lookup.get(key); return photo ? [photo] : []; });
  const labels = mixLabels[mode];

  function choose(key: string) {
    const next = picked.map(item => item.key);
    if (next.includes(key)) setKeys(next.filter(value => value !== key));
    else if (next.length < 2) setKeys([...next, key]);
    setStatus('');
  }

  async function save() {
    setSaving(true);
    setStatus('');
    try {
      await saveMix(picked, labels);
      setStatus('已生成拼配卡');
    } catch {
      setStatus('暂时无法导出，请重试');
    } finally {
      setSaving(false);
    }
  }

  return <Dialog title="拼配卡" className="wish-tool-dialog wish-mix-dialog" onClose={onClose} onEdgeBack={onClose}>
    <header className="wish-dialog-heading"><h2>拼配卡</h2><CloseButton onClose={onClose} /></header>
    <div className="wish-mix-layout" aria-label="拼配方式" role="group">
      <button type="button" className="pill" aria-pressed={mode === 'hands'} onClick={() => setMode('hands')}>左右手</button>
      <button type="button" className="pill" aria-pressed={mode === 'accent'} onClick={() => setMode('accent')}>主色与跳色</button>
    </div>
    <div className="wish-mix-preview" aria-label="拼配预览">
      {labels.map((label, index) => <figure key={label}>
        {picked[index] ? <Photo image={picked[index].image} alt={picked[index].nail.title} eager /> : <div className="wish-mix-empty">从下方选图</div>}
        <figcaption>{label}</figcaption>
      </figure>)}
    </div>
    <p className="wish-dialog-meta"><span>从想做清单选两张</span><span className="mono" role="status">{picked.length} / 2</span></p>
    <div className="wish-mix-scroll">
      <div className="wish-mix-pick" role="group" aria-label="想做款式">
        {photos.slice(0, limit).map(photo => {
          const order = picked.findIndex(item => item.key === photo.key);
          return <button type="button" key={photo.key} aria-label={photo.nail.title} aria-pressed={order >= 0}
            disabled={order < 0 && picked.length === 2} onClick={() => choose(photo.key)}>
            <Photo image={photo.image} alt="" />
            {order >= 0 && <span className="mono" aria-hidden="true">{order + 1}</span>}
          </button>;
        })}
      </div>
      {limit < photos.length && <button type="button" className="text-button" onClick={() => setLimit(limit + MIX_PAGE_SIZE)}>更多收藏</button>}
    </div>
    <footer className="wish-mix-footer">
      <button type="button" className="text-button" disabled={picked.length < 2} onClick={() => setKeys([picked[1].key, picked[0].key])}>
        <ArrowLeftRight size={16} aria-hidden="true" />交换位置
      </button>
      <button type="button" className="button primary" disabled={picked.length < 2 || saving} onClick={() => void save()}>
        <Download size={16} aria-hidden="true" />{saving ? '正在生成' : '保存拼配卡'}
      </button>
      <p role="status">{status}</p>
    </footer>
  </Dialog>;
}
