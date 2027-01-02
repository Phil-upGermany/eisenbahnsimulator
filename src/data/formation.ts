/**
 * Zugverband: woraus ein Zug von vorn nach hinten besteht, welche Regeln dafür gelten und
 * was dabei herauskommt. Ein Zug ist dasselbe wie eine Datei in `content/consists/`.
 */
import type { ConsistFile, TractionFile, WagonFile } from "./schema";

/** Ein Triebfahrzeug oder mehrere gleiche Wagen hintereinander. */
export type Part = ConsistFile["vehicles"][number];

export interface Catalog {
  units: TractionFile[];
  wagons: WagonFile[];
}

export interface WagonOrder {
  wagon: WagonFile;
  count: number;
  loaded: boolean;
}
/** Derselbe Teil mit seinen Datendateien. */
export type ResolvedPart = { unit: TractionFile } | WagonOrder;

export type Category = WagonFile["category"];

/** So lang darf ein Güterzug sein: Standardlänge im europäischen Güterverkehr. */
export const MAX_FREIGHT_M = 740;
/** So lang darf ein Reisezug sein: zwei ICE 3, nach deren Vorgabe die Bahnsteige reichen. */
export const MAX_PASSENGER_M = 400;
/** Loks an der Spitze und am Schluss (frei gewählt; in der Mitte ist es hier unüblich). */
export const MAX_LOCOS = { front: 2, rear: 2 };

export function resolveParts(parts: Part[], { units, wagons }: Catalog): ResolvedPart[] {
  return parts.map((part) => {
    if ("trainId" in part) {
      const unit = units.find((u) => u.id === part.trainId);
      if (!unit) throw new Error(`Triebfahrzeug "${part.trainId}" fehlt`);
      return { unit };
    }
    const wagon = wagons.find((w) => w.id === part.wagonId);
    if (!wagon) throw new Error(`Wagen "${part.wagonId}" fehlt`);
    return { wagon, count: part.count, loaded: part.loaded };
  });
}

export const unitsOf = (parts: ResolvedPart[]) =>
  parts.flatMap((part) => ("unit" in part ? [part.unit] : []));
export const wagonsOf = (parts: ResolvedPart[]) =>
  parts.flatMap((part) => ("unit" in part ? [] : [part]));

/** Reisezug oder Güterzug; eine Lok allein zählt als Güterzug. */
export function categoryOf(parts: ResolvedPart[]): Category {
  const [wagon] = wagonsOf(parts);
  if (wagon) return wagon.wagon.category;
  return unitsOf(parts)[0]?.kind === "multipleUnit" ? "passenger" : "freight";
}

export interface Facts {
  category: Category;
  lengthM: number;
  massT: number;
  powerKw: number;
  maxSpeedKmh: number;
  wagonCount: number;
  seats: number;
  /** Zuladung jetzt und höchstens, nur Güterwagen. */
  cargoT: number;
  cargoCapacityT: number;
}

const unitLengthM = (unit: TractionFile) => unit.carLengthsM.reduce((sum, c) => sum + c.value, 0);

export function factsOf(parts: ResolvedPart[]): Facts {
  const facts: Facts = {
    category: categoryOf(parts),
    lengthM: 0,
    massT: 0,
    powerKw: 0,
    maxSpeedKmh: Infinity,
    wagonCount: 0,
    seats: 0,
    cargoT: 0,
    cargoCapacityT: 0,
  };
  for (const part of parts) {
    if ("unit" in part) {
      const { unit } = part;
      facts.lengthM += unitLengthM(unit);
      facts.massT += unit.emptyMassT.value;
      facts.powerKw += unit.maxPowerKw.value;
      facts.maxSpeedKmh = Math.min(facts.maxSpeedKmh, unit.maxSpeedKmh.value);
      facts.seats += unit.seats?.value ?? 0;
      continue;
    }
    const { wagon, count, loaded } = part;
    if (count === 0) continue;
    const loadT = count * wagon.maxPayloadT.value;
    facts.lengthM += count * wagon.lengthM.value;
    facts.massT += count * wagon.emptyMassT.value + (loaded ? loadT : 0);
    facts.maxSpeedKmh = Math.min(facts.maxSpeedKmh, wagon.maxSpeedKmh.value);
    facts.wagonCount += count;
    facts.seats += count * (wagon.seats?.value ?? 0);
    if (wagon.category === "freight") {
      facts.cargoCapacityT += loadT;
      if (loaded) facts.cargoT += loadT;
    }
  }
  return facts;
}

