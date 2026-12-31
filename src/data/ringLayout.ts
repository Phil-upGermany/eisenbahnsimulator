/** Lage des Gegenverkehrs: vom Netz zum Ring und vom Ring auf den eigenen Fahrweg. */
import { KMH_PER_MPS } from "./toTrain";
import { sectionLengthM, trackOf, type Network, type Placed } from "./route";
import { wrap, type RingLine, type RingZone } from "../sim/ring";
import type { DepthAt } from "./sideTracks";

export interface RingLayout {
  line: RingLine;
  /** Anfang jedes Ringabschnitts in Metern entlang des Rings. */
  offsets: Map<string, number>;
}

/** So weit steht die Spitze eines Gegenzugs vor dem Bahnsteigende. */
const STOP_BEFORE_END_M = 10;

export function buildRing(network: Network): RingLayout {
  const offsets = new Map<string, number>();
  const line: RingLine = { lengthM: 0, limits: [], stops: [] };
  for (const id of network.file.ring) {
    const section = network.sections.get(id)!;
    const track = trackOf(network, section);
    const move = line.lengthM - section.fromM;
    offsets.set(id, line.lengthM);
    track.speedLimits.forEach(({ startM, speedKmh }, i) => {
      const endM = track.speedLimits[i + 1]?.startM ?? Infinity;
      if (startM >= section.toM || endM <= section.fromM) return;
      const fromM = Math.max(startM, section.fromM);
      line.limits.push({ startM: fromM + move, speedMps: speedKmh / KMH_PER_MPS });
    });
    for (const station of track.stations) {
      const stopM = station.positionM - station.platformLengthM + STOP_BEFORE_END_M;
      if (stopM >= section.fromM && stopM < section.toM) line.stops.push(stopM + move);
    }
    line.lengthM += sectionLengthM(section);
  }
  return { line, offsets };
}

/** Stück des Fahrwegs, neben dem das Gegengleis des Rings liegt. */
export interface RingWindow {
  ringFromM: number;
  routeFromM: number;
  lengthM: number;
}

export function ringWindows(network: Network, ring: RingLayout, placed: Placed[]): RingWindow[] {
  return placed.flatMap(({ section, startM }) => {
    const own = ring.offsets.get(section.id);
    const windows: RingWindow[] =
      own === undefined
        ? []
        : [{ ringFromM: own, routeFromM: startM, lengthM: sectionLengthM(section) }];
    for (const { atM, lengthM, section: id, fromM } of section.shared) {
      windows.push({
        ringFromM: ring.offsets.get(id)! + fromM - network.sections.get(id)!.fromM,
        routeFromM: startM + atM - section.fromM,
        lengthM,
      });
    }
    return windows;
  });
}

/** Spitze eines Ringzugs auf dem Fahrweg, möglichst nah bei `nearM`; null = nicht dort. */
export function ringToRoute(
  windows: RingWindow[],
  ringLengthM: number,
  frontM: number,
  trainLengthM: number,
  nearM: number,
): number | null {
  let best: number | null = null;
  for (const { ringFromM, routeFromM, lengthM } of windows) {
    // Auch wenn nur noch hintere Wagen in dem Stück sind, zählt der Zug dazu.
    const offsetM = wrap(frontM - ringFromM + trainLengthM, ringLengthM) - trainLengthM;
    if (offsetM > lengthM) continue;
    const positionM = routeFromM + offsetM;
    if (best === null || Math.abs(positionM - nearM) < Math.abs(best - nearM)) best = positionM;
  }
  return best;
}

export function routeToRing(windows: RingWindow[], ringLengthM: number, positionM: number) {
  const found = windows.find(
    (w) => positionM >= w.routeFromM && positionM <= w.routeFromM + w.lengthM,
  );
  return found ? wrap(found.ringFromM + positionM - found.routeFromM, ringLengthM) : null;
}

/** Näher als das kommen sich zwei Gleise nur, wenn sie sich treffen. */
const TOUCHING_M = 4.5;
/** Sicherheitsabstand vor und hinter der Kreuzung. */
const ZONE_MARGIN_M = 40;

/** Wo sich zwei Gleisverläufe zwischen zwei Stellen des Fahrwegs berühren. */
export function meetingSpan(a: DepthAt, b: DepthAt, fromM: number, toM: number) {
  let first: number | null = null;
  let last = fromM;
  for (let x = fromM; x <= toM; x += 2) {
    if (Math.abs(a(x) - b(x)) >= TOUCHING_M) continue;
    first ??= x;
    last = x;
  }
  return first === null ? null : { fromM: first - ZONE_MARGIN_M, toM: last + ZONE_MARGIN_M };
}

export function zoneOnRing(
  windows: RingWindow[],
  ringLengthM: number,
  span: { fromM: number; toM: number },
): RingZone | null {
  const fromM = routeToRing(windows, ringLengthM, span.fromM);
  return fromM === null ? null : { fromM, toM: fromM + span.toM - span.fromM };
}
