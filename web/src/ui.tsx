import { Component, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { ArrowUp, Check, ChevronLeft, ChevronRight, ExternalLink, Heart, ImageOff, LayoutGrid, PanelsTopLeft, RotateCw, Sparkles, X } from 'lucide-react';
import { asset, dimensions, feedPhotoAsset, photoAsset, toggleValue, type Catalog, type Dimension, type NailImage, type Taxonomy } from './data';

const WARM_POOL_LIMIT = 6;
const warmedUrls = new Set<string>();
const warmRing: HTMLImageElement[] = [];

export function warmPhoto(url: string) {
  if (!url || warmedUrls.has(url) || typeof Image === 'undefined') return;
  warmedUrls.add(url);
  if (warmedUrls.size > 200) warmedUrls.clear();
  const img = new Image();
  img.decoding = 'async';
  img.src = url;
  warmRing.push(img);
  if (warmRing.length > WARM_POOL_LIMIT) warmRing.shift();
}

export function Brand({ studio = false, href = './', onHome }: { studio?: boolean; href?: string; onHome?: () => void }) {
  return <a className="brand" href={href} onClick={onHome && (event => {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    onHome();
  })}>
    <img className="brand-avatar" src={asset('icons/brand-avatar.webp?v=portrait-a76b5094')} alt="" width={32} height={32} decoding="async" />
    <span>Yike {studio ? 'Studio' : 'Nail'}</span>
  </a>;
}

export function BrowseHeader({ children, below, wishCount, wishActive, wishPulse = 0, onWish, onHome, scrolled }: {
  children: ReactNode; below?: ReactNode; wishCount: number; wishActive?: boolean; wishPulse?: number; onWish: () => void; scrolled?: boolean;
  onHome?: () => void;
}) {
  const [press, setPress] = useState(0);
  return <header className="site-header" data-scrolled={scrolled || undefined}>
    <div className="header-inner">
      <Brand onHome={onHome} />
      <div className="header-tool">{children}</div>
      <button type="button" className="icon-button header-wish" aria-label="想做" aria-pressed={wishActive}
        aria-description={wishCount ? `已收藏 ${wishCount} 张` : undefined} title="想做"
        onClick={() => { setPress(value => value + 1); onWish(); }}>
        <Heart key={press + wishPulse} className={press || wishPulse ? 'wish-pop' : undefined} size={21}
          fill={wishActive ? 'currentColor' : 'none'} aria-hidden="true" />
        {wishCount > 0 && <span className="wish-count" aria-hidden="true"><span className="wish-count-value" key={wishCount}>{wishCount}</span></span>}
      </button>
      {__STUDIO__ && <a className="icon-button studio-entry" href="?studio=collect" aria-label="进入管理台" title="进入管理台">
        <PanelsTopLeft size={19} />
      </a>}
    </div>
    {below}
  </header>;
}

export function ModeDock({ playing, wishActive, onChange, onShuffle }: {
  playing: boolean; wishActive: boolean; onChange: (playing: boolean) => void; onShuffle: () => boolean;
}) {
  const [spin, setSpin] = useState(0);
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    if (playing) return;
    const measure = () => setScrolled(scrollY > 1.5 * innerHeight);
    measure();
    window.addEventListener('scroll', measure, { passive: true });
    window.addEventListener('resize', measure);
    return () => {
      window.removeEventListener('scroll', measure);
      window.removeEventListener('resize', measure);
    };
  }, [playing]);
  const toTop = !playing && scrolled;
  const actionLabel = toTop ? '回到顶部' : '刷新显示顺序';
  return <div className={`browse-dock${playing ? ' is-feed' : ''}`}>
    <nav className="mode-dock" style={{ '--dock-index': playing ? 0 : 1 } as CSSProperties}
      aria-label="浏览方式" data-wish-active={wishActive || undefined}>
      <span className="mode-dock-thumb" aria-hidden="true" />
      <button type="button" aria-pressed={playing} onClick={() => { if (!playing) onChange(true); }}>
        <Sparkles size={17} /> <span>随心选</span>
      </button>
      <button type="button" aria-pressed={!playing && !wishActive} onClick={() => { if (playing || wishActive) onChange(false); }}>
        <LayoutGrid size={17} /> <span>细心挑</span>
      </button>
    </nav>
    <button type="button" className="icon-button dock-shuffle" aria-label={actionLabel} title={actionLabel}
      onClick={() => {
        if (toTop) window.scrollTo({ top: 0, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' });
        else if (onShuffle()) setSpin(value => value + 1);
      }}>
      {toTop ? <ArrowUp size={20} aria-hidden="true" />
        : <RotateCw key={spin} className={spin ? 'dock-shuffle-spin' : undefined} size={20} aria-hidden="true" />}
    </button>
  </div>;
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

export function Photo({ image, src, preferPreview = false, underlay, alt, eager = false, className = '', predecode = false, priority, onSettled }: {
  image: NailImage; alt: string; eager?: boolean; className?: string; predecode?: boolean;
  src?: string; preferPreview?: boolean; underlay?: string;
  priority?: 'high' | 'low'; onSettled?: (status: 'loaded' | 'failed') => void;
}) {
  const full = src ?? photoAsset(image);
  const preview = preferPreview ? feedPhotoAsset(image) : full;
  const [fallback, setFallback] = useState(false);
  const activeSrc = fallback || !preferPreview ? full : preview;
  const [state, setState] = useState<'loading' | 'loaded' | 'failed'>('loading');
  const [instant, setInstant] = useState(false);
  const imgRef = useRef<HTMLImageElement>(null);

  useLayoutEffect(() => {
    const img = imgRef.current;
    if (!img || !img.complete || img.naturalWidth <= 0) return;
    setInstant(true);
    setState('loaded');
  }, [activeSrc]);

  useEffect(() => {
    if (state !== 'loading') onSettled?.(state);
  }, [state, onSettled]);

  const photoStyle: CSSProperties = {
    '--photo-ratio': image.width / image.height,
    '--photo-color': image.dominantColor,
    ...(underlay && state === 'loading' ? { backgroundImage: `url("${underlay}")` } : undefined),
  } as CSSProperties;

  return <div className={`photo ${state}${instant ? ' instant' : ''} ${className}`} style={photoStyle}>
    {state === 'failed'
      ? <span role="img" aria-label={`${alt}，图片加载失败`} className="photo-error"><ImageOff size={22} /></span>
      : <img ref={imgRef} key={activeSrc} src={activeSrc} alt={alt} width={image.width} height={image.height}
          loading={eager ? 'eager' : 'lazy'} decoding="async" fetchPriority={priority}
          onLoad={event => {
            const target = event.currentTarget;
            if ((predecode || !eager) && target.decode) {
              void target.decode().finally(() => setState('loaded')).catch(() => {});
            } else {
              setState('loaded');
            }
          }} onError={() => {
            if (!fallback && activeSrc !== full) {
              setFallback(true);
              setState('loading');
            } else {
              setState('failed');
            }
          }} />}
  </div>;
}

export function WishButton({ wished, locked = false, onClick, className = '', label = false, target = '这张图' }: {
  wished: boolean; locked?: boolean; onClick: () => void; className?: string; label?: boolean; target?: string;
}) {
  const [press, setPress] = useState(0);
  const name = locked ? `馆主已将${target}加入想做` : `${wished ? '取消想做' : '加入想做'} · ${target}`;
  return <button type="button" className={`wish-button ${className}`} aria-pressed={wished}
    aria-label={name} title={name} onClick={() => { setPress(value => value + 1); onClick(); }}>
    <Heart key={press} className={press ? 'wish-pop' : undefined} size={18} fill={wished ? 'currentColor' : 'none'} />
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

export function TagOptions({ catalog, values, onChange, keys = dimensions, hideLegends = false }: {
  catalog: Catalog; values: Taxonomy; onChange: (values: Taxonomy) => void; keys?: readonly Dimension[]; hideLegends?: boolean;
}) {
  return <div className="tag-groups">
    {keys.map(key => <fieldset key={key}>
      <legend className={hideLegends ? 'sr-only' : undefined}>{catalog[key].label}</legend>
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

export function Thumbnails({ images, index, hydrated, onChoose }: {
  images: NailImage[]; index: number; hydrated: boolean; onChoose: (index: number) => void;
}) {
  const strip = useRef<HTMLDivElement>(null);
  const [nearby, setNearby] = useState(new Set<number>());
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

  useEffect(() => {
    const root = strip.current;
    if (!root || !hydrated || !('IntersectionObserver' in window)) return;
    const positions = new Map(Array.from(root.children, (element, position) => [element, position]));
    const observer = new IntersectionObserver(entries => {
      setNearby(current => {
        const next = new Set(current);
        for (const entry of entries) {
          const position = positions.get(entry.target);
          if (position === undefined) continue;
          if (entry.isIntersecting) next.add(position);
          else next.delete(position);
        }
        return next;
      });
    }, { root, rootMargin: '0px 54px' });
    positions.forEach((_, element) => observer.observe(element));
    return () => observer.disconnect();
  }, [hydrated, images]);

  if (images.length < 2) return null;
  return <div className="thumb-strip" ref={strip} aria-label="图片缩略图">
    {images.map((image, position) => <button type="button" key={image.src} className="thumb"
      aria-label={`第 ${position + 1} 张图`} aria-pressed={position === index} onClick={() => onChoose(position)}>
      {hydrated && (Math.abs(position - index) <= 5 || nearby.has(position))
        ? <Photo image={image} preferPreview alt="" priority="low" /> : <span className="thumb-placeholder" aria-hidden="true" />}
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

export function Dialog({ title, onClose, onEdgeBack, onEnterEnd, top, className = '', children }: {
  title: string; onClose: () => void; onEdgeBack?: () => void; onEnterEnd?: () => void;
  top?: ReactNode; className?: string; children: ReactNode;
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
    {top}
    <div className="dialog-inner" onAnimationEnd={onEnterEnd && (event => {
      if (event.target === event.currentTarget) onEnterEnd();
    })}>{children}{onEdgeBack && <EdgeBack onBack={onEdgeBack} />}</div>
  </dialog>;
}

export function CloseButton({ onClose }: { onClose: () => void }) {
  return <button type="button" className="icon-button close-button" aria-label="关闭" onClick={onClose}><X size={21} /></button>;
}

export function ToolLoading({ onClose, failed = false, inline = false }: {
  onClose: () => void; failed?: boolean; inline?: boolean;
}) {
  const message = <p role={failed ? 'alert' : 'status'}>{failed ? '工具暂时无法打开，恢复网络后可刷新重试。' : '正在打开…'}</p>;
  return inline ? message : <Dialog title={failed ? '工具暂时无法打开' : '正在打开工具'}
    onClose={onClose} onEdgeBack={onClose} className="tool-loading">
    <CloseButton onClose={onClose} />{message}
  </Dialog>;
}

export class ToolBoundary extends Component<{ onClose: () => void; children: ReactNode; inline?: boolean }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    return this.state.failed ? <ToolLoading onClose={this.props.onClose} inline={this.props.inline} failed /> : this.props.children;
  }
}

export function EmptyArt() {
  return <div aria-hidden="true" className="empty-art"><Swatch color="#F4EAE1" /><Swatch color="#FCECEF" /><Swatch color="#FFFDFB" /></div>;
}
