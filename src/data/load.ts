import { parseCab, parseConsist, parseNetwork, parseTrack, parseTraction, parseWagon } from "./parse";
import { withOpposingSignals } from "./mirror";

const trackFiles = import.meta.glob("../../content/tracks/*.json", {
  eager: true,
  import: "default",
});

/** Alle Streckendateien; gefahren wird auf dem Netz, das sie verbindet. */
export const loadTracks = () =>
  Object.entries(trackFiles).map(([file, data]) => withOpposingSignals(parseTrack(file, data)));

const networkFiles = import.meta.glob("../../content/networks/*.json", {
  eager: true,
  import: "default",
});

export const loadNetworks = () =>
  Object.entries(networkFiles).map(([file, data]) => parseNetwork(file, data));

// Alle Dateien in den Ordnern werden automatisch geladen:
// Ein neues Fahrzeug ist nur eine neue JSON-Datei.
const trainFiles = import.meta.glob("../../content/trains/*.json", {
  eager: true,
  import: "default",
});
const wagonFiles = import.meta.glob("../../content/wagons/*.json", {
  eager: true,
  import: "default",
});

/** Diese Fahrzeuge gelten, solange nichts anderes gewählt ist. */
const DEFAULT_IDS = ["talent2-442-2", "eaos-5334"];
const defaultFirst = <T extends { id: string }>(list: T[]) =>
  list.sort((a, b) => Number(DEFAULT_IDS.includes(b.id)) - Number(DEFAULT_IDS.includes(a.id)));

export const loadTrains = () =>
  defaultFirst(Object.entries(trainFiles).map(([file, data]) => parseTraction(file, data)));

export const loadWagons = () =>
  defaultFirst(Object.entries(wagonFiles).map(([file, data]) => parseWagon(file, data)));

const consistFiles = import.meta.glob("../../content/consists/*.json", {
  eager: true,
  import: "default",
});

/** Zusammenstellungen der fremden Züge. */
export const loadConsists = () =>
  Object.entries(consistFiles).map(([file, data]) => parseConsist(file, data));

const cabFiles = import.meta.glob("../../content/cabs/*.json", {
  eager: true,
  import: "default",
});

export const loadCabs = () =>
  Object.entries(cabFiles).map(([file, data]) => parseCab(file, data));

const graphicFiles = import.meta.glob<string>("../../content/graphics/*.svg", {
  eager: true,
  query: "?raw",
  import: "default",
});

/** Zeichnungen nach Dateiname ohne Endung. */
export const loadGraphics = (): Record<string, string> =>
  Object.fromEntries(
    Object.entries(graphicFiles).map(([file, svg]) => [file.split("/").pop()!.slice(0, -4), svg]),
  );
