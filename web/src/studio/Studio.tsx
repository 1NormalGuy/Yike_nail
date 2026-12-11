import { useEffect, useRef, useState, type ClipboardEvent, type FormEvent, type MouseEvent } from 'react';
import {
  ArrowUpRight, Camera, Check, CircleAlert, Clipboard, CloudUpload, ExternalLink, Images, Link2, LoaderCircle,
  LockKeyhole, QrCode, RotateCw,
} from 'lucide-react';
import { updateUrl, type Nail } from '../data';
import type { VisionIndex } from '../recommend';
import { Brand, CloseButton, Dialog } from '../ui';
import { ApiError, api, message, waitForJob, type AuthStatus, type Job, type LoginStatus, type StudioData } from './api';
import { Editor } from './Editor';
import { CrawlPanel } from './CrawlPanel';
import { LibraryPanel } from './LibraryPanel';
import { PublishPanel } from './PublishPanel';
import { copiedNoteLinks, searchPageUrl } from './searchImport';
import './studio.css';

const pages = {
  collect: { name: '采集', icon: Clipboard },
  library: { name: '灵感库', icon: Images },
  publish: { name: '发布', icon: CloudUpload },
};
type Page = keyof typeof pages;
const MAX_LINK_INPUT = 50000;

interface Task {
  id: string;
  url: string;
  state: 'queued' | 'running' | 'done' | 'error';
  stage?: string;
  error?: string;
  title?: string;
}

function currentPage(): Page {
  const page = new URLSearchParams(location.search).get('studio');
  return page === 'library' || page === 'publish' ? page : 'collect';
}

function sourceName(url: string) {
  const parsed = new URL(url);
  return parsed.host + parsed.pathname;
}

