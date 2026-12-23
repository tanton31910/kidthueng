// Unfinished relay kept on this phone (IndexedDB), so a reload, a closed tab or iOS dropping the page
// does not lose the photos (plan Task 8: local resume). Nothing here leaves the phone.
//
// saveDraft({frameId, personIndex, cells, labels, looks}) -> Promise<{filled}>   cells: one entry per
//   layout slot (ImageBitmap, canvas or null); stored as JPEG blobs. Saves run one after another, so the
//   last call wins.
// loadDraft() -> Promise<{frameId, personIndex, cells: Array<ImageBitmap|null>, labels, looks, savedAt}|null>
//   null when there is none, it is older than MAX_AGE_DAYS, or storage is not available.
// hasDraft() -> Promise<boolean>    clearDraft() -> Promise<void>
// Without IndexedDB (some private modes) every call quietly does nothing.

const DB_NAME = 'kidthueng';
const STORE = 'drafts';
const KEY = 'relay';
const MAX_AGE_DAYS = 7; // photos of an unfinished relay stay on the phone this long, then they are deleted
const JPEG_QUALITY = 0.92;

let dbPromise = null;

function openDb() {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  dbPromise ??= new Promise((resolve) => {
    let req;
    try {
      req = indexedDB.open(DB_NAME, 1);
    } catch {
      resolve(null);
      return;
    }
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => resolve(null);
    req.onblocked = () => resolve(null);
  });
  return dbPromise;
}

async function run(mode, fn) {
  const db = await openDb();
  if (!db) return undefined;
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, mode);
    const req = fn(tx.objectStore(STORE));
    tx.oncomplete = () => resolve(req ? req.result : undefined);
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}

function toJpeg(src) {
  const w = src.width || src.videoWidth;
  const h = src.height || src.videoHeight;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  c.getContext('2d').drawImage(src, 0, 0);
  return new Promise((resolve) => {
    c.toBlob((blob) => {
      c.width = 0;
      c.height = 0;
      resolve(blob);
    }, 'image/jpeg', JPEG_QUALITY);
  });
}

let queue = Promise.resolve();

const isExpired = (record) => !(Date.now() - record.savedAt <= MAX_AGE_DAYS * 86400000);

/** Deletes the stored relay when it is past MAX_AGE_DAYS; checked and deleted in one transaction, so a newer save is safe. */
function dropExpired() {
  queue = queue
    .then(() =>
      run('readwrite', (store) => {
        const req = store.get(KEY);
        req.onsuccess = () => {
          if (req.result && isExpired(req.result)) store.delete(KEY);
        };
      }),
    )
    .catch(() => {});
}

/** Stores the relay as it is now. Resolves with {filled} (photos stored). */
export function saveDraft({ frameId, personIndex, cells = [], labels = [], looks = [] }) {
  const job = queue.then(async () => {
    const blobs = await Promise.all(cells.map((c) => (c ? toJpeg(c) : null)));
    const record = { v: 1, frameId, personIndex, cells: blobs, labels: [...labels], looks: [...looks], savedAt: Date.now() };
    await run('readwrite', (store) => store.put(record, KEY));
    return { filled: blobs.filter(Boolean).length };
  });
  queue = job.catch(() => {});
  return job;
}

/** The stored relay with its photos decoded, or null. */
export async function loadDraft() {
  try {
    await queue;
    const record = await run('readonly', (store) => store.get(KEY));
    if (!record || record.v !== 1 || typeof record.frameId !== 'string') return null;
    if (isExpired(record)) {
      dropExpired();
      return null;
    }
    const cells = await Promise.all((record.cells || []).map((b) => (b ? createImageBitmap(b) : null)));
    if (!cells.some(Boolean)) return null;
    return { ...record, cells };
  } catch {
    return null;
  }
}

export async function hasDraft() {
  try {
    await queue;
    const record = await run('readonly', (store) => store.get(KEY));
    if (record && isExpired(record)) dropExpired();
    return Boolean(record && record.v === 1 && !isExpired(record) && (record.cells || []).some(Boolean));
  } catch {
    return false;
  }
}

export function clearDraft() {
  const job = queue.then(() => run('readwrite', (store) => store.delete(KEY)).catch(() => {}));
  queue = job.catch(() => {});
  return job;
}
