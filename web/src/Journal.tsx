import { useEffect, useId, useState, type ReactNode } from 'react';
import { Archive, Check, FileUp, ImagePlus } from 'lucide-react';
import type { Nail, NailImage } from './data';
import { downloadFile } from './exportFile';
import { journalToday, validJournalPhoto, type JournalRecord } from './journalStore';
import { importJournal, type JournalTransfer } from './journalTransfer';
import { CloseButton, Dialog, Photo } from './ui';
import './journal.css';

export type JournalView = { view: 'archive' | 'transfer' } | { view: 'record'; id: string };
type WishPhoto = { nail: Nail; image: NailImage };

export function Journal({ panel, records, photos, notice, onClose, onOpen, onEdit, onSave, onDelete, onExport, onImport }: {
  panel: JournalView; records: JournalRecord[]; photos: ReadonlyMap<string, WishPhoto>; notice?: ReactNode;
  onClose: () => void; onOpen: (nail: Nail, image: NailImage) => void; onEdit: (record: JournalRecord) => void;
  onSave: (record: JournalRecord) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
  onExport: () => Promise<{ code: string; file: Blob }>; onImport: (transfer: JournalTransfer) => Promise<void>;
}) {
  const record = panel.view === 'record' ? records.find(item => item.id === panel.id) : undefined;
  const title = panel.view === 'archive' ? '已做过手账' : panel.view === 'transfer' ? '手账迁移' : '编辑美甲记录';
  return <Dialog key={panel.view} title={title} onClose={onClose} onEdgeBack={onClose} top={notice} className="journal-dialog">
    <CloseButton onClose={onClose} />
    <h2>{title}</h2>
    {panel.view === 'archive' && (records.length ? <ul className="journal-entries">
      {records.map(item => <ArchiveEntry key={item.id} record={item} photo={photos.get(item.key)}
        onOpen={onOpen} onEdit={() => onEdit(item)} onDelete={() => onDelete(item.id)} />)}
    </ul> : <p className="journal-empty"><Archive size={22} aria-hidden="true" /> 想做完成后，可以在收藏卡片上盖章。</p>)}
    {panel.view === 'record' && (record ? <JournalEditor key={record.id} initial={record}
      photo={photos.get(record.key)} onSave={onSave} /> : <p>这条记录已无法载入。</p>)}
    {panel.view === 'transfer' && <JournalMigration onExport={onExport} onImport={onImport} />}
  </Dialog>;
}

function PersonalPhoto({ photo }: { photo: Blob }) {
  const [url, setUrl] = useState('');
  useEffect(() => {
    const next = URL.createObjectURL(photo);
    setUrl(next);
    return () => URL.revokeObjectURL(next);
  }, [photo]);
  return url && <img className="journal-personal-photo" src={url} alt="本机纪念照" />;
}

function ArchiveEntry({ record, photo, onOpen, onEdit, onDelete }: {
  record: JournalRecord; photo?: WishPhoto; onOpen: (nail: Nail, image: NailImage) => void; onEdit: () => void;
  onDelete: () => Promise<void>;
}) {
  const { date, title, salon, price, rating, note } = record;
  const [confirm, setConfirm] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState('');
  const confirmationId = useId();

  async function remove() {
    if (deleting) return;
    setDeleting(true);
    setError('');
    try {
      await onDelete();
    } catch {
      setError('删除失败，请重试。');
      setDeleting(false);
    }
  }

  return <li>
    {record.photo ? <PersonalPhoto photo={record.photo} /> : photo && <Photo image={photo.image} preferPreview alt={title} />}
    <div className="journal-entry-text">
      <time className="journal-stamp" dateTime={date}>{date.slice(0, 7).replace('-', ' 年 ')} 月 · 已做过</time>
      <h3>{title}</h3>
      {salon && <p>{salon}</p>}
      {(price || rating > 0) && <p>{[price, rating ? `耐看度 ${rating}/5` : ''].filter(Boolean).join(' · ')}</p>}
      {note && <p>{note}</p>}
      <div className="journal-entry-actions">
        {photo && <button className="text-button" type="button" disabled={deleting}
          onClick={() => onOpen(photo.nail, photo.image)}>查看原款</button>}
        <button className="text-button" type="button" disabled={deleting} onClick={onEdit}>编辑记录</button>
        <button className="text-button journal-delete" type="button" aria-label={`删除记录 ${title}`} aria-expanded={confirm}
          aria-controls={confirm ? confirmationId : undefined} disabled={deleting}
          onClick={() => { setConfirm(!confirm); setError(''); }}>删除记录</button>
      </div>
      {confirm && <div className="journal-confirm" id={confirmationId}>
        <p>{record.photo ? '删除这条记录和附带的纪念照？' : '删除这条记录？'}</p>
        <div className="journal-photo-tools">
          <button className="button" type="button" disabled={deleting}
            onClick={() => { setConfirm(false); setError(''); }}>取消</button>
          <button className="button journal-delete" type="button" disabled={deleting}
            onClick={() => void remove()}>{deleting ? '正在删除…' : '确认删除'}</button>
        </div>
        {error && <p role="alert">{error}</p>}
      </div>}
    </div>
  </li>;
}

