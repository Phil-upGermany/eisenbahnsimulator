/**
 * Radiosender: eigene Auswahl und Suche im offenen Verzeichnis radio-browser.info
 * („can be used freely“, abgerufen 2027-01-02). Im Spiel selbst sind keine Sender
 * hinterlegt, denn manche verbieten das Einbinden.
 */
import { z } from "zod";

export interface RadioStation {
  name: string;
  url: string;
}

export interface RadioChoice {
  stations: RadioStation[];
  /** Platz des zuletzt gewählten Senders in `stations`. */
  index: number;
}

export const RADIO_VERSION = 1;
export const MAX_STATIONS = 30;
const MAX_NAME = 60;

/** Fällt ein Spiegel des Verzeichnisses aus, kommt der nächste dran. */
const DIRECTORIES = ["de1", "at1", "fi1", "all"].map((h) => `https://${h}.api.radio-browser.info`);
/** Verbietet laut Nutzungsbedingungen (somafm.com/contact/tos.html) fremde Abspieler. */
const FORBIDDEN_HOST = /(^|\.)somafm\.com$/;

/** Nur verschlüsselte Adressen, denn andere sperrt der Browser auf einer https-Seite. */
function isPlayable(url: string): boolean {
  if (!URL.canParse(url)) return false;
  const { protocol, hostname } = new URL(url);
  return protocol === "https:" && !FORBIDDEN_HOST.test(hostname);
}

const station = z.object({ name: z.string().min(1).max(MAX_NAME), url: z.string().refine(isPlayable) });
const storedSchema = z.object({
  version: z.literal(RADIO_VERSION),
  stations: z.array(station).max(MAX_STATIONS),
  index: z.number().int().nonnegative(),
});

export const toStoredRadio = (choice: RadioChoice) => ({ version: RADIO_VERSION, ...choice });

/** Unbekanntes oder Beschädigtes wird zu einer leeren Liste. */
export function parseRadio(raw: unknown): RadioChoice {
  const parsed = storedSchema.safeParse(raw);
  if (!parsed.success) return { stations: [], index: 0 };
  const { stations, index } = parsed.data;
  return { stations, index: Math.min(index, Math.max(stations.length - 1, 0)) };
}

const found = z.array(
  z.object({ name: z.string(), url_resolved: z.string(), codec: z.string(), hls: z.number() }),
);

/** Übersetzt die Antwort des Verzeichnisses; unbrauchbare und doppelte Sender fallen weg. */
export function parseSearch(raw: unknown): RadioStation[] {
  const stations = new Map<string, RadioStation>();
  for (const entry of found.parse(raw)) {
    const name = entry.name.replace(/\s+/g, " ").trim().slice(0, MAX_NAME);
    const known = /^(MP3|AAC\+?|OGG)$/.test(entry.codec) && entry.hls === 0;
    if (!name || !known || !isPlayable(entry.url_resolved) || stations.has(name)) continue;
    stations.set(name, { name, url: entry.url_resolved });
  }
  return [...stations.values()];
}

/** Ohne Suchwort: die meistgehörten Sender aus Deutschland. */
export function searchPath(words: string): string {
  const query = new URLSearchParams({
    ...(words ? { name: words } : { countrycode: "DE" }),
    is_https: "true",
    hidebroken: "true",
    order: "clickcount",
    reverse: "true",
    limit: "20",
  });
  return `/json/stations/search?${query}`;
}

export async function searchStations(words: string): Promise<RadioStation[]> {
  // Wer eine Adresse eintippt, will genau diesen Sender.
  if (isPlayable(words)) return [{ name: new URL(words).hostname, url: words }];
  for (const directory of DIRECTORIES) {
    try {
      const answer = await fetch(directory + searchPath(words), {
        signal: AbortSignal.timeout(8000),
        referrerPolicy: "no-referrer",
      });
      if (answer.ok) return parseSearch(await answer.json());
    } catch {
      // nächster Spiegel
    }
  }
  throw new Error("Das Senderverzeichnis ist gerade nicht erreichbar");
}
