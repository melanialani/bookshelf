// Thin promise wrapper around IndexedDB.

const DB_VERSION = 3;

let dbName = 'web-reader';
let dbPromise = null;

// Tests switch to their own database so they never touch the real library.
export function useDatabase(name) {
  if (dbPromise) throw new Error('Database already opened');
  dbName = name;
}

export async function deleteDatabase() {
  if (dbPromise) (await dbPromise).close();
  dbPromise = null;
  await new Promise((resolve) => {
    const request = indexedDB.deleteDatabase(dbName);
    request.onsuccess = resolve;
    request.onerror = resolve;
    request.onblocked = resolve;
  });
}

function openDb() {
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      const request = indexedDB.open(dbName, DB_VERSION);
      request.onupgradeneeded = () => {
        const db = request.result;
        const ensure = (name, options) => {
          if (!db.objectStoreNames.contains(name)) return db.createObjectStore(name, options);
          return null;
        };
        ensure('books', { keyPath: 'id' });
        ensure('covers', { keyPath: 'id' });
        ensure('roots', { keyPath: 'id' });
        ensure('categories', { keyPath: 'id' });
        ensure('kv', { keyPath: 'key' });
        ensure('locations', { keyPath: 'id' });
        ensure('assets', { keyPath: 'id' }); // v2: uploaded fonts and background images
        const annotations = ensure('annotations', { keyPath: 'id' });
        annotations?.createIndex('bookId', 'bookId');
        ensure('vocabulary', { keyPath: 'id' }); // v3: saved dictionary words (id = word)
        ensure('readingDays', { keyPath: 'id' }); // v3: reading time per day and book (id = "date|bookId")
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  }
  return dbPromise;
}

const requestToPromise = (request) => new Promise((resolve, reject) => {
  request.onsuccess = () => resolve(request.result);
  request.onerror = () => reject(request.error);
});

const transactionDone = (tx) => new Promise((resolve, reject) => {
  tx.oncomplete = () => resolve();
  tx.onerror = () => reject(tx.error);
  tx.onabort = () => reject(tx.error);
});

export async function getAll(store) {
  const db = await openDb();
  return requestToPromise(db.transaction(store).objectStore(store).getAll());
}

export async function getAllKeys(store) {
  const db = await openDb();
  return requestToPromise(db.transaction(store).objectStore(store).getAllKeys());
}

export async function get(store, key) {
  const db = await openDb();
  return requestToPromise(db.transaction(store).objectStore(store).get(key));
}

export async function count(store) {
  const db = await openDb();
  return requestToPromise(db.transaction(store).objectStore(store).count());
}

export async function put(store, value) {
  return putMany(store, [value]);
}

export async function putMany(store, values) {
  if (!values.length) return;
  const db = await openDb();
  const tx = db.transaction(store, 'readwrite');
  const objectStore = tx.objectStore(store);
  values.forEach((value) => objectStore.put(value));
  await transactionDone(tx);
}

export async function remove(store, key) {
  return removeMany(store, [key]);
}

export async function removeMany(store, keys) {
  if (!keys.length) return;
  const db = await openDb();
  const tx = db.transaction(store, 'readwrite');
  const objectStore = tx.objectStore(store);
  keys.forEach((key) => objectStore.delete(key));
  await transactionDone(tx);
}

export async function removeByIndex(store, indexName, values) {
  if (!values.length) return;
  const db = await openDb();
  const tx = db.transaction(store, 'readwrite');
  const index = tx.objectStore(store).index(indexName);
  values.forEach((value) => {
    index.openKeyCursor(IDBKeyRange.only(value)).onsuccess = (event) => {
      const cursor = event.target.result;
      if (!cursor) return;
      tx.objectStore(store).delete(cursor.primaryKey);
      cursor.continue();
    };
  });
  await transactionDone(tx);
}

export async function clear(store) {
  const db = await openDb();
  const tx = db.transaction(store, 'readwrite');
  tx.objectStore(store).clear();
  await transactionDone(tx);
}

export async function getKv(key, fallback = null) {
  const row = await get('kv', key);
  return row ? row.value : fallback;
}

export async function setKv(key, value) {
  return put('kv', { key, value });
}

export async function getAllByIndex(store, indexName, value) {
  const db = await openDb();
  return requestToPromise(db.transaction(store).objectStore(store).index(indexName).getAll(IDBKeyRange.only(value)));
}
