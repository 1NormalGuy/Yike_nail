import { useEffect, useRef, useState } from 'react';
import { ArrowDown, ArrowUp, GripVertical, Plus, RotateCcw, Sparkles, X } from 'lucide-react';
import { dimensions, getStored, setStored, toggleValue, wishedByStudio, type Catalog, type Nail } from '../data';
import { photoPalette, readPhotoVision } from '../photoVision';
import type { VisionIndex } from '../recommend';
import { CloseButton, Dialog, Palette, Photo, SourceLink, TagOptions, WishButton } from '../ui';
import { api, message } from './api';

interface Form {
  title: string;
  noteText: string;
  order: string[];
  removed: string[];
  selected: string;
  taxonomy: Nail['taxonomy'];
  palette: string[];
  customTags: string[];
  imageWishes: string[];
}

interface Saved { revision: string; form: Form & { wishlisted?: boolean } }

function initialFormFromNail(nail: Nail): Form {
  return {
    title: nail.title,
    noteText: nail.noteText,
    order: nail.images.map(image => image.src),
    removed: [],
    selected: nail.images[0]?.src ?? '',
    taxonomy: nail.taxonomy,
    palette: nail.palette,
    customTags: nail.customTags,
    imageWishes: nail.images.filter(image => wishedByStudio(nail, image)).map(image => image.src),
  };
}

