// Clave-valor en IndexedDB compartido por la página y el service worker. Usa la
// misma base que root.ts ("cuentas" / "kv", versión 1): no cambiar nombre ni
// versión sin migrar ambos.

const DB_NAME = "cuentas";
const STORE = "kv";

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function run<T>(mode: IDBTransactionMode, op: (s: IDBObjectStore) => IDBRequest): Promise<T> {
  const db = await openDb();
  try {
    return await new Promise<T>((resolve, reject) => {
      const req = op(db.transaction(STORE, mode).objectStore(STORE));
      req.onsuccess = () => resolve(req.result as T);
      req.onerror = () => reject(req.error);
    });
  } finally {
    db.close();
  }
}

export async function kvGet<T>(key: string): Promise<T | undefined> {
  try {
    return await run<T | undefined>("readonly", (s) => s.get(key));
  } catch {
    return undefined;
  }
}

export async function kvSet(key: string, value: unknown): Promise<void> {
  await run("readwrite", (s) => s.put(value, key));
}

/** Claves usadas por los recordatorios. */
export const KV = {
  /** { items: DueItem[]; savedAt: string } — copia para el worker. */
  snapshot: "reminders.snapshot",
  /** "YYYY-MM-DD" del último día notificado (una notificación por día). */
  lastNotified: "reminders.lastNotified",
  /** false si el usuario apagó los recordatorios en Configuración. */
  enabled: "reminders.enabled",
} as const;
