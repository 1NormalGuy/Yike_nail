import { useEffect, useRef, useState } from 'react';
import { ArrowDown, ArrowUp, GripVertical, Plus, RotateCcw, Sparkles, X } from 'lucide-react';
import { getStored, setStored, toggleValue, wishedByStudio, type Catalog, type Nail } from '../data';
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

export function Editor({ nail, catalog, onClose, onSave }: {
  nail: Nail; catalog: Catalog; onClose: () => void; onSave: (saved: Nail) => void;
}) {
  const key = `yike-editor:${nail.id}`;
  const [saved] = useState(() => getStored<Saved | null>(key, null));
  const restored = saved?.revision === nail.updatedAt;
  const [form, setForm] = useState<Form>(() => restored ? {
    ...saved.form,
    imageWishes: saved.form.imageWishes ?? (saved.form.wishlisted && nail.images[0] ? [nail.images[0].src] : []),
  } : {
    title: nail.title,
    noteText: nail.noteText,
    order: nail.images.map(image => image.src),
    removed: [],
    selected: nail.images[0]?.src ?? '',
    taxonomy: nail.taxonomy,
    palette: nail.palette,
    customTags: nail.customTags,
    imageWishes: nail.images.filter(image => wishedByStudio(nail, image)).map(image => image.src),
  });
  const [tag, setTag] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState('');
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const drag = useRef('');
  const changed = useRef(restored);
  const media = new Map(nail.images.map(image => [image.src, image]));
  const order = form.order;
  const images = order.filter(src => !form.removed.includes(src));
  const selected = images.includes(form.selected) ? form.selected : (images[0] ?? '');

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
    setError('');
    try {
      localStorage.removeItem(key);
      onClose();
    } catch (error) {
      setError(message(error));
    } finally {
      setConfirmDiscard(false);
    }
  }

  return <Dialog onClose={() => { if (!busy) onClose(); }} title="编辑美甲" className="editor-dialog studio-dialog">
    <CloseButton onClose={() => { if (!busy) onClose(); }} />
    <header className="editor-header">
      <h2>编辑美甲</h2>
      {restored && <p>已恢复上次未保存的编辑。</p>}
    </header>
    <div className="editor-scroll">
      {nail.sourceType === 'video_cover' && <p className="alert info">这是视频笔记，只保存封面图。</p>}
      <div className="editor-grid">
        <section className="editor-media">
          <h3>图片 <span className="mono muted">{images.length} / {order.length}</span></h3>
          <p className="muted">第一张是封面。可拖动或用箭头排序。</p>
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
              return <li key={src} className={removed ? 'removed' : ''} draggable={!removed && !busy}
                onDragStart={event => { drag.current = src; event.dataTransfer.setData('text/plain', src); event.dataTransfer.effectAllowed = 'move'; }}
                onDragOver={event => { if (!removed) event.preventDefault(); }}
                onDragEnd={() => { drag.current = ''; }}
                onDrop={event => { event.preventDefault(); move(drag.current, src); drag.current = ''; }}>
                <span className="drag-handle" aria-hidden="true"><GripVertical size={15} /></span>
                <button type="button" className="choose-preview" aria-label={`预览${label}`} aria-pressed={selected === src}
                  disabled={removed || Boolean(busy)} onClick={() => edit({ selected: src })}>
                  <Photo key={src} image={media.get(src)!} alt="" eager /><span>{removed ? `图 ${index + 1} 已移除` : label}</span>
                </button>
                <div className="image-actions">
                  {!removed && <>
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
        <button className="text-button" type="button" disabled={Boolean(busy)} onClick={() => setConfirmDiscard(true)}>放弃</button>
        <button className="button primary" type="button" disabled={Boolean(busy) || !images.length}
          onClick={() => void save()}>保存修改</button>
      </div>
    </footer>
    {confirmDiscard && <Dialog title="放弃编辑" className="small-dialog studio-dialog" onClose={() => setConfirmDiscard(false)}>
      <CloseButton onClose={() => setConfirmDiscard(false)} />
      <h2>放弃本次编辑？</h2>
      <p className="muted">这次未保存的修改会被清除。</p>
      <div className="dialog-actions">
        <button type="button" className="button" onClick={() => setConfirmDiscard(false)}>继续编辑</button>
        <button type="button" className="button primary" onClick={discard}>确认放弃</button>
      </div>
    </Dialog>}
  </Dialog>;
}
