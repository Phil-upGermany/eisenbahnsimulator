/**
 * Format der Spielstände, ohne Zugriff auf den Browserspeicher, und der Textcode zum
 * Weitergeben an andere Geräte und Browser.
 */
import { z } from "zod";
import type { SavedJourney } from "../app/journey";
import type { SavedRide } from "../app/simulation";
import { partsSchema } from "./ownTrains";

export const SLOT_COUNT = 10;
export const MAX_NAME = 40;
/** Bei einer Änderung des Formats erhöhen und in `parseSave` die alte Fassung umwandeln. */
export const SAVE_VERSION = 2;

const id = z.string().min(1).max(100);
const share = z.number().min(0).max(1);
const savedJourney = z.object({
  back: z.boolean(),
  startName: id,
  placed: z
    .array(z.object({ sectionId: id, no: z.number().int(), startM: z.number() }))
    .min(1)
    .max(200),
  target: z.object({ name: id, positionM: z.number() }).nullable(),
});
const savedRide = z.object({
  train: z.object({
    positionM: z.number(),
    speedMps: z.number().min(-150).max(150),
    brakeDemands: z.array(share).max(5000),
    brakeLevels: z.array(share).max(500),
    drawnJ: z.number(),
    recoveredJ: z.number(),
  }),
  cab: z.object({
    drive: z.number().min(-1).max(1),
    trainBrake: share,
    directBrake: share,
    direction: z.union([z.literal(-1), z.literal(0), z.literal(1)]),
    afbOn: z.boolean(),
    afbTargetKmh: z.number().min(0).max(500),
    emergency: z.boolean(),
    pantographUp: z.boolean(),
  }),
  pantograph: share,
  signals: z.record(id, z.object({ stop: z.boolean(), remainingS: z.number() })),
  npcs: z.record(
    id,
    z.object({
      phase: z.enum(["waiting", "running", "gone"]),
      frontM: z.number(),
      speedMps: z.number(),
      delayS: z.number(),
      triggered: z.boolean(),
    }),
  ),
  ring: z.record(
    id,
    z.object({
      frontM: z.number(),
      speedMps: z.number(),
      waitS: z.number(),
      servedM: z.number().nullable(),
    }),
  ),
  locks: z.array(id).max(100),
});

const saveSchema = z.object({
  version: z.literal(SAVE_VERSION),
  name: z.string().trim().min(1).max(MAX_NAME),
  mode: z.enum(["arcade", "karriere"]),
  savedAt: z.iso.datetime(),
  playedS: z.number().nonnegative(),
  drivenM: z.number().nonnegative(),
  /** Letzter Bahnhof; dort geht es weiter, falls sich die Strecke geändert hat. */
  lastStation: id,
  /** Der Zug von vorn nach hinten. */
  train: partsSchema,
  network: id,
  journey: savedJourney,
  ride: savedRide,
});

export type Save = z.infer<typeof saveSchema>;
export type SaveMode = Save["mode"];

// Der Übersetzer prüft hiermit, dass Format und Spiel zusammenpassen.
type Same<A, B> = [A] extends [B] ? ([B] extends [A] ? true : never) : never;
const matches: [Same<Save["journey"], SavedJourney>, Same<Save["ride"], SavedRide>] = [true, true];
void matches;

/** Version 1 kannte nur ein Triebfahrzeug mit einer Art Wagen. */
const version1 = z.looseObject({
  version: z.literal(1),
  train: z.object({ unitId: id, wagonId: id, count: z.number().int().min(0), loaded: z.boolean() }),
});

function upgrade(raw: unknown): unknown {
  const old = version1.safeParse(raw);
  if (!old.success) return raw;
  const { unitId, ...wagons } = old.data.train;
  return {
    ...old.data,
    version: 2,
    train: [{ trainId: unitId }, ...(wagons.count > 0 ? [wagons] : [])],
  };
}

/** Prüft einen gelesenen Spielstand; `null`, wenn er fehlt oder unbrauchbar ist. */
export function parseSave(raw: unknown): Save | null {
  const parsed = saveSchema.safeParse(upgrade(raw));
  return parsed.success ? parsed.data : null;
}

export type Slots = (Save | null)[];

/** Platz des zuletzt gespeicherten Spielstands. */
export function latestSlot(slots: Slots): number | null {
  let latest: number | null = null;
  slots.forEach((save, i) => {
    if (save && (latest === null || save.savedAt > slots[latest]!.savedAt)) latest = i;
  });
  return latest;
}

export function freeSlot(slots: Slots): number | null {
  const at = slots.findIndex((save) => save === null);
  return at < 0 ? null : at;
}

/** Name, den es noch nicht gibt: „Arcade 1“, „Arcade 2“ … */
export function nextName(slots: Slots, base: string): string {
  const used = new Set(slots.map((save) => save?.name));
  for (let i = 1; ; i++) {
    const name = `${base} ${i}`;
    if (!used.has(name)) return name;
  }
}

/** Steht vor jedem Textcode, damit man ihn erkennt. */
const CODE_PREFIX = "EBS1:";
/** Größer ist kein echter Spielstand; schützt vor absichtlich aufgeblähten Codes. */
const MAX_TEXT = 1_000_000;

async function pipe(bytes: Uint8Array<ArrayBuffer>, through: CompressionStream | DecompressionStream) {
  const reader = new Blob([bytes]).stream().pipeThrough(through).getReader();
  const parts: Uint8Array[] = [];
  let length = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    parts.push(value);
    length += value.length;
    if (length > MAX_TEXT) throw new Error("zu groß");
  }
  const all = new Uint8Array(length);
  let at = 0;
  for (const part of parts) {
    all.set(part, at);
    at += part.length;
  }
  return all;
}

/** Gepackt und in Zeichen, die jeder Messenger unverändert lässt. */
export async function encodeSave(save: Save): Promise<string> {
  const bytes = new TextEncoder().encode(JSON.stringify(save));
  const packed = await pipe(bytes, new CompressionStream("gzip"));
  const text = btoa(Array.from(packed, (byte) => String.fromCharCode(byte)).join(""));
  return CODE_PREFIX + text.replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/** Liest einen Textcode; Leerzeichen und Umbrüche vom Kopieren stören nicht. */
export async function decodeSave(code: string): Promise<Save> {
  const text = code.replace(/\s+/g, "");
  if (!text.startsWith(CODE_PREFIX) || text.length > MAX_TEXT) {
    throw new Error(`Das ist kein Spielstand. Der Code beginnt mit „${CODE_PREFIX}“.`);
  }
  let raw: unknown;
  try {
    const packed = atob(text.slice(CODE_PREFIX.length).replace(/-/g, "+").replace(/_/g, "/"));
    const bytes = Uint8Array.from(packed, (char) => char.charCodeAt(0));
    raw = JSON.parse(
      new TextDecoder().decode(await pipe(bytes, new DecompressionStream("gzip"))),
    );
  } catch {
    throw new Error("Der Code ist unvollständig oder beschädigt.");
  }
  const save = parseSave(raw);
  if (!save) throw new Error("Dieser Spielstand passt nicht zu dieser Version des Spiels.");
  return save;
}
