import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Play, Square } from 'lucide-react';
import { api, message, type CrawlStatus } from './api';

const activeStates = new Set<CrawlStatus['state']>(['discovering', 'collecting', 'waiting', 'resting', 'stopping']);

export function CrawlPanel({ onChange }: { onChange: () => void }) {
  const [keyword, setKeyword] = useState('');
  const [status, setStatus] = useState<CrawlStatus>();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const callback = useRef(onChange);
  const previous = useRef<CrawlStatus>(undefined);
  callback.current = onChange;
  const active = status && activeStates.has(status.state);
  const timeLeft = status?.pauseUntil ? Math.max(0, Math.ceil(status.pauseUntil - Date.now() / 1000)) : 0;

  function apply(next: CrawlStatus) {
    const last = previous.current;
    if (!last || last.added !== next.added || (next.state === 'error' && last.state !== 'error')) callback.current();
    if (last?.baseKeyword !== next.baseKeyword) setKeyword(next.baseKeyword);
    previous.current = next;
    setStatus(next);
  }

  useEffect(() => {
    let closed = false;
    let timer: number;
    async function poll() {
      try {
        const next = await api<CrawlStatus>('xhs/crawl');
        if (!closed) {
          setError('');
          apply(next);
        }
      } catch (error) {
        if (!closed) setError(message(error));
      } finally {
        if (!closed) timer = window.setTimeout(poll, 950);
      }
    }
    void poll();
    return () => { closed = true; window.clearTimeout(timer); };
  }, []);

  async function start(event: FormEvent) {
    event.preventDefault();
    setError('');
    setBusy(true);
    try {
      apply(await api<CrawlStatus>('xhs/crawl/start', 'POST', { keyword }));
    } catch (error) {
      setError(message(error));
    } finally {
      setBusy(false);
    }
  }

  async function stop() {
    setError('');
    setBusy(true);
    try {
      apply(await api<CrawlStatus>('xhs/crawl/stop', 'POST'));
    } catch (error) {
      setError(message(error));
    } finally {
      setBusy(false);
    }
  }

  return <section className="studio-panel crawl-panel" aria-label="关键词自动采集">
    <div className="panel-heading"><h2>自动采集</h2>
      {active && <span className="connection saved"><span />运行中</span>}
    </div>
    <form onSubmit={event => void start(event)} className="crawl-form">
      <label className="field">{active ? '正在搜索' : '采集关键词'}<input value={active ? status.keyword : keyword} maxLength={60}
        disabled={Boolean(active)} onChange={event => setKeyword(event.target.value)} /></label>
      {(active || status?.enabled) && <button type="button" className="button" disabled={busy || status?.state === 'stopping'} onClick={() => void stop()}>
        <Square size={15} />{status?.state === 'stopping' ? '正在停止…' : active ? '停止采集' : '关闭自动采集'}
      </button>}
      {!active && <button type="submit" className="button primary" disabled={busy || !status || !keyword.trim()}>
        <Play size={16} />{status?.enabled ? '重新开始采集' : '开始自动采集'}
      </button>}
    </form>
    <p className="muted crawl-hint">「美甲 本甲」会轮询简约、轻透、秋冬和猫眼。每篇间隔 1–3 秒，每 10 篇休息 1 分钟。正文和整组图片校验通过后自动入库。</p>
    {status && status.state !== 'idle' && <div className="crawl-progress">
      <div className="crawl-state">
        <p role="status">{status.stage || status.message}</p>
        {status.pauseUntil && <span className="mono" aria-label={`剩余 ${timeLeft} 秒`}>{timeLeft} 秒</span>}
      </div>
      <div className="crawl-stats">
        <span>已处理 <strong>{status.attempted}</strong></span>
        <span>已入库 <strong>{status.added}</strong></span>
        <span>跳过 <strong>{status.skipped}</strong></span>
        <span>失败 <strong>{status.failed}</strong></span>
      </div>
      {status.lastError && status.lastError !== status.message && <p className="muted">{status.lastError}</p>}
    </div>}
    {error && <p className="alert danger" role="alert">{error}</p>}
  </section>;
}
