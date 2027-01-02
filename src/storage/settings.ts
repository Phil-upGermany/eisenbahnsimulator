/**
 * Format der gespeicherten Einstellungen, ohne Zugriff auf den Browser. Die Namen
 * sind dieselben wie in der Adresse, "" bedeutet Standardwert.
 */
import { z } from "zod";
import { VOLUME_NAMES, volumeParam } from "../audio/volumes";

/** Bei einer Änderung des Formats erhöhen und in `parseSettings` die alte Fassung umwandeln. */
export const SETTINGS_VERSION = 1;
export const SETTING_NAMES: readonly string[] = [
  "zug",
  "wagen",
  "ladung",
  "renderer",
  "bildrate",
  "leiste",
  "wegweiser",
  "fps",
  "start",
  "richtung",
  "ziel",
  ...VOLUME_NAMES.map(volumeParam),
];

export type Values = Record<string, string>;

const storedSchema = z.object({
  version: z.literal(SETTINGS_VERSION),
  values: z.record(z.string(), z.string()),
});

function known(values: Values): Values {
  return Object.fromEntries(
    SETTING_NAMES.filter((name) => values[name]).map((name) => [name, values[name]!]),
  );
}

export function toStored(values: Values) {
  return { version: SETTINGS_VERSION, values: known(values) };
}

/** Unbekanntes oder Beschädigtes wird zu den Standardwerten. */
export function parseSettings(raw: unknown): Values {
  const parsed = storedSchema.safeParse(raw);
  return parsed.success ? known(parsed.data.values) : {};
}

/** Was in der Adresse steht, geht vor (zum Ausprobieren per Link). */
export function effectiveParams(stored: Values, url: URLSearchParams): URLSearchParams {
  const params = new URLSearchParams(stored);
  for (const [name, value] of url) params.set(name, value);
  return params;
}
