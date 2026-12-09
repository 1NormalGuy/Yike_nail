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

const STORE = 'records';
export const JOURNAL_CHANGE = 'yike-journal-change-v1';
export const MAX_JOURNAL_PHOTO = 5 * 1024 * 1024;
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
export const editJournalRecord = (record: JournalRecord) => writeJournal(store => {
  const existing = store.getKey(record.id);
  existing.onsuccess = () => {
    if (existing.result === undefined) store.transaction.abort();
    else store.put(record);
  };
});
export const deleteJournalRecord = (id: string) => writeJournal(store => store.delete(id));
export const replaceJournal = (records: JournalRecord[]) => writeJournal(store => {
  store.clear();
  for (const record of records) store.put(record);
});

export function validJournalPhoto(photo: Blob) {
  return photo.size > 0 && photo.size <= MAX_JOURNAL_PHOTO && PHOTO_TYPE.test(photo.type);
}
