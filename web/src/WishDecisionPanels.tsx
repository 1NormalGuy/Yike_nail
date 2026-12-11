import { useEffect, useRef, useState, type CSSProperties, type PointerEvent } from 'react';
import { Crown, Download, RotateCw, Share2 } from 'lucide-react';
import { photoAsset } from './data';
import { canvasImage, canShareImageFile, downloadFile, shareImageFile } from './exportFile';
import { CloseButton, Dialog, Photo, useDialogClose } from './ui';
import { useWishPriority, type WishPhoto } from './WishDecisions';
import './wishDecisionPanels.css';

function drawEntrants(photos: WishPhoto[], full = false) {
  const remaining = [...photos];
  const count = full ? remaining.length : Math.min(remaining.length, 5);
  for (let index = 0; index < count; index++) {
    const target = index + Math.floor(Math.random() * (remaining.length - index));
    [remaining[index], remaining[target]] = [remaining[target], remaining[index]];
  }
  return remaining.slice(0, count);
}

const centered = { x: 50, y: 50 };
const clampOrigin = (percent: number) => Math.max(0, Math.min(100, percent));

function useComparisonZoom() {
  const [zoom, setZoom] = useState(1);
  const [origin, setOrigin] = useState(centered);
  const [panning, setPanning] = useState(false);
  const drag = useRef<{ id: number; x: number; y: number; origin: typeof centered }>(undefined);
  const originResetTimer = useRef<number | undefined>(undefined);

  useEffect(() => () => window.clearTimeout(originResetTimer.current), []);

  function resetImmediate() {
    window.clearTimeout(originResetTimer.current);
    originResetTimer.current = undefined;
    drag.current = undefined;
    setPanning(false);
    setOrigin(centered);
    setZoom(1);
  }

  function changeZoom(next: number) {
    window.clearTimeout(originResetTimer.current);
    originResetTimer.current = undefined;
    setZoom(next);
    if (next <= 1) {
      drag.current = undefined;
      setPanning(false);
      if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
        setOrigin(centered);
      } else {
        originResetTimer.current = window.setTimeout(() => {
          originResetTimer.current = undefined;
          setOrigin(centered);
        }, 170);
      }
    }
  }

  function beginPan(event: PointerEvent<HTMLDivElement>) {
    if (zoom === 1 || !event.isPrimary || event.button !== 0) return;
    drag.current = { id: event.pointerId, x: event.clientX, y: event.clientY, origin };
    setPanning(true);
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

  function endPan(event: PointerEvent<HTMLDivElement>) {
    if (drag.current?.id !== event.pointerId) return;
    drag.current = undefined;
    setPanning(false);
  }

  return { zoom, origin, panning, resetImmediate, changeZoom, beginPan, pan, endPan };
}

function TournamentFinishButton({ resultRef, onClose }: { resultRef: React.RefObject<HTMLButtonElement | null>; onClose: () => void }) {
  const requestClose = useDialogClose();
  return <button type="button" className="button primary" ref={resultRef}
    onClick={() => requestClose ? requestClose(onClose) : onClose()}>完成</button>;
}