function JournalEditor({ initial, photo, onSave }: {
  initial: JournalRecord; photo?: WishPhoto; onSave: (record: JournalRecord) => Promise<void>;
}) {
  const [draft, setDraft] = useState(initial);
  const [working, setWorking] = useState(false);
  const [status, setStatus] = useState('');
  return <form className="journal-form" onSubmit={async event => {
    event.preventDefault();
    if (working) return;
    setWorking(true);
    setStatus('');
    try {
      await onSave({ ...draft, salon: draft.salon.trim(), price: draft.price.trim(), note: draft.note.trim() });
    } catch {
      setStatus('手账保存失败，请重试。');
    } finally {
      setWorking(false);
    }
  }}>
    <div className="journal-summary">
      {draft.photo ? <PersonalPhoto photo={draft.photo} /> : photo && <Photo image={photo.image} preferPreview alt="" />}
      <strong>{draft.title}</strong>
    </div>
    <div className="journal-form-grid">
      <label>完成日期<input type="date" required value={draft.date} max={journalToday()} onChange={event => setDraft({ ...draft, date: event.target.value })} /></label>
      <label>美甲店<input value={draft.salon} maxLength={80} onChange={event => setDraft({ ...draft, salon: event.target.value })} /></label>
      <label>实付价格<input value={draft.price} maxLength={16} onChange={event => setDraft({ ...draft, price: event.target.value })} /></label>
      <label>耐看度<select value={draft.rating} onChange={event => setDraft({ ...draft, rating: Number(event.target.value) })}>
        <option value={0}>暂不打分</option>{[1, 2, 3, 4, 5].map(score => <option key={score} value={score}>{score} / 5</option>)}
      </select></label>
    </div>
    <label>这次做款的感想<textarea rows={2} maxLength={240} value={draft.note} onChange={event => setDraft({ ...draft, note: event.target.value })} /></label>
    <div className="journal-photo-tools">
      <label className="button journal-upload"><ImagePlus size={16} aria-hidden="true" />{draft.photo ? '更换本机纪念照' : '添加本机纪念照'}
        <input type="file" accept="image/jpeg,image/png,image/webp,image/avif,image/heic,image/heif" onChange={event => {
          const file = event.target.files?.[0];
          if (!file) return;
          if (validJournalPhoto(file)) {
            setDraft({ ...draft, photo: file });
            setStatus('');
          } else setStatus('请选择 5 MB 以内的常见图片格式。');
          event.target.value = '';
        }} /></label>
      {draft.photo && <button className="text-button" type="button" onClick={() => setDraft({ ...draft, photo: undefined })}>移除照片</button>}
    </div>
    {status && <p role="alert">{status}</p>}
    <footer className="journal-footer"><button className="button primary" type="submit" disabled={working}><Check size={17} aria-hidden="true" />
      {working ? '正在保存' : '保存手账记录'}</button></footer>
  </form>;
}

function JournalMigration({ onExport, onImport }: {
  onExport: () => Promise<{ code: string; file: Blob }>; onImport: (transfer: JournalTransfer) => Promise<void>;
}) {
  const [backup, setBackup] = useState<{ code: string; file: Blob }>();
  const [source, setSource] = useState('');
  const [pending, setPending] = useState<JournalTransfer>();
  const [working, setWorking] = useState(false);
  const [status, setStatus] = useState('');

  async function run(operation: () => Promise<void>) {
    if (working) return;
    setWorking(true);
    setStatus('');
    try { await operation(); }
    catch (error) { setStatus(error instanceof SyntaxError ? '无法识别这份迁移内容。' : error instanceof Error ? error.message : '操作失败，请重试。'); }
    finally { setWorking(false); }
  }

  async function preview(text: string) {
    setPending(undefined);
    setPending(await importJournal(text));
  }

  return <div className="journal-migrate">
    <section>
      <h3>备份</h3>
      <p>带走想做清单、审美评价、已做过记录与纪念照。备份仅保存在你选择的位置。</p>
      <button type="button" className="button" disabled={working} onClick={() => void run(async () => { setBackup(await onExport()); })}>生成手账迁移码</button>
      {backup && <div className="journal-backup-actions">
        <label>迁移码<input readOnly value={backup.code.length <= 100_000 ? backup.code : '此备份含较多照片，请下载文件迁移'}
          onFocus={event => event.currentTarget.select()} /></label>
        <div className="journal-photo-tools">
          {backup.code.length <= 100_000 && <button type="button" className="button" disabled={working} onClick={() => void run(async () => {
            await navigator.clipboard.writeText(backup.code);
            setStatus('迁移码已复制。');
          })}>复制迁移码</button>}
          <button type="button" className="button" onClick={() => downloadFile(backup.file, 'Yike-Nail-手账备份.json')}>下载备份文件</button>
        </div>
      </div>}
    </section>
    <section>
      <h3>恢复</h3>
      <label>粘贴迁移码<textarea rows={2} value={source} onChange={event => { setSource(event.target.value); setPending(undefined); }} /></label>
      <div className="journal-photo-tools">
        <button type="button" className="button" disabled={working || !source.trim()} onClick={() => void run(() => preview(source))}>预览备份</button>
        <label className="button journal-upload"><FileUp size={16} aria-hidden="true" />打开备份文件
          <input type="file" accept=".json,.txt,application/json,text/plain" disabled={working} onChange={event => {
            const file = event.target.files?.[0];
            if (file) void run(async () => {
              if (file.size > 80 * 1024 * 1024) throw new Error('备份文件过大');
              await preview(await file.text());
            });
            event.target.value = '';
          }} /></label>
      </div>
      {pending && <div className="journal-confirm">
        <p>这份备份含 {pending.wishes.length} 张想做、{Object.keys(pending.feedback.ratings).length} 条评价和 {pending.records.length} 条手账。恢复会替换本机的对应内容。</p>
        <div className="journal-photo-tools">
          <button type="button" className="button" disabled={working} onClick={() => setPending(undefined)}>取消</button>
          <button type="button" className="button primary" disabled={working} onClick={() => void run(() => onImport(pending))}>确认恢复</button>
        </div>
      </div>}
    </section>
    {status && <p role="status">{status}</p>}
  </div>;
}
