import { z } from "zod";
import {
  cabSchema,
  consistSchema,
  networkSchema,
  trackSchema,
  tractionSchema,
  wagonSchema,
  type CabFile,
  type ConsistFile,
  type NetworkFile,
  type TrackFile,
  type TractionFile,
  type WagonFile,
} from "./schema";

/** Prüft eine Datendatei und liefert bei Fehlern eine lesbare Meldung. */
function parse<T>(schema: z.ZodType<T>, file: string, data: unknown): T {
  const result = schema.safeParse(data);
  if (!result.success) {
    throw new Error(`Fehler in ${file}:\n${z.prettifyError(result.error)}`);
  }
  checkSources(file, result.data as Record<string, unknown>);
  return result.data;
}

/** Jedes verwendete Quellenkürzel muss unter `sources` stehen. */
function checkSources(file: string, data: Record<string, unknown>) {
  const known = (data["sources"] ?? {}) as Record<string, unknown>;
  const check = (field: string, entry: unknown) => {
    if (typeof entry !== "object" || entry === null) return;
    const id = (entry as { source?: unknown }).source;
    if (typeof id === "string" && !(id in known)) {
      throw new Error(`Fehler in ${file}: ${field} nennt unbekannte Quelle "${id}"`);
    }
    for (const inner of Object.values(entry)) check(field, inner);
  };
  for (const [field, entry] of Object.entries(data)) if (field !== "sources") check(field, entry);
}

export const parseTraction = (file: string, data: unknown): TractionFile =>
  parse(tractionSchema, file, data);

export const parseConsist = (file: string, data: unknown): ConsistFile =>
  parse(consistSchema, file, data);

export const parseCab = (file: string, data: unknown): CabFile => parse(cabSchema, file, data);

export const parseTrack = (file: string, data: unknown): TrackFile =>
  parse(trackSchema, file, data);

export const parseNetwork = (file: string, data: unknown): NetworkFile =>
  parse(networkSchema, file, data);

export const parseWagon = (file: string, data: unknown): WagonFile =>
  parse(wagonSchema, file, data);
