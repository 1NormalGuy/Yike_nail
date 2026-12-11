import { useEffect, useState } from 'react';
import { ExternalLink, UploadCloud, RotateCw } from 'lucide-react';
import { wordCount } from '../data';
import { api, message, type Job, type PublishResult, type PublishStatus } from './api';

const verbs = { added: '新增', modified: '修改', deleted: '删除' };

function size(bytes: number) {
  return `${(bytes / 1_000_000).toLocaleString('zh-CN', { maximumFractionDigits: 2 })} MB`;
}

export function PublishPanel() {
  const [state, setState] = useState<PublishStatus>();
  const [statusError, setStatusError] = useState('');
  const [actionError, setActionError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const job = state?.job;
  const result = job?.result;
  const error = actionError || statusError || job?.error;
  const busy = submitting || job?.state === 'queued' || job?.state === 'running';

  async function refresh() {
    try {
      setState(await api<PublishStatus>('publish'));
      setStatusError('');
    } catch (error) {
      setStatusError(message(error));
    }
  }

  useEffect(() => {
    let closed = false;
    let timer: number;
    async function poll() {
      if (!document.hidden) await refresh();
      if (!closed) timer = window.setTimeout(poll, 3000);
    }
    void poll();
    return () => { closed = true; window.clearTimeout(timer); };
  }, []);

  async function push() {
    setSubmitting(true);
    setActionError('');
    try {
      const started = await api<Job<PublishResult>>('publish/push', 'POST');
      setState(current => current ? { ...current, job: started } : current);
    } catch (error) {
      setActionError(message(error));
    } finally {
      setSubmitting(false);
    }
  }

  return <div className="publish-grid">
    <section className="studio-panel publish-overview" aria-label="发布概览">
      <div className="panel-heading"><h2>发布概览</h2><button type="button" className="text-button" disabled={busy}
        onClick={() => { setActionError(''); void refresh(); }}><RotateCw size={15} />检查更新</button></div>
      {state ? <>
        <dl className="publish-stats">
          <div><dt>收录</dt><dd><span className="mono">{wordCount(state.nails)}</span> 款</dd></div>
          <div><dt>图片</dt><dd><span className="mono">{wordCount(state.images)}</span> 张</dd></div>
          <div><dt>待推送</dt><dd><span className="mono">{wordCount(state.changes.length)}</span> 项</dd></div>
        </dl>
        <div className="capacity">
          <label htmlFor="media-size">正式图片空间 <span className="mono">{size(state.bytes)} / 1 GB</span></label>
          <progress id="media-size" max={1_000_000_000} value={Math.min(state.bytes, 1_000_000_000)} />
          {state.bytes > 600_000_000 && <p className="alert warning">图片已超过 600 MB，接近 Pages 站点容量上限。</p>}
        </div>
        {state.issue && <p className="alert warning">{state.issue}</p>}
        {state.synced && !job && <p className="alert success">本地正式库已推送到 GitHub。</p>}
        {result && <p className={`alert ${result.deployed ? 'success' : 'warning'}`} role="status">
          {result.deployed ? '本次发布已在 GitHub Pages 上线。' : '已推送到 GitHub，Pages 正在构建上线（约 1–2 分钟生效）。'}
        </p>}
        <div className="publish-actions"><button type="button" className="button primary" disabled={busy || !state.canPush}
          onClick={() => void push()}><UploadCloud size={17} />{busy ? '正在发布…' : state.synced ? '核查 Pages 上线状态' : '发布到 GitHub Pages'}</button></div>
        {state.url && <a className="text-button" href={state.url}
          target="_blank" rel="noreferrer">打开 GitHub Pages <ExternalLink size={15} /></a>}
      </> : <p className="muted" role="status">正在检查发布状态…</p>}
      {error && <p className="alert danger" role="alert">{error}</p>}
      {job && <div className="publish-log" role="log" aria-label="发布日志">
        <h3>发布日志{job.stage ? ` · ${job.stage}` : ''}</h3>
        {job.logs.map((line, index) => <p key={`${index}-${line}`}>{line}</p>)}
      </div>}
    </section>
    <section className="studio-panel publish-changes">
      <h2>待推送改动</h2>
      {state && state.changes.length > 0 ? <ul>
        {state.changes.map(change => <li key={change.id}>
          <span className={`change-kind ${change.kind}`}>{verbs[change.kind]}</span><span>{change.title}</span>
        </li>)}
      </ul> : <p className="muted">{state && (state.ahead || state.localChanges) ? '有待推送的仓库文件改动。' : '暂无待推送的美甲条目。'}</p>}
    </section>
  </div>;
}
