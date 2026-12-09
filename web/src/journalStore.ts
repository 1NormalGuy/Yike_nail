import type { SwipeFeedback } from './swipe';

export interface JournalRecord {
  id: string;
  key: string;
  title: string;
  date: string;
  salon: string;
  price: string;
  rating: number;
  note: string;
  photo?: Blob;
}

interface EncodedRecord extends Omit<JournalRecord, 'photo'> {
  photo?: { type: string; data: string };
}

interface TransferData {
  wishes: string[];
  legacyWishes: string[];
  priority: string | null;
  feedback: SwipeFeedback;
  records: JournalRecord[];
}

const STORE = 'records';
export const JOURNAL_CHANGE = 'yike-journal-change-v1';
export const MAX_JOURNAL_PHOTO = 5 * 1024 * 1024;
const MAX_BACKUP = 80 * 1024 * 1024;
const PHOTO_TYPE = /^image\/(?:jpeg|png|webp|avif|heic|heif)$/;

export function journalToday() {
  const date = new Date();
  return new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 10);
}

export function newJournalRecord(key: string, title: string): JournalRecord {
  return { id: crypto.randomUUID(), key, title, date: journalToday(), salon: '', price: '', rating: 0, note: '' };
}

function requestResult<T>(request: IDBRequest<T>) {
  return new Promise<T>((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function openJournal() {
  const request = indexedDB.open('yike-journal-v1', 1);
  request.onupgradeneeded = () => request.result.createObjectStore(STORE, { keyPath: 'id' });
  return requestResult(request);
}

export async function readJournal() {
  const database = await openJournal();
  try {
    const records: JournalRecord[] = await requestResult(database.transaction(STORE).objectStore(STORE).getAll());
    return records.sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id));
  } finally {
    database.close();
  }
}

async function writeJournal(change: (store: IDBObjectStore) => void) {
  const database = await openJournal();
  try {
    const transaction = database.transaction(STORE, 'readwrite');
    const completed = new Promise<void>((resolve, reject) => {
      transaction.oncomplete = () => resolve();
      transaction.onabort = () => reject(transaction.error);
      transaction.onerror = () => reject(transaction.error);
    });
    change(transaction.objectStore(STORE));
    await completed;
  } finally {
    database.close();
  }
}

export const saveJournalRecord = (record: JournalRecord) => writeJournal(store => store.put(record));
export const replaceJournal = (records: JournalRecord[]) => writeJournal(store => {
  store.clear();
  for (const record of records) store.put(record);
});

export function validJournalPhoto(photo: Blob) {
  return photo.size > 0 && photo.size <= MAX_JOURNAL_PHOTO && PHOTO_TYPE.test(photo.type);
}

function toBase64(bytes: Uint8Array) {
  let text = '';
  for (let offset = 0; offset < bytes.length; offset += 24_576) {
    text += String.fromCharCode(...bytes.subarray(offset, offset + 24_576));
  }
  return btoa(text);
}

function fromBase64(text: string) {
  const binary = atob(text);
  return Uint8Array.from(binary, character => character.charCodeAt(0));
}

export async function exportJournal({ records, ...state }: TransferData) {
  const encoded = await Promise.all(records.map(async ({ photo, ...record }): Promise<EncodedRecord> => ({
    ...record, photo: photo && { type: photo.type, data: toBase64(new Uint8Array(await photo.arrayBuffer())) },
  })));
  const json = JSON.stringify({ version: 1, ...state, records: encoded });
  const file = new Blob([json], { type: 'application/json' });
  if (file.size > MAX_BACKUP) throw new Error('记录较多，超出单个备份文件的容量');
  if (typeof CompressionStream !== 'function') return { code: json, file };
  const stream = file.stream().pipeThrough(new CompressionStream('gzip'));
  const zip = toBase64(new Uint8Array(await new Response(stream).arrayBuffer()));
  return { code: `YN1.${zip.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')}`, file };
}

async function decompress(stream: ReadableStream<Uint8Array<ArrayBuffer>>) {
  const reader = stream.getReader();
  const chunks: Uint8Array<ArrayBuffer>[] = [];
  let size = 0;
  try {
    while (true) {
      const result = await reader.read();
      if (result.done) return new Blob(chunks).text();
      size += result.value.byteLength;
      if (size > MAX_BACKUP) throw new Error('备份文件过大');
      chunks.push(result.value);
    }
  } finally {
    await reader.cancel().catch(() => {});
    reader.releaseLock();
  }
}

function object(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === 'object' && !Array.isArray(value));
}

function string(value: unknown, max = 300) {
  if (typeof value !== 'string' || value.length > max) throw new Error('迁移码内容有误');
  return value;
}