export default function Studio() {
  const [page, setPage] = useState(currentPage);
  const [data, setData] = useState<StudioData>();
  const [vision, setVision] = useState<VisionIndex>();
  const [auth, setAuth] = useState<AuthStatus>();
  const [problem, setProblem] = useState('');
  const [inputError, setInputError] = useState('');
  const [raw, setRaw] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [edit, setEdit] = useState<Nail>();
  const [notice, setNotice] = useState('');
  const [cookieOpen, setCookieOpen] = useState(false);
  const [cookie, setCookie] = useState('');
  const [cookieBusy, setCookieBusy] = useState(false);
  const [cookieError, setCookieError] = useState('');
  const [login, setLogin] = useState<LoginStatus>();
  const pending = useRef(new Set<string>());
  const queue = useRef(Promise.resolve());
  const queueBlock = useRef('');
  const libraryRevision = useRef<string>(undefined);
  const visionRevision = useRef<string>(undefined);
  const refreshSequence = useRef(0);
  const refreshing = useRef(false);
  const searchPage = searchPageUrl(raw);

  async function refresh(authOnly = false) {
    const sequence = authOnly ? undefined : ++refreshSequence.current;
    if (!authOnly) refreshing.current = true;
    try {
      if (authOnly) setAuth(await api<AuthStatus>('xhs/auth-status'));
      else {
        const [result, status] = await Promise.all([
          api<StudioData>('nails'), api<AuthStatus>('xhs/auth-status'),
        ]);
        if (sequence !== refreshSequence.current) return;
        libraryRevision.current = result.revision;
        setData(result);
        setAuth(status);
        setProblem('');
      }
    } catch (error) {
      if (authOnly || sequence === refreshSequence.current) setProblem(message(error));
    } finally {
      if (sequence === refreshSequence.current) refreshing.current = false;
    }
  }

  useEffect(() => {
    void refresh();
    const sync = () => setPage(currentPage());
    window.addEventListener('popstate', sync);
    return () => window.removeEventListener('popstate', sync);
  }, []);

  useEffect(() => {
    if (page !== 'library') return;
    let active = true;
    let timer: number;
    async function poll() {
      try {
        if (document.hidden) return;
        const next = await api<{ revision: string; visionRevision: string }>('nails/revision');
        if (!active) return;
        if (!refreshing.current && libraryRevision.current !== next.revision) void refresh();
        if (visionRevision.current !== next.visionRevision) {
          const updated = next.visionRevision ? await api<VisionIndex | null>('nails/vision') : null;
          if (!active) return;
          visionRevision.current = next.visionRevision;
          setVision(updated?.version === 1 && updated.vocab && updated.items ? updated : undefined);
        }
      } catch {
        // Retain the last successful data and try again at the next interval.
      } finally {
        if (active) timer = window.setTimeout(poll, 5000);
      }
    }
    void poll();
    return () => { active = false; window.clearTimeout(timer); };
  }, [page]);

  useEffect(() => {
    if (login?.state !== 'waiting_scan') return;
    const timer = window.setInterval(() => {
      api<LoginStatus>('xhs/login/status').then(result => {
        setLogin(result);
        if (result.state === 'success') { setNotice(result.message); void refresh(true); }
      }).catch(error => setLogin({ state: 'error', message: message(error) }));
    }, 1300);
    return () => window.clearInterval(timer);
  }, [login?.state]);

  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(''), 3000);
    return () => window.clearTimeout(timer);
  }, [notice]);

  function changePage(event: MouseEvent<HTMLAnchorElement>, next: Page) {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return;
    event.preventDefault();
    updateUrl(params => params.set('studio', next));
    setPage(next);
  }

  function patchTask(id: string, changes: Partial<Task>) {
    setTasks(items => items.map(item => item.id === id ? { ...item, ...changes } : item));
  }

  async function run(task: Task) {
    try {
      if (queueBlock.current) {
        patchTask(task.id, { state: 'error', error: `未解析。${queueBlock.current}` });
        return;
      }
      const job = await api<Job<Nail>>('xhs/extract', 'POST', { raw_input: task.url });
      const result = await waitForJob('xhs/jobs', job, progress => {
        if (progress.state === 'queued' || progress.state === 'running') {
          patchTask(task.id, { state: progress.state, stage: progress.stage });
        }
      });
      patchTask(task.id, { state: 'done', title: result.title });
      void refresh();
    } catch (error) {
      const reason = message(error);
      patchTask(task.id, { state: 'error', error: reason });
      if (error instanceof ApiError) {
        if (error.code === 'login') void refresh(true);
        if (error.code === 'verification' || error.code === 'rate_limit') queueBlock.current = reason;
      }
    } finally {
      pending.current.delete(task.url);
    }
  }

  function schedule(task: Task) {
    if (pending.current.has(task.url)) return;
    if (!pending.current.size) queueBlock.current = '';
    pending.current.add(task.url);
    patchTask(task.id, { state: 'queued', error: undefined });
    queue.current = queue.current.then(() => run(task));
  }

  async function collect(event: FormEvent) {
    event.preventDefault();
    if (searchPage) return;
    setInputError('');
    setSubmitting(true);
    try {
      const { links } = await api<{ links: string[] }>('xhs/links', 'POST', { raw_input: raw });
      if (!links.length) { setInputError('未找到小红书链接。请粘贴完整分享文字或笔记链接。'); return; }
      const queued: Task[] = links.filter(url => !pending.current.has(url)).map(url => ({
        url, id: crypto.randomUUID(), state: 'queued',
      }));
      if (!queued.length) { setInputError('这些链接已在采集队列中。'); return; }
      setTasks(current => [...current, ...queued]);
      for (const task of queued) schedule(task);
    } catch (error) {
      setInputError(message(error));
    } finally {
      setSubmitting(false);
    }
  }

  function pasteSearchResults(event: ClipboardEvent<HTMLTextAreaElement>) {
    const html = event.clipboardData.getData('text/html');
    if (!html) return;
    const links = copiedNoteLinks(html, searchPage);
    if (!links.length) return;
    event.preventDefault();
    const { selectionStart, selectionEnd } = event.currentTarget;
    const batch = links.join('\n');
    const next = searchPage ? batch : [raw.slice(0, selectionStart).trimEnd(), batch,
      raw.slice(selectionEnd).trimStart()].filter(Boolean).join('\n');
    if (next.length > MAX_LINK_INPUT) {
      setInputError('复制的笔记链接太多，请分批粘贴。');
      return;
    }
    setRaw(next);
    setInputError('');
    setNotice(`已识别 ${links.length} 条笔记链接`);
  }

  async function scan() {
    try {
      setLogin(await api<LoginStatus>('xhs/login/start', 'POST'));
    } catch (error) {
      setLogin({ state: 'error', message: message(error) });
    }
  }

  async function saveCookie() {
    setCookieBusy(true);
    setCookieError('');
    try {
      setAuth(await api<AuthStatus>('xhs/cookie', 'POST', { cookie }));
      setCookieOpen(false);
      setCookie('');
      setNotice('已保存登录状态');
    } catch (error) {
      setCookieError(message(error));
    } finally {
      setCookieBusy(false);
    }
  }

  return <div className="studio-shell">
    <aside className="studio-nav">
      <Brand studio href="?studio=collect" />
      <nav aria-label="管理台">
        {(Object.entries(pages) as [Page, typeof pages[Page]][]).map(([key, value]) => <a
          key={key} href={`?studio=${key}`} onClick={event => changePage(event, key)}
          aria-current={page === key ? 'page' : undefined}>
          <value.icon size={19} />{value.name}
        </a>)}
      </nav>
      <a className="studio-preview-link" href="./"><ArrowUpRight size={17} />预览展示端</a>
    </aside>
    <main className="studio-main">
      <header className="studio-header">
        <h1>{pages[page].name}</h1>
        <div className="studio-auth">
          {auth && <span className={`connection ${auth.state}`}><span />{auth.label}</span>}
          {page === 'collect' && auth && <>
            <button type="button" className="button" disabled={login?.state === 'waiting_scan'} onClick={() => void scan()}>
              <QrCode size={16} /> {auth.state === 'saved' ? '重新登录' : '扫码登录'}
            </button>
            <button type="button" className="text-button" onClick={() => { setCookieOpen(true); setCookieError(''); }}>
              粘贴 Cookie
            </button>
          </>}
        </div>
      </header>

      {problem && <div className="alert danger offline" role="alert">
        <CircleAlert size={17} /><p>{problem}</p>
        <button type="button" className="text-button" onClick={() => void refresh()}>重试</button>
      </div>}
      <div key={page} className="studio-stage">
        {page === 'collect' && <>
          {login?.message && login.state !== 'success' &&
            <p className={`alert ${login.state === 'waiting_scan' ? 'info' : 'warning'}`} role="status">{login.message}</p>}
          <div className="collection-main">
              <section className="studio-panel collect-panel">
                <form onSubmit={event => void collect(event)}>
                  <label className="field" htmlFor="raw-links">
                    <span className="field-title"><Link2 size={19} />粘贴链接或搜索结果</span>
                    <textarea id="raw-links" maxLength={MAX_LINK_INPUT} rows={7} value={raw}
                      placeholder="粘贴小红书分享口令、笔记链接或搜索页网址"
                      onPaste={pasteSearchResults}
                      onChange={event => { setRaw(event.target.value); setInputError(''); }} />
                  </label>
                  <div className="collection-submit">
                    <p className="muted">{searchPage ? '搜索结果加载后，选中并复制结果，再粘贴到这里。' : '可一并粘贴多条链接，或从浏览器复制已加载的搜索结果。'}</p>
                    {searchPage
                      ? <a className="button primary" href={searchPage.href} target="_blank" rel="noreferrer"><ExternalLink size={16} />打开搜索页</a>
                      : <button className="button primary" type="submit" disabled={submitting || !raw.trim() || !data}>
                        {submitting ? <LoaderCircle className="spinner" size={16} /> : <Camera size={17} />}
                        {submitting ? '识别链接中…' : '开始解析'}
                      </button>}
                  </div>
                  {inputError && <p className="alert danger" role="alert">{inputError}</p>}
                </form>
              </section>
              <CrawlPanel onChange={() => void refresh()} />
              {tasks.length > 0 && <section className="studio-panel queue-panel" aria-label="采集进度">
                <div className="panel-heading"><h2>采集进度</h2><span className="mono muted">{tasks.length} 条</span></div>
                <ol>
                  {tasks.map(task => <li key={task.id}>
                      <span className={`task-icon ${task.state}`}>{task.state === 'running' ? <LoaderCircle className="spinner" size={16} />
                        : task.state === 'error' ? <CircleAlert size={16} /> : task.state === 'done' ? <Check size={16} /> : <Link2 size={16} />}</span>
                      <div className="task-summary">
                        <strong>{task.title || sourceName(task.url)}</strong>
                        <p role="status">{task.state === 'queued' ? '等待解析'
                          : task.state === 'error' ? task.error : task.state === 'done' ? '已入库' : task.stage || '识别链接'}</p>
                      </div>
                      {task.state === 'error' && <button className="text-button" type="button" onClick={() => schedule(task)}><RotateCw size={15} />重试</button>}
                    </li>)}
                </ol>
              </section>}
          </div>
        </>}

        {page === 'library' && data && <LibraryPanel nails={data.library.items} catalog={data.catalog} syncStates={data.syncStates} vision={vision}
          onEdit={setEdit} onChange={() => void refresh()} />}
        {page === 'publish' && <PublishPanel />}
      </div>
      {edit && data && <Editor key={edit.id} nail={edit} catalog={data.catalog} vision={vision}
        onClose={() => setEdit(undefined)}
        onSave={() => {
          setEdit(undefined);
          setNotice('已保存修改');
          void refresh();
        }} />}
      {cookieOpen && <Dialog title="粘贴 Cookie" className="small-dialog studio-dialog"
        onClose={() => { setCookieOpen(false); setCookie(''); }}>
        <CloseButton onClose={() => { setCookieOpen(false); setCookie(''); }} />
        <h2><LockKeyhole size={19} />粘贴 Cookie</h2>
        <p className="muted">在浏览器登录小红书后，从开发者工具的网络请求中复制 Cookie 请求头。登录信息保存在本机。</p>
        <label className="field">Cookie<textarea rows={4} value={cookie} maxLength={16000} autoComplete="off" spellCheck={false}
          onChange={event => setCookie(event.target.value)} /></label>
        {cookieError && <p className="alert danger" role="alert">{cookieError}</p>}
        <div className="dialog-actions">
          <a className="text-button" href="https://www.xiaohongshu.com/" target="_blank" rel="noreferrer">打开小红书 <ExternalLink size={14} /></a>
          <button type="button" className="button primary" disabled={cookieBusy || !cookie.trim()} onClick={() => void saveCookie()}>保存登录状态</button>
        </div>
      </Dialog>}
      <div className="toast-region" role="status">{notice && <div className="toast">{notice}</div>}</div>
    </main>
  </div>;
}
