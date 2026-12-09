import type { Catalog, Library } from '../data';

export interface CrawlStatus {
  state: 'idle' | 'discovering' | 'collecting' | 'waiting' | 'resting' | 'stopping' | 'done' | 'stopped' | 'error';
  enabled: boolean;
  baseKeyword: string;
  keyword: string;
  stage: string;
  attempted: number;
  added: number;
  skipped: number;
  failed: number;
  pauseUntil: number | null;
  message: string;
  lastError: string;
}

export interface AuthStatus {
  state: 'public' | 'saved' | 'required';
  label: string;
}

export interface LoginStatus {
  state: 'idle' | 'waiting_scan' | 'success' | 'timeout' | 'closed' | 'error';
  message: string;
}

export interface Job<T> {
  id: string;
  state: 'queued' | 'running' | 'done' | 'error';
  stage: string;
  logs: string[];
  error?: string;
  code?: string;
  result?: T;
}

export interface PublishResult {
  url: string;
  commit: string;
  deployed: boolean;
}

export interface PublishStatus {
  nails: number;
  images: number;
  bytes: number;
  changes: { id: string; title: string; kind: 'added' | 'modified' | 'deleted' }[];
  issue: string;
  url: string | null;
  canPush: boolean;
  ahead: boolean;
  localChanges: boolean;
  synced: boolean;
  job: Job<PublishResult> | null;
}

export type NoteSyncState = 'synced' | 'pending';

export interface StudioData {
  library: Library;
  catalog: Catalog;
  syncStates: Record<string, NoteSyncState>;
  revision: string;
}

export class ApiError extends Error {
  code?: string;

  constructor(message: string, code?: string) {
    super(message);
    this.code = code;
  }
}

export async function api<T>(path: string, method = 'GET', body?: unknown): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`/api/${path}`, {
      method,
      headers: method === 'GET' || method === 'DELETE' ? undefined : { 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
      cache: 'no-store',
    });
  } catch {
    throw new ApiError('本地服务未运行。请在项目目录运行 ./start_studio.sh。', 'offline');
  }
  const payload = await response.json().catch(() => undefined);
  if (response.ok && payload !== undefined) return payload as T;
  const offline = response.status === 502 || response.status === 503 || response.status === 504 || !payload;
  if (offline) throw new ApiError('本地服务未运行。请在项目目录运行 ./start_studio.sh。', 'offline');
  throw new ApiError(typeof payload.detail === 'string' ? payload.detail : '表单有未填或超出长度的内容，请检查后重试。', payload.code);
}

export async function waitForJob<T>(path: string, start: Job<T>, update: (job: Job<T>) => void) {
  let job = start;
  while (job.state === 'queued' || job.state === 'running') {
    update(job);
    await new Promise(resolve => window.setTimeout(resolve, 550));
    job = await api<Job<T>>(`${path}/${job.id}`);
  }
  update(job);
  if (job.state === 'error') throw new ApiError(job.error || '操作失败，请重试。', job.code);
  if (!job.result) throw new ApiError('任务结束，但没有返回结果。');
  return job.result;
}

export function message(error: unknown) {
  return error instanceof Error ? error.message : '操作失败，请重试。';
}