export function WishTournament({ photos, onClose, onPin }: { photos: WishPhoto[]; onClose: () => void; onPin: (photo: WishPhoto) => void }) {
  const [entrants, setEntrants] = useState(() => drawEntrants(photos));
  const [leader, setLeader] = useState(entrants[0]);
  const [round, setRound] = useState(1);
  const { zoom, origin, panning, resetImmediate, changeZoom, beginPan, pan, endPan } = useComparisonZoom();
  const resultButton = useRef<HTMLButtonElement>(null);
  const challenger = entrants[round];

  useEffect(() => { if (!challenger) resultButton.current?.focus({ preventScroll: true }); }, [challenger]);

  function restart(full = false) {
    const next = drawEntrants(photos, full);
    resetImmediate();
    setEntrants(next);
    setLeader(next[0]);
    setRound(1);
  }

  function select(photo: WishPhoto) {
    resetImmediate();
    setLeader(photo);
    setRound(round + 1);
    if (round === entrants.length - 1) onPin(photo);
  }

  return <Dialog title="30 秒二选一" className="wish-compare-dialog" onClose={onClose} onEdgeBack={onClose}>
    <header className="wish-dialog-heading">
      <h2>30 秒二选一</h2>
      <CloseButton onClose={onClose} />
    </header>
    {challenger ? <>
      <p className="wish-dialog-meta" role="status">
        <span>随机抽出 {entrants.length} 张收藏</span>
        <span className="mono">第 {round} / {entrants.length - 1} 轮</span>
        <span className="wish-round-bar" aria-hidden="true">
          <span style={{ transform: `scaleX(${round / Math.max(1, entrants.length - 1)})` }} />
        </span>
      </p>
      <div className="wish-comparison">
        {[leader, challenger].map(photo => <section className="wish-comparison-choice" key={photo.key} aria-label={photo.nail.title}>
          <div className="wish-comparison-frame" data-zoomed={zoom > 1 || undefined} data-panning={panning || undefined}
            style={{ '--zoom': zoom, '--zoom-x': `${origin.x}%`, '--zoom-y': `${origin.y}%` } as CSSProperties}
            onPointerDown={beginPan} onPointerMove={pan} onPointerUp={endPan} onPointerCancel={endPan} onLostPointerCapture={endPan}>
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
          onChange={event => changeZoom(Number(event.target.value))} />
        <output className="mono">{zoom}×</output>
      </label>
    </> : <div className="wish-comparison-result">
      <p className="wish-first-choice"><Crown size={16} aria-hidden="true" />本次预约首选</p>
      <Photo image={leader.image} alt={leader.nail.title} eager />
      <h3>{leader.nail.title}</h3>
      <div className="wish-result-actions">
        <TournamentFinishButton resultRef={resultButton} onClose={onClose} />
        <button type="button" className="button" onClick={() => restart(false)}><RotateCw size={15} aria-hidden="true" />再来一轮</button>
        {photos.length > 5 && entrants.length < photos.length && <button type="button" className="button" onClick={() => restart(true)}>
          全库决选（{photos.length} 张）
        </button>}
      </div>
    </div>}
  </Dialog>;
}

function fitText(context: CanvasRenderingContext2D, text: string, maxWidth: number, maxLines: number) {
  const lines: string[] = [];
  let line = '';
  for (const ch of text) {
    if (context.measureText(line + ch).width <= maxWidth) { line += ch; continue; }
    if (lines.length === maxLines - 1) {
      while (context.measureText(`${line}…`).width > maxWidth) line = line.slice(0, -1);
      return [...lines, `${line}…`];
    }
    lines.push(line);
    line = ch;
  }
  return line ? [...lines, line] : lines;
}

async function renderPollBlob(pair: readonly [WishPhoto, WishPhoto]) {
  const imgs = await Promise.all(pair.map(async photo => {
    const img = new Image();
    img.src = photoAsset(photo.image);
    await img.decode();
    return img;
  }));
  const canvas = document.createElement('canvas');
  canvas.width = 1080;
  canvas.height = 860;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('画布不可用');
  const font = '-apple-system, BlinkMacSystemFont, "PingFang SC", "Noto Sans SC", sans-serif';
  ctx.fillStyle = '#fbf6f1';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = '#fffdfb';
  ctx.beginPath();
  ctx.roundRect(24, 24, canvas.width - 48, canvas.height - 48, 32);
  ctx.fill();
  ctx.strokeStyle = '#e8ddd3';
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.textBaseline = 'top';
  ctx.fillStyle = '#8a333b';
  ctx.font = `600 26px ${font}`;
  ctx.fillText('Yike Nail · 闺蜜帮选投票卡', 56, 52);
  ctx.fillStyle = '#2c211d';
  ctx.font = `600 40px "Noto Serif SC", ${font}`;
  ctx.fillText('明天做美甲，帮我选 A 还是 B？', 56, 94);

  const cardWidth = 468;
  const cardHeight = 560;
  const top = 168;
  const labels = ['A', 'B'] as const;
  pair.forEach((item, index) => {
    const x = 56 + index * (cardWidth + 32);
    const img = imgs[index];
    ctx.fillStyle = '#f4eae1';
    ctx.beginPath();
    ctx.roundRect(x, top, cardWidth, cardHeight, 22);
    ctx.fill();
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(x, top, cardWidth, cardHeight, 22);
    ctx.clip();
    const scale = Math.max(cardWidth / img.naturalWidth, cardHeight / img.naturalHeight);
    const w = img.naturalWidth * scale;
    const h = img.naturalHeight * scale;
    ctx.drawImage(img, x + (cardWidth - w) / 2, top + (cardHeight - h) / 2, w, h);
    ctx.restore();

    ctx.fillStyle = '#ad4b54';
    ctx.beginPath();
    ctx.arc(x + 42, top + 42, 26, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#fffdfb';
    ctx.font = `700 28px ${font}`;
    ctx.textAlign = 'center';
    ctx.fillText(labels[index], x + 42, top + 27);
    ctx.textAlign = 'left';

    ctx.fillStyle = '#2c211d';
    ctx.font = `600 26px ${font}`;
    const lines = fitText(ctx, item.nail.title, cardWidth, 2);
    lines.forEach((line, lineIndex) => ctx.fillText(line, x, top + cardHeight + 18 + lineIndex * 36));
  });
  return canvasImage(canvas);
}

export function WishPairCompare({ photos, onClose, onPin }: {
  photos: WishPhoto[]; onClose: () => void; onPin: (photo: WishPhoto) => void;
}) {
  const { priority } = useWishPriority();
  const preferredIndex = Math.max(0, photos.findIndex(item => item.key === priority));
  const [slot, setSlot] = useState<0 | 1>(0);
  const [pairKeys, setPairKeys] = useState<[string, string]>(() => {
    const first = photos[preferredIndex] ?? photos[0];
    const second = photos.find(item => item.key !== first.key) ?? photos[1];
    return [first.key, second.key];
  });
  const { zoom, origin, panning, changeZoom, beginPan, pan, endPan } = useComparisonZoom();
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState('');

  const first = photos.find(item => item.key === pairKeys[0]) ?? photos[0];
  const second = photos.find(item => item.key === pairKeys[1] && item.key !== first.key)
    ?? photos.find(item => item.key !== first.key) ?? photos[1];
  const pair: readonly [WishPhoto, WishPhoto] = [first, second];
  const shareReady = canShareImageFile();

  function assignSlot(key: string) {
    setPairKeys(current => {
      if (slot === 0) return key === current[1] ? [current[1], current[0]] : [key, current[1]];
      return key === current[0] ? [current[1], current[0]] : [current[0], key];
    });
  }

  async function exportPoll(share = false) {
    setSaving(true);
    setStatus('');
    try {
      const blob = await renderPollBlob(pair);
      if (share && await shareImageFile(blob, 'Yike-Nail-帮选投票卡.png', '帮我选 A 还是 B？')) {
        setStatus('已打开分享面板');
      } else {
        downloadFile(blob, 'Yike-Nail-帮选投票卡.png');
        setStatus('已生成闺蜜帮选卡');
      }
    } catch (error) {
      if (error instanceof Error && error.name === 'AbortError') return;
      setStatus('生成失败，请重试');
    } finally {
      setSaving(false);
    }
  }

  return <Dialog title="双款自由比对" className="wish-compare-dialog wish-duel-dialog" onClose={onClose} onEdgeBack={onClose}>
    <header className="wish-dialog-heading">
      <h2>双款自由比对</h2>
      <CloseButton onClose={onClose} />
    </header>
    {photos.length > 2 && <div className="wish-duel-picker">
      <div className="wish-duel-slots" role="group" aria-label="选择要替换的位置">
        <button type="button" className="pill" aria-pressed={slot === 0} onClick={() => setSlot(0)}>选 A 款</button>
        <button type="button" className="pill" aria-pressed={slot === 1} onClick={() => setSlot(1)}>选 B 款</button>
      </div>
      <div className="wish-duel-strip" role="group" aria-label="从想做清单选款">
        {photos.map(item => {
          const badge = item.key === first.key ? 'A' : item.key === second.key ? 'B' : '';
          return <button type="button" key={item.key} className="wish-duel-thumb" data-slot={badge || undefined}
            aria-label={`将 ${item.nail.title} 放入 ${slot === 0 ? 'A' : 'B'} 位`}
            aria-pressed={Boolean(badge)} onClick={() => assignSlot(item.key)}>
            <Photo image={item.image} preferPreview alt="" />
            {badge && <span>{badge}</span>}
          </button>;
        })}
      </div>
    </div>}
    <div className="wish-comparison">
      {pair.map((photo, index) => <section className="wish-comparison-choice" key={photo.key} aria-label={`${index === 0 ? 'A 款' : 'B 款'} · ${photo.nail.title}`}>
        <div className="wish-comparison-frame" data-zoomed={zoom > 1 || undefined} data-panning={panning || undefined}
          style={{ '--zoom': zoom, '--zoom-x': `${origin.x}%`, '--zoom-y': `${origin.y}%` } as CSSProperties}
          onPointerDown={beginPan} onPointerMove={pan} onPointerUp={endPan} onPointerCancel={endPan} onLostPointerCapture={endPan}>
          <Photo image={photo.image} alt={photo.nail.title} eager />
          <span className="wish-duel-badge" aria-hidden="true">{index === 0 ? 'A' : 'B'}</span>
        </div>
        <button type="button" className="button" aria-pressed={priority === photo.key}
          onClick={() => { onPin(photo); setStatus(`已将「${index === 0 ? 'A' : 'B'} 款」设为本次预约首选，已在想做置顶`); }}>
          <Crown size={15} aria-hidden="true" />{priority === photo.key ? '已是预约首选' : `设 ${index === 0 ? 'A' : 'B'} 为首选`}
        </button>
      </section>)}
    </div>
    <div className="wish-duel-footer">
      <label className="wish-zoom-control">
        <span>同步放大</span>
        <input type="range" min="1" max="3" step="0.25" value={zoom} aria-label="同步放大两张图"
          onChange={event => changeZoom(Number(event.target.value))} />
        <output className="mono">{zoom}×</output>
      </label>
      <div className="wish-duel-actions">
        <button type="button" className="button primary" disabled={saving} onClick={() => void exportPoll(false)}>
          <Download size={16} aria-hidden="true" />{saving ? '正在生成…' : '生成闺蜜帮选图'}
        </button>
        {shareReady && <button type="button" className="button" disabled={saving} onClick={() => void exportPoll(true)}>
          <Share2 size={16} aria-hidden="true" />分享给闺蜜
        </button>}
        {status && <p className="muted" role="status">{status}</p>}
      </div>
    </div>
  </Dialog>;
}
