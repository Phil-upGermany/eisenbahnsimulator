import { parseCab, parseTrack, parseTraction, parseWagon } from "./parse";

const trackFiles = import.meta.glob("../../content/tracks/*.json", {
  eager: true,
  import: "default",
});

export const loadTracks = () =>
  Object.entries(trackFiles).map(([file, data]) => parseTrack(file, data));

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

export const loadTrains = () =>
  Object.entries(trainFiles).map(([file, data]) => parseTraction(file, data));

export const loadWagons = () =>
  Object.entries(wagonFiles).map(([file, data]) => parseWagon(file, data));

const cabFiles = import.meta.glob("../../content/cabs/*.json", {
  eager: true,
  import: "default",
});

export const loadCabs = () =>
  Object.entries(cabFiles).map(([file, data]) => parseCab(file, data));
