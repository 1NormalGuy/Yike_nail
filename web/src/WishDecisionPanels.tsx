import { useEffect, useRef, useState, type CSSProperties, type PointerEvent } from 'react';
import { Crown } from 'lucide-react';
import { CloseButton, Dialog, Photo } from './ui';
import type { WishPhoto } from './WishDecisions';
import './wishDecisionPanels.css';

function drawEntrants(photos: WishPhoto[]) {
  const remaining = [...photos];
  const count = Math.min(remaining.length, 5);
  for (let index = 0; index < count; index++) {
    const target = index + Math.floor(Math.random() * (remaining.length - index));
    [remaining[index], remaining[target]] = [remaining[target], remaining[index]];
  }
  return remaining.slice(0, count);
}

const centered = { x: 50, y: 50 };
const clampOrigin = (percent: number) => Math.max(0, Math.min(100, percent));

export function WishTournament({ photos, onClose, onPin }: { photos: WishPhoto[]; onClose: () => void; onPin: (photo: WishPhoto) => void }) {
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
