import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { Check, ChevronLeft, ChevronRight, ExternalLink, Heart, ImageOff, LayoutGrid, Sparkles, X } from 'lucide-react';
import { dimensions, photoAsset, toggleValue, type Catalog, type Dimension, type NailImage, type Taxonomy } from './data';

export function Brand({ studio = false, href = './' }: { studio?: boolean; href?: string }) {
  return <a className="brand" href={href}>
    <span aria-hidden="true" className="brand-mark"><span /><span /></span>
    <span>Yike {studio ? 'Studio' : 'Nail'}</span>
  </a>;
}

export function ModeDock({ playing, onChange }: { playing: boolean; onChange: (playing: boolean) => void }) {
  return <nav className={`mode-dock${playing ? ' is-dark' : ''}`} aria-label="浏览方式">
    <button type="button" aria-pressed={playing} onClick={() => { if (!playing) onChange(true); }}>
      <Sparkles size={17} /> 随心选
    </button>
    <button type="button" aria-pressed={!playing} onClick={() => { if (playing) onChange(false); }}>
      <LayoutGrid size={17} /> 细心挑
    </button>
  </nav>;
}

export function Swatch({ color, className = '' }: { color: string; className?: string }) {
  return <span aria-hidden="true" className={`swatch ${className}`} style={{ '--swatch': color } as CSSProperties} />;
}

export function Palette({ colors, interactive = false }: { colors: string[]; interactive?: boolean }) {
  const [status, setStatus] = useState<{ color: string; copied: boolean }>();
  useEffect(() => {
    if (!status) return;
    const timeout = window.setTimeout(() => setStatus(undefined), 2200);
    return () => window.clearTimeout(timeout);
  }, [status]);

  async function copy(color: string) {
    try {
      await navigator.clipboard.writeText(color);
      setStatus({ color, copied: true });
    } catch {
      setStatus({ color, copied: false });
    }
  }

  if (!interactive) return <span className="palette-mini" aria-label={`主色 ${colors.join('、')}`}>
    {colors.map((color, index) => <Swatch key={`${color}-${index}`} color={color} />)}
  </span>;

  return <div>
    <div className="palette-copy">
      {colors.map((color, index) => <button type="button" key={`${color}-${index}`}
        className="palette-tile" aria-label={`复制色号 ${color}`} onClick={() => void copy(color)}>
        <Swatch color={color} />
        <span className="mono">{color}</span>
      </button>)}
    </div>
    <div className="copy-status" role="status">{status && (
      status.copied ? <><Check size={14} /> 已复制 {status.color}</> : `复制失败，可手动选取 ${status.color}`
    )}</div>
  </div>;
}

export function Photo({ image, alt, eager = false, className = '', predecode = false, priority, onSettled }: {
  image: NailImage; alt: string; eager?: boolean; className?: string; predecode?: boolean;
  priority?: 'high' | 'low'; onSettled?: () => void;
}) {
  const [state, setState] = useState<'loading' | 'loaded' | 'failed'>('loading');
  useEffect(() => {
    if (state !== 'loading') onSettled?.();
  }, [state, onSettled]);
  return <div className={`photo ${state} ${className}`}
    style={{ '--photo-ratio': image.width / image.height, '--photo-color': image.dominantColor } as CSSProperties}>
    {state === 'failed'
      ? <span role="img" aria-label={`${alt}，图片加载失败`} className="photo-error"><ImageOff size={22} /></span>
      : <img src={photoAsset(image)} alt={alt} width={image.width} height={image.height}
          loading={eager ? 'eager' : 'lazy'} decoding="async" fetchPriority={priority}
          onLoad={event => {
            if (predecode && event.currentTarget.decode) void event.currentTarget.decode().finally(() => setState('loaded')).catch(() => {});
            else setState('loaded');
          }} onError={() => setState('failed')} />}
  </div>;
}

export function WishButton({ wished, locked = false, onClick, className = '', label = false, target = '这张图' }: {
  wished: boolean; locked?: boolean; onClick: () => void; className?: string; label?: boolean; target?: string;
}) {
  const name = locked ? `馆主已将${target}加入想做` : `${wished ? '取消想做' : '加入想做'} · ${target}`;
  return <button type="button" className={`wish-button ${className}`} aria-pressed={wished}
    aria-label={name} title={name} onClick={onClick}>
    <Heart size={18} fill={wished ? 'currentColor' : 'none'} />
    {label && <span>{wished ? '已想做' : '想做'}</span>}
  </button>;
}

export function SourceLink({ href, iconOnly = false, className = '' }: {
  href: string; iconOnly?: boolean; className?: string;
}) {
  if (!href) return null;
  return <a className={`${iconOnly ? 'icon-button' : 'text-button'} ${className}`} href={href}
    target="_blank" rel="noreferrer" aria-label="查看小红书原帖" title="查看小红书原帖">
    {!iconOnly && '小红书原帖'} <ExternalLink size={16} />
  </a>;
}

