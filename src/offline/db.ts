// Petite surcouche IndexedDB pour la copie hors ligne.
// Stores : docs (Doc complet avec texte OCR), files (miniatures / PDF),
// lookups (tags, correspondants…), meta (état de synchro).
//
// iOS coupe la connexion IndexedDB quand l'app passe en arrière-plan
// (« Connection to Indexed Database server lost »). Chaque opération
// rouvre donc la base et réessaie une fois en cas d'échec.

const DB_NAME = "documents-offline";
const VERSION = 1;

let dbPromise: Promise<IDBDatabase> | null = null;

function open(): Promise<IDBDatabase> {
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        for (const store of ["docs", "files", "lookups", "meta"])
          if (!db.objectStoreNames.contains(store)) db.createObjectStore(store);
      };
      req.onsuccess = () => {
        const db = req.result;
        db.onclose = () => (dbPromise = null);
        db.onversionchange = () => {
          db.close();
          dbPromise = null;
        };
        resolve(db);
      };
      req.onerror = () => {
        dbPromise = null;
        reject(req.error);
      };
    });
  }
  return dbPromise;
}

type Store = "docs" | "files" | "lookups" | "meta";

/** Exécute une transaction ; en cas d'échec (connexion perdue), rouvre la base et réessaie une fois. */
async function run<T>(
  store: Store,
  mode: IDBTransactionMode,
  body: (os: IDBObjectStore) => IDBRequest<T> | void,
): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    try {
      const db = await open();
      return await new Promise<T>((resolve, reject) => {
        const tx = db.transaction(store, mode);
        const req = body(tx.objectStore(store));
        tx.oncomplete = () => resolve(req ? req.result : (undefined as T));
        tx.onerror = () => reject(tx.error);
        tx.onabort = () => reject(tx.error ?? new Error("IndexedDB transaction aborted"));
      });
    } catch (e) {
      try {
        (await dbPromise)?.close();
      } catch {
        /* déjà fermée */
      }
      dbPromise = null;
      if (attempt >= 1) throw e;
    }
  }
}

export const idb = {
  get<T>(store: Store, key: IDBValidKey): Promise<T | undefined> {
    return run<T | undefined>(store, "readonly", (os) => os.get(key));
  },
  getAll<T>(store: Store): Promise<T[]> {
    return run<T[]>(store, "readonly", (os) => os.getAll());
  },
  keys(store: Store): Promise<IDBValidKey[]> {
    return run<IDBValidKey[]>(store, "readonly", (os) => os.getAllKeys());
  },
  put(store: Store, key: IDBValidKey, value: unknown): Promise<void> {
    return run<void>(store, "readwrite", (os) => {
      os.put(value, key);
    });
  },
  putMany(store: Store, entries: [IDBValidKey, unknown][]): Promise<void> {
    if (!entries.length) return Promise.resolve();
    return run<void>(store, "readwrite", (os) => {
      for (const [k, v] of entries) os.put(v, k);
    });
  },
  delete(store: Store, keys: IDBValidKey[]): Promise<void> {
    if (!keys.length) return Promise.resolve();
    return run<void>(store, "readwrite", (os) => {
      for (const k of keys) os.delete(k);
    });
  },
  async wipe() {
    const db = await open().catch(() => null);
    db?.close();
    dbPromise = null;
    await new Promise<void>((res) => {
      const req = indexedDB.deleteDatabase(DB_NAME);
      req.onsuccess = req.onerror = req.onblocked = () => res();
    });
  },
};
