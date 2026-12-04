import { CONFIG_HASH, VERSION } from './quality.mjs';

const key = (size) => `${VERSION}/${CONFIG_HASH}/${size}`;
let opening;
function open() {
  if (opening) return opening;
  opening = new Promise((resolve) => {
    try {
      const request = indexedDB.open('infinite-yajilin-cache', 2);
      request.onupgradeneeded = ({ oldVersion }) => {
        if (oldVersion < 1) request.result.createObjectStore('next');
        request.result.createObjectStore('player');
        request.result.createObjectStore('history', { keyPath: 'id' });
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = request.onblocked = () => resolve(null);
    } catch { resolve(null); }
  });
  return opening;
}

export async function cachedPuzzle(size) {
  const db = await open();
  if (!db) return null;
  return new Promise((resolve) => {
    const request = db.transaction('next').objectStore('next').get(key(size));
    request.onsuccess = () => resolve(request.result ?? null);
    request.onerror = () => resolve(null);
  }).catch(() => null);
}

export async function cachePuzzle(size, puzzle) {
  const db = await open();
  if (!db) return;
  await new Promise((resolve) => {
    const transaction = db.transaction('next', 'readwrite');
    const store = transaction.objectStore('next');
    if (puzzle) store.put(puzzle, key(size));
    else store.delete(key(size));
    transaction.oncomplete = transaction.onabort = transaction.onerror = resolve;
  }).catch(() => {});
}

export async function savedPlayer() {
  const db = await open();
  if (!db) return null;
  return new Promise((resolve) => {
    const transaction = db.transaction(['player', 'history']);
    const meta = transaction.objectStore('player').get('game');
    const history = transaction.objectStore('history').getAll();
    transaction.oncomplete = () => resolve(meta.result ?
      { ...meta.result, library: Object.fromEntries(history.result.map(({ id, entry }) => [id, entry])) } : null);
    transaction.onabort = transaction.onerror = () => resolve(null);
  }).catch(() => null);
}

export async function persistPlayer({ settings, lastKey, record, inHistory, remove, clear, importHistory, savedAt }) {
  const db = await open();
  if (!db) return false;
  return new Promise((resolve) => {
    const transaction = db.transaction(['player', 'history'], 'readwrite');
    const history = transaction.objectStore('history');
    if (clear) history.clear();
    else if (remove) history.delete(remove);
    if (importHistory) {
      for (const [id, entry] of Object.entries(importHistory)) history.put({ id, entry });
    }
    if (inHistory) history.put({ id: lastKey, entry: record });
    transaction.objectStore('player').put({ settings, lastKey, current: inHistory ? undefined : record, savedAt }, 'game');
    transaction.oncomplete = () => resolve(true);
    transaction.onabort = transaction.onerror = () => resolve(false);
  }).catch(() => false);
}
