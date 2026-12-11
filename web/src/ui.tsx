import { Component, createContext, useContext, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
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

function pulseHeart(icon: SVGSVGElement | null, positive: boolean) {
  if (!icon || matchMedia('(prefers-reduced-motion: reduce)').matches || typeof icon.animate !== 'function') return;
  icon.getAnimations().forEach(animation => animation.cancel());
  if (positive) {
    icon.animate([
      { transform: 'scale(1)' },
      { transform: 'scale(1.24)', offset: 0.42 },
      { transform: 'scale(.95)', offset: 0.78 },
      { transform: 'scale(1)' },
    ], { duration: 220, easing: 'cubic-bezier(.22, .88, .34, 1)' });
  } else {
    icon.animate([
      { transform: 'scale(1)' },
      { transform: 'scale(.84)', offset: 0.45 },
      { transform: 'scale(1)' },
    ], { duration: 160, easing: 'cubic-bezier(.2, 0, 0, 1)' });
  }
}

export function IconSwap({ second, firstIcon, secondIcon }: {
  second: boolean; firstIcon: ReactNode; secondIcon: ReactNode;
}) {
  return <span className="icon-swap" data-second={second || undefined} aria-hidden="true">
    <span className="icon-swap-item is-first">{firstIcon}</span>
    <span className="icon-swap-item is-overlay is-second">{secondIcon}</span>
  </span>;
}

export function CountBadge({ count }: { count: number }) {
  const prevRef = useRef(count);
  useEffect(() => { prevRef.current = count; }, [count]);
  if (count <= 0) return null;
  const prev = prevRef.current;
  const trend = prev === 0 && count > 0 ? 'enter' : count > prev ? 'up' : count < prev ? 'down' : 'none';
  return <span className="wish-count" aria-hidden="true" data-trend={trend !== 'none' ? trend : undefined}>
    <span className="wish-count-value" key={count} data-trend={trend === 'up' || trend === 'down' ? trend : undefined}>{count}</span>
  </span>;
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
  const heartRef = useRef<SVGSVGElement>(null);
  const pulseRef = useRef(wishPulse);
  useEffect(() => {
    if (wishPulse > pulseRef.current) pulseHeart(heartRef.current, true);
    pulseRef.current = wishPulse;
  }, [wishPulse]);
  return <header className="site-header" data-scrolled={scrolled || undefined}>
    <div className="header-inner">
      <Brand onHome={onHome} />
      <div className="header-tool">{children}</div>
      <button type="button" className="icon-button header-wish" aria-label="想做" aria-pressed={wishActive}
        aria-description={wishCount ? `已收藏 ${wishCount} 张` : undefined} title="想做"
        onClick={() => { pulseHeart(heartRef.current, !wishActive); onWish(); }}>
        <Heart ref={heartRef} size={21} fill={wishActive ? 'currentColor' : 'none'} aria-hidden="true" />
        <CountBadge count={wishCount} />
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
      <IconSwap second={toTop}
        firstIcon={<span className="dock-shuffle-rotor" style={{ transform: spin ? `rotate(${spin * 360}deg)` : undefined }}><RotateCw size={20} /></span>}
        secondIcon={<ArrowUp size={20} />} />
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
  const heartRef = useRef<SVGSVGElement>(null);
  const name = locked ? `馆主已将${target}加入想做` : `${wished ? '取消想做' : '加入想做'} · ${target}`;
  return <button type="button" className={`wish-button ${className}`} aria-pressed={wished}
    aria-label={name} title={name} onClick={() => { pulseHeart(heartRef.current, !wished); onClick(); }}>
    <Heart ref={heartRef} size={18} fill={wished ? 'currentColor' : 'none'} />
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

const DialogCloseContext = createContext<((afterClose?: () => void, via?: 'default' | 'edge') => void) | null>(null);

function spawnDialogExitGhost(dialog: HTMLDialogElement, inner: HTMLElement, className: string, via: 'default' | 'edge') {
  const rect = inner.getBoundingClientRect();
  if (!rect.width || !rect.height) return;
  const sources = [inner, ...Array.from(inner.querySelectorAll<HTMLElement>('*'))];
  const scrollPositions = sources.map(el => [el.scrollTop, el.scrollLeft] as const);

  const ghost = document.createElement('div');
  ghost.className = `dialog dialog-exit-ghost ${className}`.trim();
  ghost.dataset.closing = via;
  ghost.setAttribute('aria-hidden', 'true');
  ghost.inert = true;
  const edgeX = dialog.style.getPropertyValue('--edge-drag-x');
  if (edgeX) ghost.style.setProperty('--edge-drag-x', edgeX);

  const innerClone = inner.cloneNode(true) as HTMLElement;
  innerClone.removeAttribute('id');
  innerClone.querySelectorAll('[id]').forEach(el => el.removeAttribute('id'));
  innerClone.style.position = 'fixed';
  innerClone.style.left = `${rect.left}px`;
  innerClone.style.top = `${rect.top}px`;
  innerClone.style.width = `${rect.width}px`;
  innerClone.style.height = `${rect.height}px`;
  innerClone.style.margin = '0';

  ghost.append(innerClone);
  document.body.append(ghost);

  const targets = [innerClone, ...Array.from(innerClone.querySelectorAll<HTMLElement>('*'))];
  targets.forEach((el, index) => {
    const [top, left] = scrollPositions[index] ?? [0, 0];
    if (top) el.scrollTop = top;
    if (left) el.scrollLeft = left;
  });

  let removed = false;
  const cleanup = () => {
    if (removed) return;
    removed = true;
    window.clearTimeout(timer);
    innerClone.removeEventListener('animationend', onEnd);
    ghost.remove();
  };
  const onEnd = (event: AnimationEvent) => {
    if (event.target === innerClone) cleanup();
  };
  const timer = window.setTimeout(cleanup, via === 'edge' ? 175 : 165);
  innerClone.addEventListener('animationend', onEnd);
}

function EdgeBack({ onBack }: { onBack: () => void }) {
  const requestClose = useContext(DialogCloseContext);
  const swipe = useRef<{
    pointer: number; x: number; y: number; time: number; horizontal?: boolean;
    dialog: HTMLDialogElement | null; inner: HTMLElement | null;
  }>(undefined);

  function finish(clientX: number, clientY: number, cancelled = false) {
    const start = swipe.current;
    if (!start) return;
    swipe.current = undefined;
    const { dialog, inner } = start;
    const dx = Math.max(0, clientX - start.x);
    const dy = Math.abs(clientY - start.y);
    const duration = Math.max(1, performance.now() - start.time);
    const shouldClose = !cancelled && start.horizontal
      && (dx >= 64 || (dx >= 32 && dx / duration >= 0.45)) && dx >= dy * 1.35;
    if (dialog) {
      delete dialog.dataset.draggingBack;
      dialog.style.removeProperty('--edge-drag-progress');
    }
    if (shouldClose) {
      if (requestClose) requestClose(onBack, 'edge');
      else onBack();
      return;
    }
    if (dialog) dialog.style.removeProperty('--edge-drag-x');
    if (start.horizontal && dx > 0 && inner && !matchMedia('(prefers-reduced-motion: reduce)').matches && typeof inner.animate === 'function') {
      inner.animate([
        { transform: `translate3d(${dx}px, 0, 0)` },
        { transform: 'translate3d(0, 0, 0)' },
      ], { duration: 180, easing: 'cubic-bezier(.22, 1, .36, 1)' });
    }
  }

  return <div className="dialog-back-edge" aria-hidden="true"
    onPointerDown={event => {
      if (event.pointerType !== 'touch' || !event.isPrimary) return;
      swipe.current = {
        pointer: event.pointerId, x: event.clientX, y: event.clientY, time: performance.now(),
        dialog: event.currentTarget.closest('dialog'), inner: event.currentTarget.parentElement,
      };
      event.currentTarget.setPointerCapture(event.pointerId);
    }}
    onPointerMove={event => {
      const start = swipe.current;
      if (!start || start.pointer !== event.pointerId) return;
      const dx = event.clientX - start.x;
      const dy = Math.abs(event.clientY - start.y);
      if (start.horizontal === undefined) {
        if (dx >= 18 && dx >= dy * 1.35) start.horizontal = true;
        else if (dy >= 18 && dy >= Math.abs(dx) * 1.35) start.horizontal = false;
      }
      if (start.horizontal && start.dialog) {
        const dragX = Math.max(0, dx);
        start.dialog.dataset.draggingBack = 'true';
        start.dialog.style.setProperty('--edge-drag-x', `${dragX}px`);
        start.dialog.style.setProperty('--edge-drag-progress', `${Math.min(1, dragX / Math.max(1, window.innerWidth))}`);
      }
    }}
    onPointerUp={event => {
      if (swipe.current?.pointer === event.pointerId) finish(event.clientX, event.clientY);
    }}
    onPointerCancel={event => {
      if (swipe.current?.pointer === event.pointerId) finish(event.clientX, event.clientY, true);
    }}
    onLostPointerCapture={event => {
      if (swipe.current?.pointer === event.pointerId) finish(swipe.current.x, swipe.current.y, true);
    }} />;
}

export function Dialog({ title, onClose, onEdgeBack, onEnterEnd, canDismiss, top, className = '', children }: {
  title: string; onClose: () => void; onEdgeBack?: () => void; onEnterEnd?: () => void;
  canDismiss?: () => boolean; top?: ReactNode; className?: string; children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const innerRef = useRef<HTMLDivElement>(null);
  const latest = useRef({ onClose, canDismiss, className });
  latest.current = { onClose, canDismiss, className };

  useEffect(() => {
    document.querySelectorAll('.dialog-exit-ghost').forEach(node => node.remove());
    const dialog = ref.current;
    const opener = document.activeElement;
    dialog?.showModal();
    return () => {
      dialog?.close();
      if (opener instanceof HTMLElement && opener.isConnected) opener.focus({ preventScroll: true });
    };
  }, []);

  function requestClose(afterClose?: () => void, via: 'default' | 'edge' = 'default') {
    if (!afterClose && latest.current.canDismiss && !latest.current.canDismiss()) {
      latest.current.onClose();
      return;
    }
    const done = afterClose ?? latest.current.onClose;
    if (!matchMedia('(prefers-reduced-motion: reduce)').matches && ref.current && innerRef.current) {
      spawnDialogExitGhost(ref.current, innerRef.current, latest.current.className, via);
    }
    done();
  }

  return <DialogCloseContext.Provider value={requestClose}>
    <dialog ref={ref} aria-label={title} className={`dialog ${className}`}
      onClick={event => { if (event.target === event.currentTarget) requestClose(); }}
      onCancel={event => { event.preventDefault(); requestClose(); }}>
      {top}
      <div ref={innerRef} className="dialog-inner" onAnimationEnd={onEnterEnd && (event => {
        if (event.target === event.currentTarget) onEnterEnd();
      })}>{children}{onEdgeBack && <EdgeBack onBack={onEdgeBack} />}</div>
    </dialog>
  </DialogCloseContext.Provider>;
}

export function CloseButton({ onClose }: { onClose: () => void }) {
  const requestClose = useContext(DialogCloseContext);
  return <button type="button" className="icon-button close-button" aria-label="关闭"
    onClick={() => requestClose ? requestClose(onClose) : onClose()}><X size={21} /></button>;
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