export function Editor({ nail, catalog, vision, onClose, onSave }: {
  nail: Nail; catalog: Catalog; vision?: VisionIndex; onClose: () => void; onSave: (saved: Nail) => void;
}) {
  const key = `yike-editor:${nail.id}`;
  const [saved] = useState(() => getStored<Saved | null>(key, null));
  const restored = saved?.revision === nail.updatedAt;
  const [showRestored, setShowRestored] = useState(restored);
  const [form, setForm] = useState<Form>(() => restored ? {
    ...saved.form,
    imageWishes: saved.form.imageWishes ?? (saved.form.wishlisted && nail.images[0] ? [nail.images[0].src] : []),
  } : initialFormFromNail(nail));
  const [tag, setTag] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState('');
  const [aiNotice, setAiNotice] = useState('');
  const [confirmAction, setConfirmAction] = useState<'discard' | 'reset' | null>(null);
  const drag = useRef('');
  const changed = useRef(restored);
  const media = new Map(nail.images.map(image => [image.src, image]));
  const annotations = new Map(nail.images.map(image => [image.src, readPhotoVision(image, vision)]));
  const order = form.order;
  const images = order.filter(src => !form.removed.includes(src));
  const selected = images.includes(form.selected) ? form.selected : (images[0] ?? '');
  const suggestions = images.flatMap(src => {
    const visual = annotations.get(src);
    return visual?.usable ? [{ image: media.get(src)!, visual }] : [];
  });
  const flaggedRemovable = images.filter(src => annotations.get(src)?.shotType === 'non_nail');
  const canCleanJunk = flaggedRemovable.length > 0 && images.length - flaggedRemovable.length >= 1;

  useEffect(() => {
    if (changed.current) setStored(key, { revision: nail.updatedAt, form });
  }, [key, nail.updatedAt, form]);

  function edit(patch: Partial<Form>) {
    changed.current = true;
    setForm(current => ({ ...current, ...patch }));
  }

  function move(src: string, onto: string) {
    if (!src || src === onto || !images.includes(src) || !images.includes(onto)) return;
    const target = order.indexOf(onto);
    const next = order.filter(item => item !== src);
    next.splice(target, 0, src);
    edit({ order: next });
  }

  function adoptVision() {
    const taxonomy = { ...form.taxonomy };
    for (const dimension of dimensions) {
      const allowed = new Set(catalog[dimension].options.map(option => option.label));
      const proposed = suggestions.flatMap(({ visual }) => visual.taxonomy[dimension]).filter(tag => allowed.has(tag));
      taxonomy[dimension] = [...new Set([...form.taxonomy[dimension], ...proposed])];
    }
    const colorSource = suggestions.find(({ image, visual }) => image.src === selected && visual.colors.length)
      ?? suggestions.find(({ visual }) => visual.colors.length);
    const colors = colorSource ? photoPalette(nail, colorSource.image, colorSource.visual) : [];
    const palette = colors.length ? Array.from({ length: 3 }, (_, index) => colors[index] ?? colors[0]) : form.palette;
    edit({ taxonomy, palette });
    setAiNotice('已填入 AI 建议，可继续调整后保存。');
  }

  function addTag() {
    const next = tag.trim().replace(/^#+/, '').trim();
    if (next && !form.customTags.includes(next) && form.customTags.length < 40) {
      edit({ customTags: [...form.customTags, next] });
    }
    setTag('');
  }

  async function recalculate() {
    setBusy('正在提取主色');
    setError('');
    try {
      const answer = await api<{ palette: string[] }>('palette', 'POST', { src: selected });
      edit({ palette: answer.palette });
    } catch (error) {
      setError(message(error));
    } finally {
      setBusy('');
    }
  }

  async function save() {
    if (!images.length || !form.title.trim()) {
      setError('请填写标题并保留至少一张图片。');
      return;
    }
    setBusy('正在保存');
    setError('');
    const payload = {
      title: form.title, noteText: form.noteText, images, taxonomy: form.taxonomy,
      palette: form.palette, customTags: form.customTags,
      imageWishes: images.filter(src => form.imageWishes.includes(src)), revision: nail.updatedAt,
    };
    try {
      const result = await api<Nail>(`nails/${nail.id}`, 'PUT', payload);
      localStorage.removeItem(key);
      onSave(result);
    } catch (error) {
      setError(message(error));
    } finally {
      setBusy('');
    }
  }

  function discard() {
    if (busy) return;
    setError('');
    try {
      localStorage.removeItem(key);
      if (confirmAction === 'reset') {
        changed.current = false;
        setShowRestored(false);
        setAiNotice('');
        setForm(initialFormFromNail(nail));
      } else {
        onClose();
      }
    } catch (error) {
      setError(message(error));
    } finally {
      setConfirmAction(null);
    }
  }

  return <Dialog canDismiss={() => !busy} onClose={() => { if (!busy) onClose(); }} title="编辑美甲" className="editor-dialog studio-dialog">
    <CloseButton onClose={() => { if (!busy) onClose(); }} />
    <header className="editor-header">
      <h2>编辑美甲</h2>
      {showRestored && <p className="editor-restored-note">已恢复上次未保存的编辑。<button type="button" className="text-button"
        disabled={Boolean(busy)} onClick={() => { if (!busy) setConfirmAction('reset'); }}>还原为原帖</button></p>}
    </header>
    <div className="editor-scroll">
      {nail.sourceType === 'video_cover' && <p className="alert info">这是视频笔记，只保存封面图。</p>}
      <div className="editor-grid">
        <section className="editor-media">
          <h3>图片 <span className="mono muted">{images.length} / {order.length}</span></h3>
          <p className="muted">第一张是封面。可拖动或用箭头排序。</p>
          {canCleanJunk && <button type="button" className="text-button" disabled={Boolean(busy)}
            onClick={() => edit({ removed: [...new Set([...form.removed, ...flaggedRemovable])] })}>
            一键移除 {flaggedRemovable.length} 张 AI 识别废片
          </button>}
          {selected && <div className="editor-preview"><Photo key={selected} image={media.get(selected)!} alt={form.title || '美甲图片'} eager /></div>}
          {selected && <div className="detail-image-tools editor-image-tools">
            <span className="mono muted">第 {images.indexOf(selected) + 1} 张</span>
            <WishButton label wished={form.imageWishes.includes(selected)}
              onClick={() => { if (!busy) edit({ imageWishes: toggleValue(form.imageWishes, selected) }); }} />
            <SourceLink href={nail.sourceUrl} />
          </div>}
          {order.length > 0 ? <ul className="editor-images">
            {order.map((src, index) => {
              const removed = form.removed.includes(src);
              const activeIndex = images.indexOf(src);
              const label = activeIndex === 0 ? '封面' : `图 ${index + 1}`;
              const flagged = !removed && annotations.get(src)?.shotType === 'non_nail';
              return <li key={src} className={removed ? 'removed' : ''} data-vision-warning={flagged || undefined} draggable={!removed && !busy}
                onDragStart={event => { drag.current = src; event.dataTransfer.setData('text/plain', src); event.dataTransfer.effectAllowed = 'move'; }}
                onDragOver={event => { if (!removed) event.preventDefault(); }}
                onDragEnd={() => { drag.current = ''; }}
                onDrop={event => { event.preventDefault(); move(drag.current, src); drag.current = ''; }}>
                <span className="drag-handle" aria-hidden="true"><GripVertical size={15} /></span>
                <button type="button" className="choose-preview" aria-label={`预览${label}${flagged ? '，AI 建议移除' : ''}`} aria-pressed={selected === src}
                  disabled={removed || Boolean(busy)} onClick={() => edit({ selected: src })}>
                  <Photo key={src} image={media.get(src)!} alt="" eager />
                  <span className="image-row-label">
                    <span>{removed ? `图 ${index + 1} 已移除` : label}</span>
                    {flagged && <span className="studio-vision-warning">AI 建议移除</span>}
                  </span>
                </button>
                <div className="image-actions">
                  {!removed && <>
                    {activeIndex > 0 && <button className="text-button set-cover" type="button" aria-label={`将${label}设为封面`}
                      disabled={Boolean(busy)} onClick={() => edit({ order: [src, ...order.filter(item => item !== src)], selected: src })}>
                      设为封面
                    </button>}
                    <button className="icon-button" type="button" aria-label={`上移${label}`} title="上移"
                      disabled={activeIndex < 1 || Boolean(busy)} onClick={() => move(src, images[activeIndex - 1])}><ArrowUp size={16} /></button>
                    <button className="icon-button" type="button" aria-label={`下移${label}`} title="下移"
                      disabled={activeIndex >= images.length - 1 || Boolean(busy)} onClick={() => move(src, images[activeIndex + 1])}><ArrowDown size={16} /></button>
                  </>}
                  <button className="icon-button" type="button" aria-label={`${removed ? '恢复' : '移除'}图 ${index + 1}`}
                    title={removed ? '恢复' : '移除'} disabled={Boolean(busy)}
                    onClick={() => edit({ removed: toggleValue(form.removed, src) })}>
                    {removed ? <RotateCcw size={16} /> : <X size={16} />}
                  </button>
                </div>
              </li>;
            })}
          </ul> : <p className="muted">还没有可预览的图片。</p>}
          <div className="editor-palette"><h3>主色色板</h3><Palette colors={form.palette} />
            <button type="button" className="text-button" disabled={!selected || Boolean(busy)} onClick={() => void recalculate()}>
              <Sparkles size={15} /> 用这张图重新取色
            </button>
          </div>
        </section>
        <div className="editor-form">
          <label className="field">标题<input value={form.title} onChange={event => edit({ title: event.target.value })} /></label>
          <label className="field">正文<textarea rows={5} value={form.noteText} onChange={event => edit({ noteText: event.target.value })} /></label>
          {suggestions.length > 0 && <div className="editor-ai">
            <button type="button" className="button" disabled={Boolean(busy)} onClick={adoptVision}>
              <Sparkles size={16} />一键采纳 AI 识别标签与校色
            </button>
            {aiNotice && <p className="muted" role="status">{aiNotice}</p>}
          </div>}
          <TagOptions catalog={catalog} values={form.taxonomy} onChange={taxonomy => edit({ taxonomy })} />
          <div>
            <h3>自定义标签</h3>
            <div className="tag-input">
              <input aria-label="自定义标签" value={tag} maxLength={48} placeholder="输入标签" onChange={event => setTag(event.target.value)}
                onKeyDown={event => { if (event.key === 'Enter' && !event.nativeEvent.isComposing) { event.preventDefault(); addTag(); } }} />
              <button type="button" className="button" disabled={!tag.trim() || form.customTags.length >= 40} onClick={addTag}><Plus size={16} />添加</button>
            </div>
            <div className="pills">{form.customTags.map(value => <button type="button" className="pill" key={value}
              aria-label={`移除标签 ${value}`} onClick={() => edit({ customTags: toggleValue(form.customTags, value) })}>#{value}<X size={14} /></button>)}</div>
          </div>
        </div>
      </div>
    </div>
    <footer className="editor-footer">
      {error && <p className="alert danger" role="alert">{error}</p>}
      <div className="editor-actions">
        <span className="muted" role="status">{busy}</span>
        <button className="text-button" type="button" disabled={Boolean(busy)} onClick={() => { if (!busy) setConfirmAction('discard'); }}>放弃</button>
        <button className="button primary" type="button" disabled={Boolean(busy) || !images.length}
          onClick={() => void save()}>保存修改</button>
      </div>
    </footer>
    {confirmAction && <Dialog title={confirmAction === 'reset' ? '还原为原帖' : '放弃编辑'} className="small-dialog studio-dialog"
      canDismiss={() => !busy} onClose={() => { if (!busy) setConfirmAction(null); }}>
      <CloseButton onClose={() => { if (!busy) setConfirmAction(null); }} />
      <h2>{confirmAction === 'reset' ? '还原为原帖内容？' : '放弃本次编辑？'}</h2>
      <p className="muted">这次未保存的修改会被清除。</p>
      <div className="dialog-actions">
        <button type="button" className="button" disabled={Boolean(busy)} onClick={() => setConfirmAction(null)}>继续编辑</button>
        <button type="button" className="button primary" disabled={Boolean(busy)} onClick={discard}>
          {confirmAction === 'reset' ? '确认还原' : '确认放弃'}
        </button>
      </div>
    </Dialog>}
  </Dialog>;
}