export function TagOptions({ catalog, values, onChange, keys = dimensions }: {
  catalog: Catalog; values: Taxonomy; onChange: (values: Taxonomy) => void; keys?: readonly Dimension[];
}) {
  return <div className="tag-groups">
    {keys.map(key => <fieldset key={key}>
      <legend>{catalog[key].label}</legend>
      <div className="pills">
        {catalog[key].options.map(option => <button type="button" className="pill"
          key={option.label} aria-pressed={values[key].includes(option.label)}
          onClick={() => onChange({ ...values, [key]: toggleValue(values[key], option.label) })}>
          {option.label}
        </button>)}
      </div>
    </fieldset>)}
  </div>;
}

export function Thumbnails({ images, index, onChoose }: { images: NailImage[]; index: number; onChoose: (index: number) => void }) {
  const strip = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const frame = window.requestAnimationFrame(() => {
      const current = strip.current;
      const selected = current?.children[index];
      if (!current || !selected) return;
      const view = current.getBoundingClientRect();
      const photo = selected.getBoundingClientRect();
      if (photo.left < view.left) current.scrollLeft += photo.left - view.left - 4;
      if (photo.right > view.right) current.scrollLeft += photo.right - view.right + 4;
    });
    return () => window.cancelAnimationFrame(frame);
  }, [images, index]);
  if (images.length < 2) return null;
  return <div className="thumb-strip" ref={strip} aria-label="图片缩略图">
    {images.map((image, position) => <button type="button" key={image.src} className="thumb"
      aria-label={`第 ${position + 1} 张图`} aria-pressed={position === index} onClick={() => onChoose(position)}>
      <Photo key={image.src} image={image} alt="" eager />
    </button>)}
  </div>;
}

export function Arrow({ direction, onClick, disabled = false }: {
  direction: 'left' | 'right'; onClick: () => void; disabled?: boolean;
}) {
  const Icon = direction === 'left' ? ChevronLeft : ChevronRight;
  const label = direction === 'left' ? '上一张图' : '下一张图';
  return <button type="button" className={`icon-button picture-arrow ${direction}`}
    aria-label={label} title={label} onClick={onClick} disabled={disabled}><Icon size={20} /></button>;
}

function EdgeBack({ onBack }: { onBack: () => void }) {
  const swipe = useRef<{ pointer: number; x: number; y: number; horizontal?: boolean }>(undefined);

  return <div className="dialog-back-edge" aria-hidden="true"
    onPointerDown={event => {
      if (event.pointerType !== 'touch' || !event.isPrimary) return;
      swipe.current = { pointer: event.pointerId, x: event.clientX, y: event.clientY };
      event.currentTarget.setPointerCapture(event.pointerId);
    }}
    onPointerMove={event => {
      const start = swipe.current;
      if (!start || start.pointer !== event.pointerId || start.horizontal !== undefined) return;
      const dx = event.clientX - start.x;
      const dy = Math.abs(event.clientY - start.y);
      if (dx >= 20 && dx >= dy * 1.4) start.horizontal = true;
      else if (dy >= 20 && dy >= Math.abs(dx) * 1.4) start.horizontal = false;
    }}
    onPointerUp={event => {
      const start = swipe.current;
      if (!start || start.pointer !== event.pointerId) return;
      swipe.current = undefined;
      const dx = event.clientX - start.x;
      if (start.horizontal && dx >= 64 && dx >= Math.abs(event.clientY - start.y) * 1.4) onBack();
    }}
    onPointerCancel={() => { swipe.current = undefined; }}
    onLostPointerCapture={() => { swipe.current = undefined; }} />;
}

export function Dialog({ title, onClose, onEdgeBack, className = '', children }: {
  title: string; onClose: () => void; onEdgeBack?: () => void; className?: string; children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    const opener = document.activeElement;
    dialog?.showModal();
    return () => {
      dialog?.close();
      if (opener instanceof HTMLElement && opener.isConnected) opener.focus({ preventScroll: true });
    };
  }, []);

  return <dialog ref={ref} aria-label={title} className={`dialog ${className}`}
    onClick={event => { if (event.target === event.currentTarget) onClose(); }}
    onCancel={event => { event.preventDefault(); onClose(); }}>
    <div className="dialog-inner">{children}{onEdgeBack && <EdgeBack onBack={onEdgeBack} />}</div>
  </dialog>;
}

export function CloseButton({ onClose }: { onClose: () => void }) {
  return <button type="button" className="icon-button close-button" aria-label="关闭" onClick={onClose}><X size={21} /></button>;
}

export function EmptyArt() {
  return <div aria-hidden="true" className="empty-art"><Swatch color="#F4EAE1" /><Swatch color="#FCECEF" /><Swatch color="#FFFDFB" /></div>;
}