function photoKey(value: unknown) {
  const key = string(value, 1024);
  const parts: unknown = JSON.parse(key);
  if (!Array.isArray(parts) || parts.length !== 2 || parts.some(part => typeof part !== 'string' || !part)) {
    throw new Error('款式索引有误');
  }
  return JSON.stringify(parts);
}

function validateFeedback(value: unknown): SwipeFeedback {
  if (!object(value) || value.version !== 1 || !object(value.prior) || !object(value.ratings)) {
    throw new Error('审美档案格式有误');
  }
  const { effectiveSteps, seededFromWishes, posteriors, recentNegatives } = value.prior;
  if (typeof effectiveSteps !== 'number' || !Number.isSafeInteger(effectiveSteps) || effectiveSteps < 0
    || typeof seededFromWishes !== 'boolean' || !object(posteriors) || !Array.isArray(recentNegatives)) {
    throw new Error('审美档案格式有误');
  }
  const prior = {
    effectiveSteps, seededFromWishes,
    posteriors: Object.fromEntries(Object.entries(posteriors).map(([key, item]) => {
      if (!object(item) || typeof item.mu !== 'number' || !Number.isFinite(item.mu)
        || typeof item.tau !== 'number' || !Number.isFinite(item.tau) || item.tau <= 0) throw new Error('审美档案格式有误');
      return [key, { mu: item.mu, tau: item.tau }];
    })),
    recentNegatives: recentNegatives.map(item => {
      if (!object(item) || typeof item.actionTime !== 'number' || !Number.isFinite(item.actionTime)) throw new Error('审美档案格式有误');
      return { clusterKey: string(item.clusterKey), actionTime: item.actionTime };
    }),
  };
  const ratings = Object.fromEntries(Object.entries(value.ratings).map(([key, item]) => {
    if (!object(item) || (item.action !== 'like' && item.action !== 'dislike') || typeof item.addedWish !== 'boolean'
      || typeof item.timestamp !== 'number' || !Number.isFinite(item.timestamp)
      || typeof item.dwellMs !== 'number' || !Number.isFinite(item.dwellMs) || item.dwellMs < 0) throw new Error('评价资料格式有误');
    return [photoKey(key), { action: item.action, addedWish: item.addedWish, timestamp: item.timestamp, dwellMs: item.dwellMs }] as const;
  }));
  return { version: 1, prior, ratings };
}

function decodeRecord(input: unknown): JournalRecord {
  if (!object(input)) throw new Error('手账记录格式有误');
  const date = string(input.date, 10);
  const rating = input.rating;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || typeof rating !== 'number' || !Number.isInteger(rating) || rating < 0 || rating > 5) {
    throw new Error('手账日期或耐看度有误');
  }
  let photo: Blob | undefined;
  if (input.photo !== undefined) {
    if (!object(input.photo)) throw new Error('纪念照片格式有误');
    const type = string(input.photo.type, 32);
    const bytes = fromBase64(string(input.photo.data, Math.ceil(MAX_JOURNAL_PHOTO / 3) * 4));
    photo = new Blob([bytes], { type });
    if (!validJournalPhoto(photo)) throw new Error('纪念照片格式有误');
  }
  const id = string(input.id, 128);
  if (!id) throw new Error('手账记录格式有误');
  return { id, key: photoKey(input.key), title: string(input.title, 1024), date, rating, photo,
    salon: string(input.salon, 80), price: string(input.price, 16), note: string(input.note, 240) };
}

export async function importJournal(text: string): Promise<TransferData> {
  const code = text.trim();
  if (!code || code.length > MAX_BACKUP * 1.4) throw new Error('请输入可用的迁移码或备份文件');
  let json = code;
  if (code.startsWith('YN1.')) {
    if (typeof DecompressionStream !== 'function') throw new Error('此浏览器可通过备份文件导入手账');
    const zip = fromBase64(code.slice(4).replace(/-/g, '+').replace(/_/g, '/'));
    json = await decompress(new Blob([zip]).stream().pipeThrough(new DecompressionStream('gzip')));
  }
  const parsed: unknown = JSON.parse(json);
  if (!object(parsed) || parsed.version !== 1 || !Array.isArray(parsed.wishes)
    || !Array.isArray(parsed.legacyWishes) || !Array.isArray(parsed.records)) throw new Error('备份版本或格式有误');
  const records = parsed.records.map(decodeRecord);
  if (new Set(records.map(record => record.id)).size !== records.length) throw new Error('备份包含重复记录');
  return { records, wishes: [...new Set(parsed.wishes.map(photoKey))],
    legacyWishes: [...new Set(parsed.legacyWishes.map(item => string(item)))],
    priority: parsed.priority === null ? null : photoKey(parsed.priority), feedback: validateFeedback(parsed.feedback) };
}

export type JournalTransfer = Awaited<ReturnType<typeof importJournal>>;