/** Was an einem Zug nicht erlaubt ist, in ganzen Sätzen. Leer = er darf fahren. */
export function problemsOf(parts: ResolvedPart[]): string[] {
  const problems: string[] = [];
  const units = unitsOf(parts);
  const wagons = wagonsOf(parts);
  const [first] = parts;
  if (!first || !("unit" in first)) return ["Vorn muss ein Triebfahrzeug stehen."];

  const multiple = units.find((u) => u.kind === "multipleUnit");
  if (multiple) {
    if (wagons.length > 0) problems.push(`An ${multiple.name} lassen sich keine Wagen kuppeln.`);
    if (units.some((u) => u !== multiple)) problems.push("Nur gleiche Triebzüge lassen sich kuppeln.");
    const most = multiple.maxCoupled?.value ?? 1;
    if (units.length > most) problems.push(`Höchstens ${most} gekuppelte Züge dieser Art.`);
  } else {
    const firstWagon = parts.findIndex((p) => !("unit" in p));
    const lastWagon = parts.reduce((found, p, i) => ("unit" in p ? found : i), -1);
    const front = firstWagon < 0 ? units.length : firstWagon;
    const rear = firstWagon < 0 ? 0 : parts.length - 1 - lastWagon;
    if (front > MAX_LOCOS.front) problems.push(`Höchstens ${MAX_LOCOS.front} Loks vorn.`);
    if (rear > MAX_LOCOS.rear) problems.push(`Höchstens ${MAX_LOCOS.rear} Loks hinten.`);
    if (front + rear < units.length) problems.push("Loks dürfen nur vorn und hinten stehen.");
  }
  if (new Set(wagons.map((w) => w.wagon.category)).size > 1) {
    problems.push("Reisezugwagen und Güterwagen fahren nicht in einem Zug.");
  }

  const { category, lengthM } = factsOf(parts);
  const mostM = category === "passenger" ? MAX_PASSENGER_M : MAX_FREIGHT_M;
  // Zwei ICE 3 sind rechnerisch 0,6 m länger als ihre Vorgabe.
  if (lengthM > mostM + 1) {
    const what = category === "passenger" ? "Ein Reisezug" : "Ein Güterzug";
    problems.push(`${what} darf höchstens ${mostM} m lang sein, dieser hat ${Math.round(lengthM)} m.`);
  }
  return problems;
}

/** Bahnhöfe, an deren Bahnsteig ein Reisezug nicht ganz passt. */
export function tooShortPlatforms<T extends { platformLengthM: number }>(
  parts: ResolvedPart[],
  stations: T[],
): T[] {
  const { category, lengthM } = factsOf(parts);
  if (category === "freight") return [];
  return stations.filter((s) => lengthM > s.platformLengthM + 1);
}

/** Fasst gleiche Wagen hintereinander zusammen und lässt leere Gruppen weg. */
export function tidyParts(parts: Part[]): Part[] {
  const tidy: Part[] = [];
  for (const part of parts) {
    const last = tidy[tidy.length - 1];
    if ("wagonId" in part && part.count === 0) continue;
    if (
      last && "wagonId" in last && "wagonId" in part &&
      last.wagonId === part.wagonId && last.loaded === part.loaded
    ) {
      tidy[tidy.length - 1] = { ...last, count: last.count + part.count };
    } else tidy.push(part);
  }
  return tidy;
}

/**
 * Derselbe Zug nach dem Wenden, von der neuen Spitze aus. Steht am Schluss ein
 * Triebfahrzeug, wechselt man nur den Führerstand. Sonst setzen die vorderen Loks um.
 */
export function turnParts(parts: Part[]): Part[] {
  const last = parts[parts.length - 1]!;
  if ("trainId" in last) return [...parts].reverse();
  const firstWagon = parts.findIndex((p) => "wagonId" in p);
  return [...parts.slice(0, firstWagon).reverse(), ...parts.slice(firstWagon).reverse()];
}

export const samePartsAs = (a: Part[], b: Part[]) => partsCode(a) === partsCode(b);

/** Kurzer Name, z. B. „Kohlezug mit 2 × Vectron (BR 193), 20 Wagen“. */
export function nameOf(parts: ResolvedPart[]): string {
  const units = unitsOf(parts);
  const wagons = wagonsOf(parts).filter((w) => w.count > 0);
  const unit = units[0]!;
  const engines = units.length > 1 ? `${units.length} × ${unit.name}` : unit.name;
  if (wagons.length === 0) return engines;
  const kinds = new Set(wagons.map((w) => w.wagon));
  const what =
    kinds.size === 1
      ? wagons[0]!.wagon.trainName
      : wagons[0]!.wagon.category === "freight"
        ? "Gemischter Güterzug"
        : "Gemischter Reisezug";
  const count = wagons.reduce((sum, w) => sum + w.count, 0);
  return `${what} mit ${engines}, ${count} Wagen`;
}

const LOADED = "beladen";

/** Kurzschrift für Adresse und Einstellungen, z. B. `vectron-193,20xsgns-60:beladen`. */
export const partsCode = (parts: Part[]) =>
  parts
    .map((p) => ("trainId" in p ? p.trainId : `${p.count}x${p.wagonId}${p.loaded ? `:${LOADED}` : ""}`))
    .join(",");

export function parsePartsCode(code: string): Part[] {
  return code.split(",").map((text): Part => {
    const wagon = /^(\d{1,3})x([^:]+)(?::(.+))?$/.exec(text);
    if (!wagon) return { trainId: text };
    return { wagonId: wagon[2]!, count: Number(wagon[1]), loaded: wagon[3] === LOADED };
  });
}
