/**
 * Einstellungen, Radiosender und Spielstände in IndexedDB. Ist der Speicher nicht nutzbar (z. B. privates
 * Fenster), läuft das Spiel mit Standardwerten weiter.
 */
import { parseRadio, toStoredRadio, type RadioChoice } from "../data/radioStations";
import { parseOwnTrains, toStoredTrains, type OwnTrain } from "./ownTrains";
import { parseSave, SLOT_COUNT, type Save, type Slots } from "./saves";
import { parseSettings, toStored, type Values } from "./settings";

const DATABASE = "eisenbahnsimulator";
const STORE = "einstellungen";
const KEY = "aktuell";
const RADIO_KEY = "radio";
const TRAINS_KEY = "zuege";
/** Ein leerer Platz hat keinen Eintrag; Gelöschtes kann so nicht wieder auftauchen. */
const slotKey = (slot: number) => `spielstand-${slot}`;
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

export async function loadRadio(): Promise<RadioChoice> {
  try {
    return parseRadio(await withTimeout(run("readonly", (store) => store.get(RADIO_KEY))));
  } catch {
    return parseRadio(null);
  }
}

/** Geht das Speichern nicht, gilt die Auswahl bis zum nächsten Laden. */
export async function saveRadio(choice: RadioChoice): Promise<void> {
  try {
    await run("readwrite", (store) => store.put(toStoredRadio(choice), RADIO_KEY));
  } catch {
    // siehe oben
  }
}

export async function loadSlots(): Promise<Slots> {
  const empty: Slots = Array.from({ length: SLOT_COUNT }, () => null);
  try {
    return await withTimeout(
      Promise.all(
        empty.map(async (_, i) => parseSave(await run("readonly", (store) => store.get(slotKey(i))))),
      ),
    );
  } catch {
    return empty;
  }
}

/** Ergebnis `false`: nicht gespeichert. */
export async function saveSlot(slot: number, save: Save): Promise<boolean> {
  try {
    await withTimeout(run("readwrite", (store) => store.put(save, slotKey(slot))));
    // Bittet den Browser, die Daten bei knappem Speicher nicht von selbst zu löschen.
    void navigator.storage?.persist?.().catch(() => {});
    return true;
  } catch {
    return false;
  }
}

export async function deleteSlot(slot: number): Promise<boolean> {
  try {
    await withTimeout(run("readwrite", (store) => store.delete(slotKey(slot))));
    return true;
  } catch {
    return false;
  }
}

export async function loadOwnTrains(): Promise<OwnTrain[]> {
  try {
    return parseOwnTrains(await withTimeout(run("readonly", (store) => store.get(TRAINS_KEY))));
  } catch {
    return [];
  }
}

/** Ergebnis `false`: nicht gespeichert, gilt nur bis zum nächsten Laden. */
export async function saveOwnTrains(trains: OwnTrain[]): Promise<boolean> {
  try {
    await withTimeout(run("readwrite", (store) => store.put(toStoredTrains(trains), TRAINS_KEY)));
    return true;
  } catch {
    return false;
  }
}
