/**
 * Einstellungen in IndexedDB. Ist der Speicher nicht nutzbar (z. B. privates
 * Fenster), läuft das Spiel mit Standardwerten weiter.
 */
import { parseSettings, toStored, type Values } from "./settings";

const DATABASE = "eisenbahnsimulator";
const STORE = "einstellungen";
const KEY = "aktuell";
/** Länger darf das Speichern den Start nicht aufhalten. */
const TIMEOUT_MS = 2000;

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DATABASE, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function run<T>(
  mode: IDBTransactionMode,
  action: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  const db = await open();
  try {
    return await new Promise<T>((resolve, reject) => {
      const transaction = db.transaction(STORE, mode);
      const request = action(transaction.objectStore(STORE));
      transaction.oncomplete = () => resolve(request.result);
      transaction.onabort = () => reject(transaction.error);
    });
  } finally {
    db.close();
  }
}

function withTimeout<T>(work: Promise<T>): Promise<T> {
  const timeout = new Promise<never>((_, reject) =>
    setTimeout(() => reject(new Error("Speicher antwortet nicht")), TIMEOUT_MS),
  );
  return Promise.race([work, timeout]);
}

export async function loadSettings(): Promise<Values> {
  try {
    return parseSettings(await withTimeout(run("readonly", (store) => store.get(KEY))));
  } catch {
    return {};
  }
}

/** Ergebnis `false`: nicht gespeichert. */
export async function saveSettings(values: Values): Promise<boolean> {
  try {
    await withTimeout(run("readwrite", (store) => store.put(toStored(values), KEY)));
    return true;
  } catch {
    return false;
  }
}
